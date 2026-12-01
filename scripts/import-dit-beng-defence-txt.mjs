/**
 * Import DIT Beng Title Defending 2024/2025 from text export (names/supervisors stripped).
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

function clean(s, max = 400) {
  return String(s ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function normKey(s) {
  return s.toLowerCase().replace(/\W+/g, " ").replace(/\s+/g, " ").trim();
}

const TOPIC_MARK =
  /\b(Design|DEVELOP|DESIGNING|Implementation|IoT|IOT|SMART|GSM|WEARABLE|INTELLIGENT|AUTOMATIC|Digitization|Hybrid|AI\s|Real\s*-?\s*time|Gas\s+leak|SOLAR|AUTOMATED|DEVELOPING|Fast\s+traffic)/i;

function parseFile() {
  const raw = fs.readFileSync(path.join(process.cwd(), "data/titles-import/dit-beng-title-defence-2024-25.txt"), "utf8");
  const body = raw.replace(/\f/g, "\n");
  const lines = body.split(/\r?\n/);

  const regRe = /\b(2\d{11,12}|200120120023)\b/;
  const rowRe = /^\s*(\d+)\s+(.+)$/;

  const topics = [];
  let buf = [];
  let sn = null;
  let reg = null;

  const flush = () => {
    const joined = clean(buf.join(" "));
    if (!joined || joined.length < 12) {
      buf = [];
      return;
    }
  const m = TOPIC_MARK.exec(joined);
    let topic = m ? joined.slice(m.index).trim() : joined;
    topic = topic
      .replace(/\b(Dr\.?|Mr\.?|Ms\.?|Mrs\.?|Prof\.?|Eng\.?)\s+[A-Za-z].*$/i, "")
      .replace(/\b\d{11,13}\b/g, "")
      .trim();
    if (topic.length >= 12 && !/^(Mohamedi|Magdalena|GEOFREY)/i.test(topic)) {
      topics.push({ sn, reg, topic: clean(topic, 320) });
    }
    buf = [];
  };

  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    if (/^DAR ES SALAAM INSTITUTE/i.test(t)) continue;
    if (/^S\.\s*No\b/i.test(t)) continue;

    const regM = t.match(regRe);
    if (regM) {
      flush();
      reg = regM[1];
      const before = t.slice(0, regM.index).trim();
      const rowM = before.match(rowRe);
      if (rowM) {
        sn = Number(rowM[1]);
        const tail = rowM[2];
        const titleBit = TOPIC_MARK.exec(tail);
        if (titleBit) buf.push(tail.slice(titleBit.index));
        else if (!/^[A-Z][a-z]+\s/i.test(tail) || tail.length > 40) buf.push(tail);
      }
      const after = t.slice(regM.index + regM[0].length).trim();
      if (after && TOPIC_MARK.test(after)) buf.push(after);
      else if (after && !/^(Mr|Dr|Ms|Mrs|Prof|Eng)\b/i.test(after)) buf.push(after);
      continue;
    }

    if (TOPIC_MARK.test(t) && !regRe.test(t)) {
      if (buf.length) flush();
      const rowM = t.match(rowRe);
      if (rowM) sn = Number(rowM[1]);
      const idx = TOPIC_MARK.exec(t).index;
      buf.push(t.slice(idx));
      continue;
    }

    if (buf.length && !/^EEE\//i.test(t) && !/^\d+\s+[A-Z]{2,}/.test(t)) {
      if (!/^(Mr|Dr|Ms|Mrs|Prof|Eng)\.?\s/i.test(t) || t.length > 30) buf.push(t);
    }
  }
  flush();

  const seen = new Set();
  const unique = [];
  for (const item of topics) {
    const k = normKey(item.topic);
    if (seen.has(k)) continue;
    seen.add(k);
    unique.push(item);
  }
  return unique;
}

function buildNotes({ titleCode, title, reg, sn }) {
  return [
    "## Problem statement",
    `DIT BEng title defence 2024/25 (reg ${reg ?? "—"}): ${title}`,
    "",
    "## Literature and source",
    `Title code: ${titleCode}\nSource: ${ORIGIN}\nS/N: ${sn ?? "—"}`,
  ].join("\n");
}

const parsed = parseFile();
console.log("PARSED", parsed.length);
for (const p of parsed.slice(0, 8)) console.log(p.sn, p.reg, "—", p.topic.slice(0, 70));

const rows = parsed.map((it, i) => {
  const titleCode = `DIT-DEF25-${String(i + 1).padStart(3, "0")}`;
  const title = clean(it.topic.charAt(0).toUpperCase() + it.topic.slice(1), 280);
  const seed = `dit-def25-${crypto.createHash("sha1").update(titleCode).digest("hex").slice(0, 14)}`;
  return {
    seed_key: seed,
    batch: BATCH,
    origin_ref: `${ORIGIN}#${it.reg ?? titleCode}`,
    original_title: clean(it.topic, 400),
    title,
    summary: clean(`DIT ETE title defence 2024/25: ${title}.`, 500),
    hardware: null,
    communication: "Electronics and telecommunications · DIT",
    status: "available",
    institution: INSTITUTION,
    course_code: "ETE",
    notes: buildNotes({ titleCode, title, reg: it.reg, sn: it.sn }),
    updated_at: new Date().toISOString(),
  };
});

if (dry) process.exit(0);

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { error, count } = await db.from("title_proposals").upsert(rows, { onConflict: "seed_key", count: "exact" });
if (error) {
  console.error(error.message);
  process.exit(1);
}
console.log("UPSERTED", count ?? rows.length);