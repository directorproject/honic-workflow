/**
 * Import "100 Electrical Engineering Project Ideas" (numbered list; YouTube/Scribd boilerplate stripped).
 *
 *   node scripts/import-ee-100-project-ideas.mjs
 *   node scripts/import-ee-100-project-ideas.mjs --dry-run
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { buildDitStyleBrief, ditStyleSummary, toDitStyleTitle } from "./lib/dit-title-style.mjs";

const dry = process.argv.includes("--dry-run");
const INSTITUTION = "Reference catalogue (100 EE project ideas)";
const BATCH = "Electrical engineering project ideas · reference list";
const COURSE = "ETE";
const DOMAIN = "Electrical engineering · reference catalogue";
const ORIGIN = "Scribd · 100 Electrical Engineering Project Ideas";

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

function clean(s, max = 500) {
  return String(s ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function normKey(s) {
  return s.toLowerCase().replace(/&/g, " and ").replace(/\W+/g, " ").replace(/\s+/g, " ").trim();
}

function parsePasteOrFile() {
  const dir = path.join(process.cwd(), "data", "titles-import");
  const pastePath = path.join(dir, "ee-100-project-ideas-paste.txt");
  const rawPath = path.join(dir, "ee-100-project-ideas-raw.txt");
  let text = fs.readFileSync(rawPath, "utf8");
  if (fs.existsSync(pastePath)) {
    const paste = fs.readFileSync(pastePath, "utf8");
    if (paste.length > text.length) text = paste;
  }

  const cut = text.split(/\bdocManager\.addPage\b/i)[0] ?? text;
  const body = cut
    .replace(/100\s+ELECTRICAL\s+ENGINEERING\s+PROJECT\s+IDEAS/gi, "")
    .replace(/IF THESE IDEAS HELP YOU[\s\S]*?SUBSCRIBE NOW/gi, "")
    .replace(/YOUTUBE\s+ELECTRICAL\s+ENGINEERING\s+CHANNEL[\s\S]*?UCBE9LA[^\s]*/gi, "")
    .replace(/HTTPS?:\/\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  const items = [];
  const re = /\b(\d{1,3})\.\s+(.+?)(?=\s\d{1,3}\.\s+|$)/g;
  let m;
  while ((m = re.exec(body))) {
    const n = Number(m[1]);
    if (n < 1 || n > 100) continue;
    const topic = clean(m[2], 320);
    if (topic.length >= 8) items.push({ n, topic });
  }

  const seen = new Set();
  const unique = [];
  for (const it of items.sort((a, b) => a.n - b.n)) {
    const k = normKey(it.topic);
    if (seen.has(k)) continue;
    seen.add(k);
    unique.push(it);
  }
  return unique;
}

function buildNotes({ titleCode, title, listNo }) {
  const lit = [
    `Title code: ${titleCode}`,
    `Source list item: ${listNo}`,
    `Source: ${ORIGIN}`,
    "Reference catalogue — generic EE ideas, not an official DIT list.",
  ].join("\n");
  return buildDitStyleBrief(title, {
    existingNotes: `## Literature and source\n${lit}`,
    batch: BATCH,
    institution: INSTITUTION,
  });
}

function seed(titleCode) {
  return `ee-idea-${crypto.createHash("sha1").update(titleCode.toLowerCase()).digest("hex").slice(0, 14)}`;
}

const parsed = parsePasteOrFile();
console.log("PARSED", parsed.length, "unique of", "100 numbered slots");

const rows = parsed.map((it, i) => {
  const titleCode = `EE-IDEA-${String(i + 1).padStart(3, "0")}`;
  const title = toDitStyleTitle(it.topic, { original: it.topic });
  return {
    seed_key: seed(titleCode),
    batch: BATCH,
    origin_ref: `${ORIGIN}#${it.n}`,
    original_title: clean(it.topic, 400),
    title,
    summary: ditStyleSummary(title, INSTITUTION),
    hardware: null,
    communication: DOMAIN,
    status: "available",
    institution: INSTITUTION,
    course_code: COURSE,
    notes: buildNotes({ titleCode, title, listNo: it.n }),
    updated_at: new Date().toISOString(),
  };
});

for (const r of rows.slice(0, 5)) console.log(r.notes.match(/Title code: (\S+)/)?.[1], "—", r.title);

if (dry) {
  console.log("duplicates_removed", 100 - parsed.length + (parsed.length < 100 ? "(approx)" : ""));
  process.exit(0);
}

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const { error, count } = await db.from("title_proposals").upsert(rows, { onConflict: "seed_key", count: "exact" });
if (error) {
  console.error(error.message);
  process.exit(1);
}
const { count: total } = await db
  .from("title_proposals")
  .select("id", { count: "exact", head: true })
  .like("seed_key", "ee-idea-%");
console.log("UPSERTED", count ?? rows.length, "EE_IDEA_ROWS", total);