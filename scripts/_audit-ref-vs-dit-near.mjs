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
    .replace(/&/g, " and ")
    .replace(/\W+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function tokens(s) {
  const stop = new Set(["a","an","the","and","or","of","for","to","in","on","with","using","based","system","design","smart","automatic"]);
  return new Set(norm(s).split(" ").filter((w) => w.length > 2 && !stop.has(w)));
}

function jaccard(a, b) {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter || 1);
}

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const all = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await db
    .from("title_proposals")
    .select("title, institution, batch, seed_key")
    .range(from, from + 999);
  if (error) throw error;
  if (!data?.length) break;
  all.push(...data);
  if (data.length < 1000) break;
}

const ref = (all ?? []).filter(
  (r) =>
    r.institution?.includes("Reference catalogue") ||
    r.seed_key?.startsWith("scribd-ee-") ||
    r.seed_key?.startsWith("ee-idea-") ||
    r.seed_key?.startsWith("creativity-think-") ||
    r.seed_key?.startsWith("iet-lucknow"),
);
const dit = (all ?? []).filter((r) => r.institution?.includes("Dar es Salaam"));
const legacy = (all ?? []).filter((r) => !r.institution && r.batch === "2024/2025");

const refTok = ref.map((r) => ({ r, t: tokens(r.title), n: norm(r.title) }));
const ditTok = dit.map((r) => ({ r, t: tokens(r.title), n: norm(r.title) }));
const legTok = legacy.map((r) => ({ r, t: tokens(r.title), n: norm(r.title) }));

const hits = [];
for (const a of refTok) {
  let best = null;
  for (const b of [...ditTok, ...legTok]) {
    if (a.n === b.n) continue;
    const sim = jaccard(a.t, b.t);
    if (sim < 0.72) continue;
    if (!best || sim > best.sim) best = { sim, b };
  }
  if (best) hits.push({ sim: best.sim, ref: a.r, match: best.b.r });
}
hits.sort((x, y) => y.sim - x.sim);

const exactRefDit = [];
for (const a of refTok) {
  for (const b of ditTok) {
    if (a.n === b.n) exactRefDit.push({ ref: a.r, dit: b.r });
  }
}

const lines = [
  "# Reference imports vs DIT / legacy — overlap scan",
  "",
  `Reference rows: ${ref.length} · DIT rows: ${dit.length} · legacy 2024/2025: ${legacy.length}`,
  "",
  `## Exact normalized title match (reference ↔ DIT): ${exactRefDit.length}`,
  "",
];
for (const x of exactRefDit.slice(0, 20)) {
  lines.push(`- **${x.ref.title}**`);
  lines.push(`  - Reference: ${x.ref.institution}`);
  lines.push(`  - DIT: ${x.dit.batch}`);
}
lines.push("", `## Near match (≥72% tokens), top ${Math.min(50, hits.length)}`, "");
for (const h of hits.slice(0, 50)) {
  lines.push(`**${Math.round(h.sim * 100)}%** · ${h.ref.title.slice(0, 55)}`);
  lines.push(`  - Ref: ${h.ref.institution?.slice(0, 50)}`);
  lines.push(`  - Match: ${h.match.title.slice(0, 55)} · ${h.match.institution ?? h.match.batch}`);
  lines.push("");
}

const out = path.join(process.cwd(), "data", "titles-import", "DUPLICATE-REF-VS-DIT.md");
fs.writeFileSync(out, lines.join("\n"));
console.log("exact", exactRefDit.length, "near", hits.length, "wrote", out);