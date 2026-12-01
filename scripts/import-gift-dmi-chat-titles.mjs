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

function seed(title) {
  return `dmi-gift-${crypto.createHash("sha1").update(title.toLowerCase()).digest("hex").slice(0, 14)}`;
}

/** Plain catalogue titles — no names, numbers, or product acronyms in the title line. */
const CATALOGUE_TITLES = [
  {
    match: /fuel level/i,
    title: "Real-time fuel level monitoring for standby generators",
    summary:
      "Standby generators can run out of diesel without warning, which causes unplanned blackouts when mains power fails.",
    main: "To develop a reliable real-time fuel level monitoring system for standby generators that enables continuous monitoring.",
    specific:
      "1. Select and install a fuel level sensing method suited to diesel tanks on standby generators.\n2. Provide a local display and low-fuel warning before the tank runs dry.\n3. Test measurement accuracy and alarm timing against manual dipping.",
    recommendations:
      "Calibrate the sensor for each tank shape, log refill events, and extend the system with remote alerts if site power or network allows.",
  },
  {
    match: /predictive maintenance|cnc/i,
    title: "Sensor-based predictive maintenance for a small CNC machine",
    summary:
      "Small CNC machines in workshops are often serviced only after a fault, which increases downtime and repair cost.",
    main: "To construct a small CNC prototype and implement threshold-based condition monitoring for early fault detection before serious failure.",
    specific:
      "1. Fit condition sensors to monitor vibration, temperature, or current on the CNC prototype.\n2. Implement threshold rules that flag wear or misalignment before a breakdown.\n3. Compare maintenance actions and downtime with reactive servicing.",
    recommendations:
      "Retrain thresholds using logs from normal shifts, and keep sensor placement consistent when the tool or workpiece changes.",
  },
  {
    match: /aircraft wing|actuation/i,
    title: "Backup actuation for emergency aircraft wing control",
    summary:
      "Loss of primary wing actuation in an emergency can leave flight surfaces without a dependable backup path.",
    main: "To design a backup actuation mechanism for emergency aircraft wing control.",
    specific:
      "1. Select materials suitable for a wing structure prototype.\n2. Design and build a wing prototype with a spare actuator path.\n3. Install a microcontroller to drive the servo motor for emergency actuation tests.",
    recommendations:
      "Limit tests to bench or lab-scale prototypes, document safety interlocks, and align material choices with aviation reference data.",
  },
  {
    match: /fire detection/i,
    title: "Multi-sensor fire detection and alarm system",
    summary:
      "Single-sensor fire alarms can miss slow smoulders or nuisance-trip on dust, especially in engine and storage bays.",
    main: "To develop multi-sensor data collection that captures real-time inputs from temperature, smoke, and flame sensors to detect potential fire incidents.",
    specific:
      "1. Integrate temperature, smoke, and flame sensors on one controller.\n2. Fuse sensor readings to raise a local alarm with minimal false trips.\n3. Test detection speed against controlled test sources in a safe area.",
    recommendations:
      "Service sensors on a fixed schedule, log alarm events for review, and mark no-test zones where open flame is prohibited.",
  },
  {
    match: /dual water|water management/i,
    title: "Dual water sensing for automatic pump and tank control",
    summary:
      "Manual pump control and guesswork on tank level waste water and energy and can burn out pumps on dry run.",
    main: "To design an intelligent dual water sensing system that improves water management by automatically controlling the pump and water levels.",
    specific:
      "1. Design automatic pump control using ultrasonic and flow sensing.\n2. Develop dry-run protection for the pump.\n3. Evaluate the prototype for water and energy savings compared with manual operation.",
    recommendations:
      "Mount the level sensor clear of turbulence, test dry-run protection with the intake blocked, and record weekly water use.",
  },
  {
    match: /payroll|biometric attendance/i,
    title: "Biometric attendance and payroll for temporary industrial workers",
    summary:
      "Factories that hire temporary workers often rely on paper attendance, which slows payroll and invites disputes.",
    main: "To design a payroll system based on biometric attendance for temporary industrial workers in Tanzania.",
    specific:
      "1. Design a biometric attendance capture system for shift check-in and check-out.\n2. Design an automated payroll calculation module from recorded hours.\n3. Validate the payroll workflow with sample industrial shift patterns.",
    recommendations:
      "Follow local labour and data-protection guidance, keep offline backup of attendance logs, and run a parallel paper check during pilot weeks.",
  },
  {
    match: /irrigation|timer/i,
    title: "Sensor-driven versus timer irrigation with field data logging",
    summary:
      "Timer-only irrigation often over-waters some beds and under-waters others, raising pump cost and soil stress.",
    main: "To design and compare soil-moisture-controlled and timer-controlled irrigation in terms of water use, pump energy, and soil moisture regulation.",
    specific:
      "1. Design and implement two control modes on one prototype with separate firmware.\n2. Calibrate soil-moisture sensing and irrigation control setpoints.\n3. Compare water use, pump energy, and soil moisture range against timer-only control using logged field data.",
    recommendations:
      "Log data to removable storage for the comparison period, shield sensors from direct sun, and repeat the trial in a dry and a wet week.",
  },
  {
    match: /container|seaport|port of dar/i,
    title: "Web and camera-assisted container handling for seaport gates",
    summary:
      "Support gate staff at Dar es Salaam port with a web dashboard and vision checks on containers and trucks.",
    main: "To design a system that improves container management at the Port of Dar es Salaam and works with existing port digital platforms.",
    specific:
      "1. Review manual container handling at the port through observation, staff input, and document review.\n2. Train vision models for container identification, damage checks, and truck number plates with held-out test images.\n3. Link the web dashboard and camera checks to gate workflows and measure processing time and error rates.",
    recommendations:
      "Pilot on a single gate lane with port ICT approval, use only images cleared for training, and refine models as more local gate footage is collected.",
  },
];

function buildNotes(entry) {
  return [
    "## Problem statement",
    entry.summary,
    "",
    "## Main objective",
    entry.main,
    "",
    "## Specific objectives",
    entry.specific,
    "",
    "## Recommendations",
    entry.recommendations,
    "",
    "## Literature and source",
    "Title shared from DMI BMTE cohort (Gift DMI export). Build your own literature review and adapt the problem to your course.",
  ].join("\n");
}

function parseFile() {
  return CATALOGUE_TITLES.map((entry) => rowFor(entry));
}

function rowFor(entry) {
  return {
    seed_key: seed(entry.title),
    batch: BATCH,
    origin_ref: ORIGIN,
    title: entry.title,
    summary: entry.summary,
    hardware: null,
    communication: DOMAIN,
    status: "available",
    institution: INSTITUTION,
    course_code: COURSE,
    notes: buildNotes(entry),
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