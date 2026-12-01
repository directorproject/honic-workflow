/**
 * Import Creativity Think (Gadag) EEE final-year project catalogue (CT ### codes).
 * Strips phone ads, category tags, prices, YouTube links.
 *
 *   node scripts/import-creativity-think-eee.mjs
 *   node scripts/import-creativity-think-eee.mjs --dry-run
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const dry = process.argv.includes("--dry-run");
const INSTITUTION = "Reference catalogue (Creativity Think Gadag EE)";
const BATCH = "EEE final year projects · Creativity Think 2024/2025";
const COURSE = "ETE";
const DOMAIN = "Electrical & electronics engineering · reference catalogue";
const ORIGIN = "Creativity Think Gadag · EEE final year project list (2024–2025)";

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

function stripVendorBlob(text) {
  return text
    .split(/\bdocManager\.addPage\b/i)[0]
    .replace(/EEE\s+FINAL\s+YEAR\s+PROJECTS\s+CREATIVITY\s+THINK[\s\S]*?\(\s*2024\s*-\s*2025\s*\)/gi, " ")
    .replace(/CREATIVITY\s+THINK\s*\([^)]*\)\s*PH:\s*[\d,\s+]+/gi, " ")
    .replace(/PH:\s*\d{10}/gi, " ")
    .replace(/WE MAKE ALL TYPES[\s\S]*$/i, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function topicOnly(raw) {
  let t = clean(raw, 400);
  t = t.replace(/\s+\d{4,5}\.\d{2}\s*$/i, "").trim();
  const cutPatterns = [
    /,\s*CORE\s+ELECTRICAL/i,
    /,\s*ELECTRICAL\s+PROJECT/i,
    /,\s*ELECTRICAL\s+PROJEC/i,
    /,\s*EMBEDDED/i,
    /,\s*EMDEDDED/i,
    /,\s*EMEBEDDED/i,
    /,\s*CORE\s+ELECTRONICS/i,
    /,\s*SENSOR\s+BASED/i,
    /,\s*AUTOMATION/i,
    /,\s*COMMUNICATION/i,
    /,\s*IOT/i,
    /,\s*GSM/i,
    /,\s*ARDUINO/i,
    /,\s*POWER\s+ELECTRONIC/i,
    /,\s*ROBOT/i,
    /,\s*ANDROID/i,
    /,\s*SOLAR/i,
    /\s+MICROCONTROLLER\s+LESS\s+PROJECT/i,
    /\s+CORE\s+ELECTRICAL(?:\s+PROJECT)?(?=,|\s+EMBEDDED|\s+MICRO|\s+\d|$)/i,
    /\s+ELECTRICAL\s+PROJECT\s*,/i,
    /\s+ELECTRICAL\s+PROJEC\b/i,
    /\s+SENSOR\s+BASED\s+PROJECT/i,
    /\s+EMBEDDED\s+PROJECT/i,
  ];
  let cutAt = t.length;
  for (const re of cutPatterns) {
    const m = re.exec(t);
    if (m && m.index > 14 && m.index < cutAt) cutAt = m.index;
  }
  t = t.slice(0, cutAt).replace(/[,\s]+$/g, "").trim();
  return t;
}

function parseBlob(text) {
  const body = stripVendorBlob(text);
  const items = [];
  const re = /\bCT\s+(\d{3})\s+(.+?)(?=\bCT\s+\d{3}\s+|$)/gi;
  let m;
  while ((m = re.exec(body))) {
    const ct = m[1];
    const topic = topicOnly(m[2]);
    if (topic.length < 10) continue;
    if (/^EEE\s+FINAL/i.test(topic)) continue;
    items.push({ ct, topic });
  }
  return items;
}

function rewriteTitle(raw) {
  let t = clean(raw, 280);
  t = t
    .replace(/\bGSM\b/g, "cellular SMS")
    .replace(/\bIOT\b/gi, "internet-linked")
    .replace(/\bIoT\b/g, "internet-linked")
    .replace(/\bAPFC\b/g, "automatic power factor correction (APFC)")
    .replace(/\bBLDC\b/g, "brushless DC")
    .replace(/\bDTMF\b/g, "DTMF (phone-tone)")
    .replace(/\b8051\b/g, "8051 microcontroller")
    .replace(/\bPIC\b/g, "PIC")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length > 10) t = t.charAt(0).toUpperCase() + t.slice(1);
  return t;
}

function buildNotes({ titleCode, title, ct }) {
  const lit = [
    `Title code: ${titleCode}`,
    `Vendor code: CT ${ct}`,
    `Source: ${ORIGIN}`,
    "India (Gadag) vendor catalogue — reference only; rewrite for your institute.",
  ].join("\n");
  return [
    "## Problem statement",
    `Reference topic CT ${ct}: ${title}. Reframe for a local final-year prototype.`,
    "",
    "## Main objective",
    `Design and demonstrate ${title.toLowerCase()} with clear tests and documentation.`,
    "",
    "## Specific objectives",
    "1. Literature review and safety constraints.\n2. Hardware/software specification.\n3. Prototype build and integration.\n4. Results, limits, and recommendations.",
    "",
    "## Recommendations",
    "Not an official DIT/DMI list; adapt scope to campus resources.",
    "",
    "## Literature and source",
    lit,
  ].join("\n");
}

function seedKey(ct, title) {
  const base = `creativity-think-ct-${ct}`;
  const h = crypto.createHash("sha1").update(normKey(title)).digest("hex").slice(0, 8);
  return `${base}-${h}`;
}

const dir = path.join(process.cwd(), "data", "titles-import");
const pastePath = path.join(dir, "creativity-think-gadag-paste.txt");
const rawPath = path.join(dir, "creativity-think-gadag-raw.txt");
let text = "";
if (fs.existsSync(pastePath)) text = fs.readFileSync(pastePath, "utf8");
else if (fs.existsSync(rawPath)) text = fs.readFileSync(rawPath, "utf8");
else {
  console.error("Missing creativity-think-gadag-paste.txt or -raw.txt");
  process.exit(1);
}

const parsed = parseBlob(text);
const seenTitle = new Set();
const unique = [];
for (const it of parsed) {
  const k = normKey(it.topic);
  if (seenTitle.has(k)) continue;
  seenTitle.add(k);
  unique.push(it);
}

console.log("CT_entries", parsed.length, "unique_topics", unique.length);

const rows = unique.map((it, i) => {
  const titleCode = `CT-REF-${String(i + 1).padStart(3, "0")}`;
  const title = rewriteTitle(it.topic);
  return {
    seed_key: seedKey(it.ct, it.topic),
    batch: BATCH,
    origin_ref: `${ORIGIN}#CT-${it.ct}`,
    original_title: clean(it.topic, 400),
    title,
    summary: clean(`Reference EEE project (CT ${it.ct}): ${title}.`, 500),
    hardware: null,
    communication: DOMAIN,
    status: "available",
    institution: INSTITUTION,
    course_code: COURSE,
    notes: buildNotes({ titleCode, title, ct: it.ct }),
    updated_at: new Date().toISOString(),
  };
});

for (const r of rows.slice(0, 6)) console.log(r.notes.match(/Vendor code: (\S+ \d+)/)?.[1], "—", r.title.slice(0, 72));

if (dry) process.exit(0);

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const { error, count } = await db.from("title_proposals").upsert(rows, { onConflict: "seed_key", count: "exact" });
if (error) {
  console.error(error.message);
  process.exit(1);
}
const { count: total } = await db
  .from("title_proposals")
  .select("id", { count: "exact", head: true })
  .like("seed_key", "creativity-think-ct-%");
console.log("UPSERTED", count ?? rows.length, "ROWS", total);