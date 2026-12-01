/**
 * Import DMI BMTE titles from WhatsApp export (Gift DMI zip). Strips names, reg numbers, and phones.
 * Titles use plain TZ-style FYP wording (no student identifiers).
 *
 *   node scripts/import-gift-dmi-chat-titles.mjs
 *   node scripts/import-gift-dmi-chat-titles.mjs --dry-run
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const dry = process.argv.includes("--dry-run");
const INSTITUTION = "Dar es Salaam Maritime Institute (DMI)";
const BATCH = "DMI BMTE 2022/2023";
const COURSE = "ETE";
const DOMAIN = "BMTE final year project";
const ORIGIN = "portal://titles-import/gift-dmi-chat";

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

function clean(s, max = 2000) {
  return String(s ?? "")
    .replace(/\s+/g, " ")
    .replace(/\u00a0/g, " ")
    .trim()
    .slice(0, max);
}

function seed(title) {
  return `dmi-gift-${crypto.createHash("sha1").update(title.toLowerCase()).digest("hex").slice(0, 14)}`;
}

function stripPersonalLines(text) {
  return text
    .split(/\r?\n/)
    .filter((line) => {
      const l = line.trim();
      if (!l) return false;
      if (/^\[.*\]\s*\*\*/.test(l) && !/\[Forwarded\]/i.test(l)) return false;
      if (/\[Forwarded\]/i.test(l) && /^(name|names)\s*:/i.test(l.replace(/.*\[Forwarded\]\s*/i, ""))) return false;
      if (/^NAME\s*:/i.test(l)) return false;
      if (/^(phone|contact|active phone)/i.test(l)) return false;
      if (/^\+?255\d|^\d{9,12}$/.test(l.replace(/\s/g, ""))) return false;
      if (/BMTE\/\d{2}\/\d{3}/i.test(l)) return false;
      if (/Reg(istration)?\s*(no\.?|number)?\s*:/i.test(l)) return false;
      if (/^[A-Z][A-Za-z]+(\s+[A-Za-z]+){2,}$/.test(l) && !/title|objective|aim|specific/i.test(l)) return false;
      return true;
    })
    .join("\n");
}

function forwardedSections(md) {
  return md.split(/\[Forwarded\]/i).slice(1).map((part) => stripPersonalLines(part));
}

/** Plain catalogue titles — no names, numbers, or product acronyms in the title line. */
const CATALOGUE_TITLES = [
  {
    match: /fuel level/i,
    title: "Real-time fuel level monitoring for standby generators",
    summary: "Monitor diesel level in standby generators so operators can refill before a blackout.",
  },
  {
    match: /predictive maintenance|cnc/i,
    title: "Sensor-based predictive maintenance for a small CNC machine",
    summary: "Use condition sensors and simple fault rules to spot CNC wear before a breakdown.",
  },
  {
    match: /aircraft wing|actuation/i,
    title: "Backup actuation for emergency aircraft wing control",
    summary: "Design a spare actuator path for wing control when the main system fails in an emergency.",
  },
  {
    match: /fire detection/i,
    title: "Multi-sensor fire detection and alarm system",
    summary: "Combine temperature, smoke, and flame inputs to raise a local fire alarm faster.",
  },
  {
    match: /dual water|water management/i,
    title: "Dual water sensing for automatic pump and tank control",
    summary: "Use ultrasonic and flow sensing to run the pump, protect dry-run, and keep tank levels steady.",
  },
  {
    match: /payroll|biometric attendance/i,
    title: "Biometric attendance and payroll for temporary industrial workers",
    summary: "Capture shift attendance with biometrics and calculate pay for short-term factory workers.",
  },
  {
    match: /irrigation|timer/i,
    title: "Sensor-driven versus timer irrigation with field data logging",
    summary: "Compare soil-moisture control and fixed-timer watering for water and pump energy use.",
  },
  {
    match: /container|seaport|port of dar/i,
    title: "Web and camera-assisted container handling for seaport gates",
    summary: "Support gate staff at Dar es Salaam port with a web dashboard and vision checks on containers and trucks.",
  },
];

function objectivesFromBody(body) {
  const main =
    body.match(/(?:MAIN OBJECTIVE|THE MAIN OBJECTIVE|Main objective\.?|General\s+Objective)[:\s]*([^]+?)(?=Specific|1\.3\.2|--Aims|AIM:|Objective:|$)/i)?.[1] ||
    body.match(/Aim[;:]?\s*([^]+?)(?=Objective:|Specific|$)/i)?.[1] ||
    "";
  const specific = body.match(/(?:Specific objectives|Specific|1\.3\.2|--Aims|AIM:)[^]*$/i)?.[0] || "";
  const combined = clean(`${main}\n${specific}`, 1600);
  return combined
    .replace(/\(\d+\)/g, "")
    .replace(/\bYOLO\b/gi, "object detection")
    .replace(/\bTrOCR\b/gi, "text recognition")
    .replace(/\b\d{2}\/\d{2}\/\d{2}\b/g, "")
    .replace(/\b(70\/20\/10|mAP)\b/gi, "")
    .trim();
}

function buildNotes(mapped, objectives) {
  const specific =
    objectives ||
    "1. Review related projects and standards for this topic.\n2. Design and build a prototype suited to local conditions.\n3. Test the prototype and document results.";
  return [
    "## Main objective",
    mapped.summary,
    "",
    "## Specific objectives",
    specific,
    "",
    "## Literature and source",
    "Title shared from DMI BMTE cohort (Gift DMI export). Build your own literature review and adapt the problem to your course.",
  ].join("\n");
}

function parseFile() {
  const mdPath = path.join(process.cwd(), "data", "titles-import", "gift-dmi-chat.md");
  const sections = forwardedSections(fs.readFileSync(mdPath, "utf8"));
  return CATALOGUE_TITLES.map((entry) => {
    const section = sections.find((s) => entry.match.test(s)) || "";
    const objectives = objectivesFromBody(section);
    return rowFor({ title: entry.title, summary: entry.summary }, objectives);
  });
}

function rowFor(mapped, objectives) {
  return {
    seed_key: seed(mapped.title),
    batch: BATCH,
    origin_ref: ORIGIN,
    title: mapped.title,
    summary: mapped.summary,
    hardware: null,
    communication: DOMAIN,
    status: "available",
    institution: INSTITUTION,
    course_code: COURSE,
    notes: buildNotes(mapped, objectives),
    updated_at: new Date().toISOString(),
  };
}

const rows = parseFile();
console.log("PARSED", rows.length);
for (const r of rows) console.log("-", r.title);

if (dry) {
  console.log(JSON.stringify(rows, null, 2));
  process.exit(0);
}

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
(async () => {
  const { error, count } = await db.from("title_proposals").upsert(rows, { onConflict: "seed_key", count: "exact" });
  if (error) {
    console.error(error.message);
    process.exit(1);
  }
  const { count: total } = await db
    .from("title_proposals")
    .select("id", { count: "exact", head: true })
    .like("seed_key", "dmi-gift-%");
  console.log("UPSERTED", count ?? rows.length, "DMI_GIFT_ROWS", total);
})();