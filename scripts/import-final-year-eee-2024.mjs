/**
 * Import Final Year EEE project topics 2023/2024 (student IDs stripped).
 * Source: final-year-eee-topics-2023-24.txt (MAU / similar — reference)
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const dry = process.argv.includes("--dry-run");
const INSTITUTION = "Reference catalogue (EEE FY topics 2023/24)";
const BATCH = "Final year EEE · project topics 2023/2024";
const ORIGIN = "Final Year Students Project Topics 2023/2024 (text export)";

const envPath = path.join(process.cwd(), ".env.local");
for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  if (!process.env[m[1]]) process.env[m[1]] = v;
}

function clean(s, max = 400) {
  return String(s ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function normKey(s) {
  return s.toLowerCase().replace(/\W+/g, " ").replace(/\s+/g, " ").trim();
}

function parseFile() {
  const raw = fs.readFileSync(path.join(process.cwd(), "data/titles-import/final-year-eee-topics-2023-24.txt"), "utf8");
  const cut = raw.split(/\nDr I M Visa\b/i)[0];
  const lines = cut.split(/\r?\n/);
  const topics = [];
  let current = null;

  const rowStart =
    /^(\d+)\.\s+EEE\/[0-9A-Z/]+\s+(.+)$/i;
  const cont = /^\s{10,}(.+)$/;

  for (const line of lines) {
    const t = line.replace(/\f/g, "").trimEnd();
    if (!t.trim()) continue;
    if (/^Final Year Students Project Topics/i.test(t)) continue;
    if (/^S\/N\s+ID NUMBER/i.test(t)) continue;

    const m = t.match(rowStart);
    if (m) {
      if (current) topics.push(current);
      current = { n: Number(m[1]), text: clean(m[2]) };
      continue;
    }
    if (current) {
      const c = t.trim();
      if (/^EEE\//i.test(c)) continue;
      if (/^Engr\b/i.test(c)) break;
      if (c) current.text = clean(`${current.text} ${c}`);
    }
  }
  if (current) topics.push(current);

  const seen = new Set();
  const unique = [];
  for (const t of topics) {
    const k = normKey(t.text);
    if (k.length < 15 || seen.has(k)) continue;
    seen.add(k);
    unique.push(t);
  }
  return unique;
}

function buildNotes({ titleCode, title, sn }) {
  return [
    "## Problem statement",
    `Reference FY topic #${sn}: adapt to your campus problem before registration.`,
    "",
    "## Main objective",
    `Design and build: ${title}`,
    "",
    "## Literature and source",
    `Title code: ${titleCode}\nSource: ${ORIGIN}\nList S/N: ${sn}`,
  ].join("\n");
}

const parsed = parseFile();
console.log("PARSED", parsed.length);

const rows = parsed.map((it, i) => {
  const titleCode = `EEE-FY24-${String(i + 1).padStart(3, "0")}`;
  const title = clean(it.text.charAt(0).toUpperCase() + it.text.slice(1), 280);
  const seed = `eee-fy24-${crypto.createHash("sha1").update(titleCode).digest("hex").slice(0, 14)}`;
  return {
    seed_key: seed,
    batch: BATCH,
    origin_ref: `${ORIGIN}#${it.n}`,
    original_title: clean(it.text, 400),
    title,
    summary: clean(`Reference EEE FY project: ${title}.`, 500),
    hardware: null,
    communication: "Electrical engineering · reference catalogue",
    status: "available",
    institution: INSTITUTION,
    course_code: "ETE",
    notes: buildNotes({ titleCode, title, sn: it.n }),
    updated_at: new Date().toISOString(),
  };
});

if (dry) {
  rows.slice(0, 5).forEach((r) => console.log(r.title));
  process.exit(0);
}

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { error, count } = await db.from("title_proposals").upsert(rows, { onConflict: "seed_key", count: "exact" });
if (error) {
  console.error(error.message);
  process.exit(1);
}
console.log("UPSERTED", count ?? rows.length);