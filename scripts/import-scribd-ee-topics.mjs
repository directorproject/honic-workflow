/**
 * Import EE project topics from Scribd list (matric + names stripped).
 * Source: https://www.scribd.com/document/793903583/Project-presentation-title-defending
 *
 *   node scripts/import-scribd-ee-topics.mjs
 *   node scripts/import-scribd-ee-topics.mjs --dry-run
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const dry = process.argv.includes("--dry-run");
const INSTITUTION = "Reference catalogue (Scribd EE project list)";
const BATCH = "EE project topics · Scribd 2018/2019";
const COURSE = "ETE";
const DOMAIN = "Electronics and communication · reference catalogue";
const ORIGIN =
  "https://www.scribd.com/document/793903583/Project-presentation-title-defending";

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

const LINE_MAT =
  /^\d+\s+(?:(?:\d{4}\s*\/\s*(?:[23]\s*\/)?\s*\d{2,5})\s*EE?\s+)?(.+)$/i;
const TOPIC_MARK =
  /\b(AN\s+EVENT|THE\s+DESIGN|DESIGN\s+AND|DEVELOPMENT\s+OF|DESIGN\s+AND\s+DEVELOPMENT|AUTOMATIC|HIGH\s+TENSION|UNDERGROUND|SMART\s+|FIRE\s+ALARM|ALCOHOL|VOICE\s+BASED|VOICE\s+CODED|IoT\s+BASED|IOT\s+BASED|RFID\s+)/i;

function clean(s, max = 500) {
  return String(s ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function normKey(s) {
  return s.toLowerCase().replace(/&/g, " and ").replace(/\W+/g, " ").replace(/\s+/g, " ").trim();
}

function extractTopicFromTail(tail) {
  let s = tail
    .replace(/\s+adDownload\b[\s\S]*$/i, "")
    .replace(/\s+(ENGR\.?|MAL\.?|DR\.?)\s+[A-Z][\w.\s-]{2,}$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const m = TOPIC_MARK.exec(s);
  if (!m || m.index === undefined) return null;
  let topic = s.slice(m.index).trim();
  topic = topic.replace(/SYSTEMUSING/gi, "SYSTEM USING");
  return topic;
}

/** Turn one-line Scribd copy-paste into row lines (optional paste file). */
function normalizePasteBlob(text) {
  const cut = text.split(/\bdocManager\.addPage\b/i)[0] ?? text;
  const body = cut.replace(/LIST OF PROJECT TOPICS AND SUPERVISORS/gi, "\nLIST\n");
  const rows = [];
  const re =
    /(\d+)\s+((?:\d{4}\s*\/\s*(?:[23]\s*\/)?\s*\d{2,5}\s*EE?\s+)?.+?)(?=\s\d+\s+(?:\d{4}\/|(?:ELIJAH|FAROUK|MUHAMMAD)\b)|\sLIST\b|\sadDownload\b|$)/gi;
  let m;
  while ((m = re.exec(body))) {
    rows.push(`${m[1]} ${m[2].trim()}`);
  }
  return rows;
}

function parseRawFile() {
  const dir = path.join(process.cwd(), "data", "titles-import");
  const pastePath = path.join(dir, "scribd-ee-topics-supervisors-paste.txt");
  const rawPath = path.join(dir, "scribd-ee-topics-supervisors-raw.txt");
  let lines = fs
    .readFileSync(rawPath, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim() && !/^LIST OF PROJECT/i.test(l));
  if (fs.existsSync(pastePath)) {
    const extra = normalizePasteBlob(fs.readFileSync(pastePath, "utf8"));
    if (extra.length > lines.length) lines = extra;
  }

  const topics = [];
  for (const line of lines) {
    const m = line.trim().match(LINE_MAT);
    if (!m) continue;
    const topic = extractTopicFromTail(m[1]);
    if (topic && topic.length >= 18) topics.push(topic);
  }

  const seen = new Set();
  const unique = [];
  for (const t of topics) {
    const k = normKey(t);
    if (seen.has(k)) continue;
    seen.add(k);
    unique.push(t);
  }
  return unique;
}

function rewriteTitle(raw) {
  let t = clean(raw, 280);
  t = t
    .replace(/\bIOT\s+BASED\b/gi, "Internet-linked")
    .replace(/\bIoT\s+BASED\b/gi, "Internet-linked")
    .replace(/\bIOT\s+BASE\b/gi, "Internet-linked")
    .replace(/\bIOT\b/gi, "internet-linked sensing")
    .replace(/\bIoT\b/g, "internet-linked sensing")
    .replace(/\bGSM\b/g, "cellular SMS")
    .replace(/\bGPS\b/g, "satellite position")
    .replace(/\bRFID\b/g, "contactless ID")
    .replace(/\bArduino\b/gi, "microcontroller board")
    .replace(/\bANDROID PHONE\b/gi, "Android phone")
    .replace(/\bSMS\b/g, "text message")
    .replace(/\bUAV\b/g, "small drone")
    .replace(/\bDEAF AND DUMB\b/gi, "users with hearing and speech difficulties")
    .replace(/\bFUELESS\b/gi, "fuel-less")
    .replace(/\bCOSNTRUCTION\b/gi, "construction")
    .replace(/\bIMPLEMENTATIN\b/gi, "implementation")
    .replace(/\bSYTEM\b/gi, "system")
    .replace(/\bTRANSMETTER\b/gi, "transmitter")
    .replace(/\s+/g, " ")
    .trim();

  // Keep readable catalogue line; only shorten redundant openers slightly
  t = t.replace(/^THE\s+DESIGN AND IMPLEMENTATION OF\s+/i, "");
  if (t.length > 10) t = t.charAt(0).toUpperCase() + t.slice(1);
  return t.slice(0, 280);
}

function buildNotes({ titleCode, title, raw }) {
  const problem = `Many sites still handle ${title.toLowerCase()} with manual checks or disconnected tools. This reference topic from the Scribd EE project list can be reframed for a Tanzanian institute prototype.`;
  const main = `To design, implement, and evaluate ${title} as a working student prototype with clear objectives and test results.`;
  const specific = [
    "1. Review related systems and safety standards for this theme.",
    "2. Specify sensors, power, communication, and user interfaces.",
    "3. Build and integrate a prototype for the main use case.",
    "4. Test performance, document limits, and recommend improvements.",
  ].join("\n");
  const recs =
    "Use locally available parts, keep a test log, and adapt the original Scribd wording to your campus problem statement before title registration.";
  const lit = [
    `Title code: ${titleCode}`,
    `Source: ${ORIGIN}`,
    `Original list line (names removed): ${raw}`,
    "Reference catalogue — not a DIT Tanzania official list; rewrite for your cohort.",
  ].join("\n");
  return [
    "## Problem statement",
    problem,
    "",
    "## Main objective",
    main,
    "",
    "## Specific objectives",
    specific,
    "",
    "## Recommendations",
    recs,
    "",
    "## Literature and source",
    lit,
  ].join("\n");
}

function seed(titleCode) {
  return `scribd-ee-${crypto.createHash("sha1").update(titleCode.toLowerCase()).digest("hex").slice(0, 14)}`;
}

const raws = parseRawFile();
const rows = raws.map((raw, i) => {
  const titleCode = `SCRIBD-EE-${String(i + 1).padStart(3, "0")}`;
  const title = rewriteTitle(raw);
  const summary = clean(
    `Reference EE project: ${title}. Adapt the problem and hardware to your institution before you register the title.`,
    500,
  );
  return {
    seed_key: seed(titleCode),
    batch: BATCH,
    origin_ref: `${ORIGIN}#${titleCode}`,
    original_title: clean(raw, 400),
    title,
    summary,
    hardware: null,
    communication: DOMAIN,
    status: "available",
    institution: INSTITUTION,
    course_code: COURSE,
    notes: buildNotes({ titleCode, title, raw: clean(raw, 400) }),
    updated_at: new Date().toISOString(),
  };
});

console.log("PARSED", rows.length, "unique topics");
for (const r of rows.slice(0, 8)) console.log(r.notes.match(/Title code: (\S+)/)?.[1], "—", r.title);

if (dry) {
  console.log(JSON.stringify(rows.slice(0, 2), null, 2));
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
  .like("seed_key", "scribd-ee-%");
console.log("UPSERTED", count ?? rows.length, "SCRIBD_EE_ROWS", total);