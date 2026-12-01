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

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data, count, error } = await db
  .from("title_proposals")
  .select("batch", { count: "exact" })
  .like("seed_key", "scribd-ee-%");
if (error) throw error;
const byBatch = {};
for (const r of data ?? []) byBatch[r.batch] = (byBatch[r.batch] ?? 0) + 1;
console.log("scribd-ee total:", count ?? data?.length);
console.log("batches:", byBatch);