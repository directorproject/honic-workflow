/**
 * Import IET Lucknow ECE project catalogue from PDF (parsed JSON).
 * Rewrites titles in plain TZ catalogue style; full brief in notes (incl. title code).
 *
 *   python scripts/_parse-iet-ece-pdf.py
 *   node scripts/import-iet-lucknow-ece-titles.mjs
 *   node scripts/import-iet-lucknow-ece-titles.mjs --dry-run
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const dry = process.argv.includes("--dry-run");
const INSTITUTION = "Institute of Engineering and Technology (IET) Lucknow";
const COURSE = "ETE";
const DOMAIN = "Electronics and communication · reference catalogue";
const ORIGIN = "Projects of Electronics and communication deptt._1.pdf";
const SOURCE_TAG = "portal://titles-import/iet-lucknow-ece";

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

const jsonPath = path.join(process.cwd(), "data", "titles-import", "iet-lucknow-ece-parsed.json");
const parseScript = path.join(process.cwd(), "scripts", "_parse-iet-ece-pdf.py");
if (!fs.existsSync(jsonPath)) {
  spawnSync("python", [parseScript], { stdio: "inherit" });
}

const { topics } = JSON.parse(fs.readFileSync(jsonPath, "utf8"));

const FIX_RAW = new Map([
  ["vehicle accident", "Vehicle accident prevention using onboard sensing and driver alerts"],
  ["monitoring system", "Air pollution monitoring with distributed sensors and local alerts"],
  ["processor using mips32", "RISC processor study platform using a MIPS-style architecture (simulation)"],
  ["chauhan online voting system", "Online voting system with voter verification and audit logging"],
  ["drought surveillance and smart cultivation system", "Drought surveillance and smart cultivation using soil and weather sensing"],
  [
    "real time oscilloscope and its application using",
    "Real-time oscilloscope display using a microcontroller and colour screen",
  ],
  ["brain tumour detection usingh matlab gui", "Brain scan review assistant using image processing and a simple interface"],
  ["brain tumor detection using matlab and gui", "Brain scan review assistant using image processing and a simple interface"],
  ["deaf and dumb recognition system", "Sign-and-gesture recognition aid for users with hearing and speech difficulties"],
  ["hand talk assistive technology for deaf and dumb people using flex sensor", "Wearable flex-sensor glove to translate hand signs into text or speech"],
  ["automation using speech recognition", "Room and device control using speech commands"],
  ["power optimizing street light with smart automation and motion detection", "Street lighting that dims with motion sensing to save power"],
  ["gsm based fire alarm using arduino", "Cellular SMS fire alarm linked to smoke and heat sensors"],
  ["automation and power curtailment using iot", "Home energy curtailment using internet-linked switches and metering"],
  ["iot garbage monitoring system", "Waste bin level monitoring with wireless alerts"],
]);

function clean(s, max = 2200) {
  return String(s ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function seed(titleCode) {
  return `iet-lucknow-ece-${crypto.createHash("sha1").update(titleCode.toLowerCase()).digest("hex").slice(0, 14)}`;
}

function rewriteTitle(raw) {
  let t = clean(raw, 280);
  const normKey = (s) => s.toLowerCase().replace(/&/g, " and ").replace(/\W+/g, " ").trim();
  const key = normKey(t);
  for (const [needle, replacement] of FIX_RAW) {
    if (key === needle || key.startsWith(needle)) return replacement;
  }
  t = t
    .replace(/\bMATLAB\b/gi, "PC-based tools")
    .replace(/\bMatlab\b/g, "PC-based tools")
    .replace(/\bArduino\b/gi, "microcontroller board")
    .replace(/\bRaspberry Pi\b/gi, "compact single-board computer")
    .replace(/\bVHDL\b/g, "hardware description workflow")
    .replace(/\bVerilog HDL\b/gi, "hardware description workflow")
    .replace(/\bGSM\b/g, "cellular SMS")
    .replace(/\bIOT\b/gi, "internet-linked sensing")
    .replace(/\bIoT\b/g, "internet-linked sensing")
    .replace(/\bSCADA\b/g, "supervisory control")
    .replace(/\bDTMF\b/g, "tone-dialling")
    .replace(/\bDSP\b/g, "digital signal processing")
    .replace(/\bGUI\b/g, "graphical interface")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length > 8) {
    t = t.charAt(0).toUpperCase() + t.slice(1);
  }
  return t.slice(0, 280);
}

function problemFrom(title, detail, raw) {
  if (detail?.problem) return clean(detail.problem.replace(/^[•\u25cf\-]\s*/gm, ""), 1200);
  const topic = title.toLowerCase();
  return clean(
    `Work related to ${title} is often still done manually or with tools that do not fit local workshop, campus, or community conditions in Tanzania. ` +
      `This catalogue entry (${raw}) is adapted from the IET Lucknow electronics and communication project list as a starting point for your own problem statement and prototype plan.`,
    900,
  );
}

function mainObjective(title) {
  return `To design, implement, and evaluate ${title} as a working student prototype, with clear requirements, testing, and documentation.`;
}

function specificObjectives(title) {
  return [
    `1. Review prior projects and standards related to ${title}.`,
    "2. Define sensors, interfaces, power, and communication needs for a local use case.",
    "3. Build and integrate a prototype that demonstrates the main functions.",
    "4. Test against requirements, record limits, and note safety and environmental constraints.",
    "5. Write up results, recommendations, and follow-on improvements.",
  ].join("\n");
}

function recommendations(title, detail) {
  if (detail?.solution) return clean(detail.solution, 900);
  return clean(
    `Pilot ${title} with realistic users or lab conditions, keep a parts and test log, and adapt components to parts available in Tanzania before final demonstration.`,
    600,
  );
}

function explanation(detail) {
  const parts = [detail?.overview, detail?.solution].filter(Boolean).map((s) => clean(s, 700));
  return parts.length ? parts.join(" ") : null;
}

function buildNotes({ titleCode, title, problem, main, specific, recs, explain, year }) {
  const lit = [
    `Title code: ${titleCode}`,
    `Source: ${ORIGIN} (academic year ${year}).`,
    "Imported as a reference catalogue title — rewrite the problem for your institution and cite your own literature.",
    explain ? `Project explanation (from source synopsis): ${explain}` : null,
  ]
    .filter(Boolean)
    .join("\n");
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

const rows = [];
for (const item of topics) {
  const raw = clean(item.raw_topic, 400);
  const title = rewriteTitle(raw);
  const titleCode = item.title_code || `IET-ECE-${item.year?.slice(2, 4) ?? "00"}-00`;
  const batch = `IET Lucknow ECE · ${item.year}`;
  const detail = item.detail ?? null;
  const problem = problemFrom(title, detail, raw);
  const main = mainObjective(title);
  const specific = specificObjectives(title);
  const recs = recommendations(title, detail);
  const explain = explanation(detail);
  const summary = clean(problem.split(".").slice(0, 2).join(".") + ".", 500);

  rows.push({
    seed_key: seed(titleCode),
    batch,
    origin_ref: `${SOURCE_TAG}#${titleCode}`,
    original_title: raw,
    title,
    summary,
    hardware: null,
    communication: DOMAIN,
    status: "available",
    institution: INSTITUTION,
    course_code: COURSE,
    notes: buildNotes({ titleCode, title, problem, main, specific, recs, explain, year: item.year }),
    updated_at: new Date().toISOString(),
  });
}

console.log("ROWS", rows.length);
for (const r of rows.slice(0, 5)) console.log(r.notes?.match(/Title code: (\S+)/)?.[1], "—", r.title);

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
  .like("seed_key", "iet-lucknow-ece-%");
console.log("UPSERTED", count ?? rows.length, "IET_LUCKNOW_ROWS", total);