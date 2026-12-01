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
const norm = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/\W+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const all = [];
for (let from = 0; ; from += 1000) {
  const { data } = await db
    .from("title_proposals")
    .select("title")
    .neq("status", "dropped")
    .range(from, from + 999);
  if (!data?.length) break;
  all.push(...data);
  if (data.length < 1000) break;
}
const m = new Map();
for (const r of all) {
  const k = norm(r.title);
  m.set(k, (m.get(k) ?? 0) + 1);
}
const dupes = [...m.entries()].filter(([, c]) => c > 1);
console.log("active", all.length, "dup_groups", dupes.length);
if (dupes.length) console.log(dupes.slice(0, 10));