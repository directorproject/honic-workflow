/**
 * Import DIT Beng Title Defending 2024/2025 from HTML parse JSON (clean titles).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const dry = process.argv.includes("--dry-run");
const INSTITUTION = "Dar es Salaam Institute of Technology (DIT)";
const BATCH = "BEng ETE · Title defence 2024/2025";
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

function clean(s, max = 280) {
  return String(s ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

const jsonPath = path.join(process.cwd(), "data/titles-import/dit-beng-defence-2024-25-scribd-parsed.json");
const { titles } = JSON.parse(fs.readFileSync(jsonPath, "utf8"));

const skip = /^(design automatic circuit system based on sendi|student queue|mburuma|mrema|geofrey|smart w system)$/i;

const rows = titles
  .filter((t) => t.title && t.title.length >= 15 && !skip.test(t.title))
  .map((it, i) => {
    const titleCode = `DIT-DEF25-${String(i + 1).padStart(3, "0")}`;
    let title = clean(it.title);
    if (title.length > 5) title = title.charAt(0).toUpperCase() + title.slice(1);
    const seed = `dit-def25-${crypto.createHash("sha1").update(titleCode).digest("hex").slice(0, 14)}`;
    const notes = [
      "## Problem statement",
      `DIT BEng ETE title defence cohort 2024/25 (${it.regNo ?? "reg withheld"}).`,
      "",
      "## Main objective",
      `Deliver prototype and report: ${title.toLowerCase()}`,
      "",
      "## Literature and source",
      `Title code: ${titleCode}\nReg: ${it.regNo ?? "—"}\nSource: ${ORIGIN}`,
    ].join("\n");
    return {
      seed_key: seed,
      batch: BATCH,
      origin_ref: `${ORIGIN}#${it.regNo ?? titleCode}`,
      original_title: clean(it.title, 400),
      title,
      summary: clean(`DIT ETE title defence 2024/25: ${title}.`, 500),
      communication: "Electronics and telecommunications · DIT",
      status: "available",
      institution: INSTITUTION,
      course_code: "ETE",
      notes,
      updated_at: new Date().toISOString(),
    };
  });

console.log("IMPORT", rows.length, "from", jsonPath);
rows.slice(0, 5).forEach((r) => console.log(r.title));

if (dry) process.exit(0);

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { error, count } = await db.from("title_proposals").upsert(rows, { onConflict: "seed_key", count: "exact" });
if (error) {
  console.error(error.message);
  process.exit(1);
}
console.log("UPSERTED", count ?? rows.length);