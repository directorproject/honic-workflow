/**
 * Soft-drop duplicate titles (keep one canonical row per normalized title).
 *
 *   node scripts/drop-duplicate-titles.mjs --dry-run
 *   node scripts/drop-duplicate-titles.mjs
 */
import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";

const dry = process.argv.includes("--dry-run");

const envPath = path.join(process.cwd(), ".env.local");
for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  if (!process.env[m[1]]) process.env[m[1]] = v;
}

const norm = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\b(internet-linked|internet linked sensing|cellular sms)\b/g, " ")
    .replace(/\b(iot|gsm|rfid|arduino|8051|pic)\b/g, " ")
    .replace(/\W+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function keeperScore(row) {
  let s = 0;
  const inst = row.institution ?? "";
  const batch = row.batch ?? "";
  const sk = row.seed_key ?? "";
  const title = row.title ?? "";

  if (inst.includes("Dar es Salaam Institute")) s += 200;
  else if (inst.includes("DMI")) s += 180;
  else if (inst && !inst.includes("Reference")) s += 120;
  else if (inst.includes("Reference catalogue")) s += 30;

  if (batch.includes("OD NTA Level 6")) s += 40;
  if (batch.includes("BENG22") || batch.includes("BENG 19")) s += 35;
  if (batch === "2024/2025") s -= 80;
  if (sk.startsWith("od-nta6-")) s -= 60;
  if (sk.startsWith("ete-cst-")) s -= 30;

  // Prefer complete Creativity Think titles over parser orphans
  if (sk.startsWith("creativity-think-")) {
    if (/\bUSING\s*$/i.test(title.trim())) s -= 100;
    if (/cellular SMS cellular SMS|internet-linked internet-linked/i.test(title)) s -= 80;
    if (/SENSOR BASED PROJECT\s*$/i.test(title)) s -= 40;
  }

  s += Math.min(title.length, 240) / 3;
  return s;
}

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const all = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await db
    .from("title_proposals")
    .select("id, title, institution, batch, seed_key, status")
    .neq("status", "dropped")
    .range(from, from + 999);
  if (error) throw error;
  if (!data?.length) break;
  all.push(...data);
  if (data.length < 1000) break;
}

const byNorm = new Map();
for (const row of all) {
  const k = norm(row.title);
  if (!k || k.length < 8) continue;
  if (!byNorm.has(k)) byNorm.set(k, []);
  byNorm.get(k).push(row);
}

const toDrop = [];
for (const [key, rows] of byNorm) {
  if (rows.length < 2) continue;
  const sorted = [...rows].sort((a, b) => keeperScore(b) - keeperScore(a));
  const keeper = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    toDrop.push({ key, drop: sorted[i], keep: keeper });
  }
}

console.log("active_rows", all.length);
console.log("duplicate_groups", [...byNorm.values()].filter((r) => r.length > 1).length);
console.log("to_drop", toDrop.length);

for (const x of toDrop.slice(0, 12)) {
  console.log(
    "DROP",
    x.drop.batch?.slice(0, 35),
    "|",
    x.drop.title?.slice(0, 50),
    "→ keep",
    x.keep.institution?.slice(0, 25) ?? x.keep.batch?.slice(0, 25),
  );
}

if (dry) process.exit(0);

const now = new Date().toISOString();
const ids = toDrop.map((x) => x.drop.id);
for (let i = 0; i < ids.length; i += 100) {
  const chunk = ids.slice(i, i + 100);
  const { error } = await db.from("title_proposals").update({ status: "dropped", updated_at: now }).in("id", chunk);
  if (error) {
    console.error(error);
    process.exit(1);
  }
}

const { count: remaining } = await db
  .from("title_proposals")
  .select("id", { count: "exact", head: true })
  .neq("status", "dropped");

console.log("dropped", ids.length, "active_titles_now", remaining);