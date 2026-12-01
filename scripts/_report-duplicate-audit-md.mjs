import fs from "fs";
import path from "path";

const audit = JSON.parse(
  fs.readFileSync("data/titles-import/duplicate-titles-audit.json", "utf8"),
);

const isRef = (inst) =>
  inst?.includes("Reference catalogue") ||
  inst?.includes("IET Lucknow") ||
  inst?.includes("Scribd");

const refKeys = (a) =>
  a.seed_key?.startsWith("scribd-ee-") ||
  a.seed_key?.startsWith("ee-idea-") ||
  a.seed_key?.startsWith("creativity-think-") ||
  a.seed_key?.startsWith("iet-lucknow");

function lineItem(title, inst, batch) {
  return `- **${title}** — ${inst ?? "(no institution)"} · ${batch ?? ""}`;
}

const exactRef = audit.exact_duplicate_groups.filter((g) =>
  g.items.some((i) => refKeys({ seed_key: i.seed_key }) || isRef(i.institution)),
);

const exactRefOnly = audit.exact_duplicate_groups.filter((g) =>
  g.items.every((i) => refKeys({ seed_key: i.seed_key }) || isRef(i.institution)),
);

const nearAll = audit.near_duplicates_top ?? [];
const nearRefVsRef = nearAll.filter(
  (p) => isRef(p.inst_a) && isRef(p.inst_b) && p.inst_a !== p.inst_b,
);
const nearRefVsDit = nearAll.filter(
  (p) =>
    (isRef(p.inst_a) && p.inst_b?.includes("Dar es Salaam")) ||
    (isRef(p.inst_b) && p.inst_a?.includes("Dar es Salaam")),
);
const nearRefVsLegacy = nearAll.filter((p) => {
  const aRef = isRef(p.inst_a) || refKeys({ seed_key: p.title_a });
  const bRef = isRef(p.inst_b) || refKeys({ seed_key: p.title_b });
  const aDit = p.inst_a?.includes("Dar es Salaam") || p.batch_a?.includes("2024/2025");
  const bDit = p.inst_b?.includes("Dar es Salaam") || p.batch_b?.includes("2024/2025");
  return (aRef && (bDit || p.inst_b === null)) || (bRef && (aDit || p.inst_a === null));
});

// Expand near scan: read full near_pairs if we only have top 54 - for report use what we have

const lines = [];
lines.push("# Duplicate project titles audit");
lines.push("");
lines.push(`Generated: ${audit.generated_at}`);
lines.push("");
lines.push("## Summary");
lines.push("");
lines.push(`| Metric | Count |`);
lines.push(`|--------|------:|`);
lines.push(`| Total rows in \`title_proposals\` | ${audit.total_rows} |`);
lines.push(`| Exact duplicate groups (normalized title) | ${audit.exact_duplicate_group_count} |`);
lines.push(`| Rows sitting in an exact-duplicate group | ${audit.rows_in_exact_duplicate_groups} |`);
lines.push(`| Exact groups touching **new reference imports** | ${exactRef.length} |`);
lines.push(`| Exact groups **only** among reference imports | ${exactRefOnly.length} |`);
lines.push(`| Near-duplicate pairs (≥82% token overlap, sampled) | ${audit.near_duplicate_pairs_total} |`);
lines.push(`| Near pairs: reference ↔ reference (different catalogues) | ${nearRefVsRef.length} |`);
lines.push(`| Near pairs: reference ↔ DIT Tanzania | ${nearRefVsDit.length} |`);
lines.push(`| Near pairs: reference ↔ legacy \`2024/2025\` / OD mirror | ${nearRefVsLegacy.length} |`);
lines.push("");
lines.push("### What “exact” means");
lines.push("Titles are lowercased, punctuation stripped, and common tech words (IoT/GSM/Arduino) neutralized for matching.");
lines.push("");
lines.push("### Main finding — legacy DIT mirror");
lines.push(
  "Most exact duplicates (**~126 groups**) are the same OD mini-list stored twice: batch `2024/2025` (migration seed `od-nta6-*`) and `OD NTA Level 6 · 2024/2025` (DIT institution). These are **not** caused by the new Scribd/CT/100-ideas imports.",
);
lines.push("");
lines.push("### New reference imports vs each other");
lines.push(
  "- **Scribd Nigeria EE (87)** vs **100 EE ideas (97)**: **0** exact duplicates.",
);
lines.push(
  "- **Creativity Think (292)** vs Scribd / 100-ideas: **0** exact duplicates.",
);
lines.push(
  `- **Creativity Think internal** exact duplicates (re-import / parser artefacts): **${exactRefOnly.filter((g) => g.items.every((i) => i.bucket === "creativity-think")).length}** groups.`,
);
lines.push(
  "- **IET Lucknow**: **1** exact duplicate group (same title imported twice with different seed keys).",
);
lines.push("");

lines.push("## A. Exact duplicates — new reference imports only");
lines.push("");
if (!exactRefOnly.length) lines.push("_None outside Creativity Think / IET._");
for (const g of exactRefOnly) {
  lines.push(`### “${g.normalized.slice(0, 80)}” (${g.count} rows)`);
  for (const i of g.items) lines.push(lineItem(i.title, i.institution, i.batch));
  lines.push("");
}

lines.push("## B. Near duplicates — reference catalogues vs DIT / legacy");
lines.push("");
lines.push("These are **not** always exact strings but strong overlap (themes you may want one canonical entry for).");
lines.push("");
for (const p of nearRefVsDit.slice(0, 40)) {
  lines.push(`**Similarity ${p.similarity}**`);
  lines.push(`- A: ${p.title_a} · ${p.inst_a ?? p.batch_a}`);
  lines.push(`- B: ${p.title_b} · ${p.inst_b ?? p.batch_b}`);
  lines.push("");
}

lines.push("## C. Near duplicates — between reference catalogues");
lines.push("");
for (const p of nearRefVsRef.slice(0, 30)) {
  lines.push(`**Similarity ${p.similarity}** · ${p.title_a.slice(0, 50)} ↔ ${p.title_b.slice(0, 50)}`);
  lines.push(`  - ${p.inst_a}`);
  lines.push(`  - ${p.inst_b}`);
  lines.push("");
}

lines.push("## D. Exact duplicates — DIT vs legacy `2024/2025` batch (first 30)");
lines.push("");
const ditMirror = audit.exact_duplicate_groups.filter((g) => {
  const b = new Set(g.items.map((i) => i.bucket));
  return b.has("dit-tz") && b.has("other");
});
for (const g of ditMirror.slice(0, 30)) {
  lines.push(`- ${g.normalized.slice(0, 90)} (${g.count}×)`);
}
lines.push("");
lines.push(`… and **${Math.max(0, ditMirror.length - 30)}** more DIT ↔ legacy groups. Full list: \`duplicate-titles-audit.json\`.`);
lines.push("");
lines.push("## Machine-readable export");
lines.push("");
lines.push("- `data/titles-import/duplicate-titles-audit.json` — all exact groups (up to 200) + near pairs");
lines.push("- Re-run: `node scripts/_audit-duplicate-titles.mjs`");

const out = path.join(process.cwd(), "data", "titles-import", "DUPLICATE-TITLES-AUDIT.md");
fs.writeFileSync(out, lines.join("\n"));
console.log("wrote", out);
console.log("exact_ref_only", exactRefOnly.length, "near_ref_dit", nearRefVsDit.length);