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
    .replace(/\b(internet-linked|internet linked sensing|cellular sms|radio link)\b/g, " ")
    .replace(/\b(iot|gsm|rfid|arduino|8051|pic)\b/g, " ")
    .replace(/\W+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function tokenSet(s) {
  const stop = new Set([
    "a","an","the","and","or","of","for","to","in","on","with","using","based","system","design",
    "implementation","construction","project","smart","automatic","real","time","via","from","by",
  ]);
  return new Set(norm(s).split(" ").filter((w) => w.length > 2 && !stop.has(w)));
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const pageSize = 1000;
let all = [];
for (let from = 0; ; from += pageSize) {
  const { data, error } = await db
    .from("title_proposals")
    .select("id, title, batch, institution, seed_key, status, origin_ref")
    .neq("status", "dropped")
    .range(from, from + pageSize - 1);
  if (error) throw error;
  if (!data?.length) break;
  all.push(...data);
  if (data.length < pageSize) break;
}

const byNorm = new Map();
for (const row of all) {
  const k = norm(row.title);
  if (!k || k.length < 8) continue;
  if (!byNorm.has(k)) byNorm.set(k, []);
  byNorm.get(k).push(row);
}

const exactDupes = [...byNorm.entries()].filter(([, rows]) => rows.length > 1);
exactDupes.sort((a, b) => b[1].length - a[1].length);

const SOURCE_BUCKET = (row) => {
  const sk = row.seed_key ?? "";
  if (sk.startsWith("scribd-ee-")) return "scribd-nigeria-ee";
  if (sk.startsWith("ee-idea-")) return "ee-100-ideas";
  if (sk.startsWith("creativity-think-ct-")) return "creativity-think";
  if (sk.startsWith("iet-lucknow")) return "iet-lucknow";
  if (sk.includes("dmi-gift")) return "gift-dmi";
  if (sk.includes("beng22") || row.batch?.includes("BENG22")) return "dit-beng22";
  if (row.institution?.includes("Dar es Salaam")) return "dit-tz";
  if (row.institution?.includes("Reference")) return "reference-other";
  return "other";
};

const crossSource = exactDupes.filter(([, rows]) => {
  const buckets = new Set(rows.map(SOURCE_BUCKET));
  return buckets.size > 1;
});

// Near-duplicates: same institution family, high token overlap, not exact norm
const rowsWithTokens = all.map((r) => ({ row: r, n: norm(r.title), tok: tokenSet(r.title) }));
const nearPairs = [];
const seenPair = new Set();
for (let i = 0; i < rowsWithTokens.length; i++) {
  for (let j = i + 1; j < rowsWithTokens.length; j++) {
    const a = rowsWithTokens[i];
    const b = rowsWithTokens[j];
    if (a.n === b.n) continue;
    const sim = jaccard(a.tok, b.tok);
    if (sim < 0.82) continue;
    const key = [a.row.id, b.row.id].sort().join("|");
    if (seenPair.has(key)) continue;
    seenPair.add(key);
    nearPairs.push({ sim, a: a.row, b: b.row });
  }
}
nearPairs.sort((x, y) => y.sim - x.sim);
const nearTop = nearPairs.slice(0, 80);

const withinRef = exactDupes.filter(([, rows]) => {
  const inst = new Set(rows.map((r) => r.institution));
  return inst.size === 1 && rows[0].institution?.includes("Reference");
});

const report = {
  generated_at: new Date().toISOString(),
  total_rows: all.length,
  exact_duplicate_group_count: exactDupes.length,
  rows_in_exact_duplicate_groups: exactDupes.reduce((n, [, r]) => n + r.length, 0),
  cross_source_exact_group_count: crossSource.length,
  reference_only_exact_group_count: withinRef.length,
  near_duplicate_pairs_total: nearPairs.length,
  near_duplicate_pairs_in_report: nearTop.length,
  exact_duplicate_groups: exactDupes.slice(0, 200).map(([k, rows]) => ({
    normalized: k,
    count: rows.length,
    sources: [...new Set(rows.map(SOURCE_BUCKET))],
    items: rows.map((r) => ({
      id: r.id,
      title: r.title,
      institution: r.institution,
      batch: r.batch,
      seed_key: r.seed_key,
      bucket: SOURCE_BUCKET(r),
    })),
  })),
  cross_source_exact: crossSource.slice(0, 60).map(([k, rows]) => ({
    normalized: k,
    count: rows.length,
    items: rows.map((r) => ({
      title: r.title,
      institution: r.institution,
      batch: r.batch,
      bucket: SOURCE_BUCKET(r),
    })),
  })),
  near_duplicates_top: nearTop.map(({ sim, a, b }) => ({
    similarity: Math.round(sim * 1000) / 1000,
    title_a: a.title,
    inst_a: a.institution,
    batch_a: a.batch,
    title_b: b.title,
    inst_b: b.institution,
    batch_b: b.batch,
  })),
};

const outPath = path.join(process.cwd(), "data", "titles-import", "duplicate-titles-audit.json");
fs.writeFileSync(outPath, JSON.stringify(report, null, 2));

console.log("total_rows", report.total_rows);
console.log("exact_duplicate_groups", report.exact_duplicate_group_count);
console.log("rows_affected_exact", report.rows_in_exact_duplicate_groups);
console.log("cross_source_exact_groups", report.cross_source_exact_group_count);
console.log("reference_internal_exact_groups", report.reference_only_exact_group_count);
console.log("near_dup_pairs_computed", nearPairs.length, "top_in_report", nearTop.length);
console.log("written", outPath);

console.log("\n--- cross-source exact (first 15) ---");
for (const g of report.cross_source_exact.slice(0, 15)) {
  console.log(`[${g.count}]`, g.normalized.slice(0, 70));
  for (const it of g.items) console.log("   ", it.bucket, "|", it.batch?.slice(0, 40), "|", it.title.slice(0, 55));
}