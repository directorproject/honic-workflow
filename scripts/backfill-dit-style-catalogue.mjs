/**
 * Normalise catalogue titles to DIT-style (solution/problem wording, no component brands in title).
 * Backfill missing Problem / Main / Specific brief sections.
 *
 *   node scripts/backfill-dit-style-catalogue.mjs --dry-run
 *   node scripts/backfill-dit-style-catalogue.mjs
 *   node scripts/backfill-dit-style-catalogue.mjs --batch=Reference
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

import {
  briefHasCoreSections,
  buildDitStyleBrief,
  clean,
  ditStyleSummary,
  mergeDitBrief,
  needsBriefBackfill,
  toDitStyleTitle,
  titleNeedsStylePass,
} from "./lib/dit-title-style.mjs";

const dry = process.argv.includes("--dry-run");
const batchFilter = process.argv.find((a) => a.startsWith("--batch="))?.split("=")[1]?.trim();

const envPath = path.join(process.cwd(), ".env.local");
for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  if (!process.env[m[1]]) process.env[m[1]] = v;
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing Supabase admin env");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

const PAGE = 400;

async function fetchAll() {
  const rows = [];
  let from = 0;
  for (;;) {
    let q = db
      .from("title_proposals")
      .select("id, title, original_title, notes, summary, institution, batch, status")
      .neq("status", "dropped")
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (batchFilter) q = q.ilike("batch", `%${batchFilter}%`);
    const { data, error } = await q;
    if (error) throw error;
    if (!data?.length) break;
    rows.push(...data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return rows;
}

function normKey(s) {
  return String(s ?? "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\W+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const rows = await fetchAll();
console.log("Active rows:", rows.length, batchFilter ? `(batch ~ ${batchFilter})` : "");

let titleUpdates = 0;
let noteUpdates = 0;
let summaryUpdates = 0;
const samples = [];
const pending = [];

for (const row of rows) {
  const prevTitle = clean(row.title, 280);
  const original = row.original_title || prevTitle;
  const nextTitle = toDitStyleTitle(prevTitle, { original });

  const titleChanged = normKey(nextTitle) !== normKey(prevTitle) && nextTitle.length >= 12;
  const styleWanted =
    titleNeedsStylePass(prevTitle, original) ||
    titleChanged ||
    /\b(arduino|esp32|gsm\b|rfid|mqtt|networked\s+networked|-\s*enhanced|based\s+circuit|\bdigital\s+public)/i.test(
      prevTitle,
    );

  let patch = {};
  if (styleWanted && titleChanged) {
    patch.title = nextTitle;
    if (!row.original_title || row.original_title === prevTitle) {
      patch.original_title = original.length > prevTitle.length ? clean(original, 400) : clean(prevTitle, 400);
    }
    titleUpdates += 1;
    if (samples.length < 12) samples.push({ was: prevTitle, now: nextTitle });
  }

  if (needsBriefBackfill(row.notes)) {
    const notes = row.notes?.trim()
      ? mergeDitBrief(row.notes, patch.title || prevTitle, {
          summary: row.summary,
          existingNotes: row.notes,
          institution: row.institution,
          batch: row.batch,
        })
      : buildDitStyleBrief(patch.title || prevTitle, {
          summary: row.summary,
          institution: row.institution,
          batch: row.batch,
        });
    if (!briefHasCoreSections(row.notes) && briefHasCoreSections(notes)) {
      patch.notes = notes;
      noteUpdates += 1;
    }
  }

  const weakSummary =
    !row.summary ||
    row.summary.length < 40 ||
    /^reference (ee|catalogue|idea|topic)/i.test(row.summary) ||
    /^dIT ETE title defence/i.test(row.summary) && !row.summary.includes("problem");
  if (weakSummary && (patch.title || prevTitle)) {
    const nextSummary = ditStyleSummary(patch.title || prevTitle, row.institution);
    if (normKey(nextSummary) !== normKey(row.summary)) {
      patch.summary = nextSummary;
      summaryUpdates += 1;
    }
  }

  if (Object.keys(patch).length === 0) continue;

  patch.updated_at = new Date().toISOString();

  if (!dry) {
    pending.push({ id: row.id, ...patch });
  }
}

const CHUNK = 40;
let written = 0;
for (let i = 0; i < pending.length; i += CHUNK) {
  const chunk = pending.slice(i, i + CHUNK);
  await Promise.all(
    chunk.map(async (patch) => {
      const { id, ...fields } = patch;
      const { error } = await db.from("title_proposals").update(fields).eq("id", id);
      if (error) throw new Error(`id ${id}: ${error.message}`);
    }),
  );
  written += chunk.length;
  if (written % 200 === 0 || written === pending.length) {
    console.log("Updated", written, "/", pending.length);
  }
}

console.log("Title rewrites:", titleUpdates);
console.log("Brief backfills:", noteUpdates);
console.log("Summary updates:", summaryUpdates);
if (samples.length) {
  console.log("--- samples ---");
  for (const s of samples) console.log("·", s.was, "→", s.now);
}
if (dry) console.log("Dry run — no database writes.");