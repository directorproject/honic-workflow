import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";

const envPath = path.join(process.cwd(), ".env.local");
for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  if (!process.env[m[1]]) process.env[m[1]] = v;
}

const parsed = JSON.parse(
  fs.readFileSync("data/titles-import/dit-beng-defence-2024-25-scribd-parsed.json", "utf8"),
);
const norm = (s) =>
  String(s)
    .toLowerCase()
    .replace(/\W+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data: dit } = await db
  .from("title_proposals")
  .select("title, batch")
  .ilike("institution", "%Dar es Salaam Institute of Technology%");
const { count: scribd } = await db
  .from("title_proposals")
  .select("id", { count: "exact", head: true })
  .like("seed_key", "scribd-ee-%");

const dbSet = new Set((dit ?? []).map((r) => norm(r.title)));
let overlap = 0;
const newOnes = [];
for (const t of parsed.titles) {
  if (dbSet.has(norm(t.title))) overlap++;
  else newOnes.push(t);
}
console.log("html_file_unique", parsed.count);
console.log("dit_db_rows", dit?.length);
console.log("scribd_nigeria_reference", scribd);
console.log("exact_title_overlap_with_existing_dit", overlap);
console.log("likely_new_vs_dit", newOnes.length);
console.log("sample_new", newOnes.slice(0, 8).map((t) => t.title));