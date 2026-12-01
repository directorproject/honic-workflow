import fs from "fs";

const audit = JSON.parse(
  fs.readFileSync("data/titles-import/duplicate-titles-audit.json", "utf8"),
);

const bucket = (item) => item.bucket ?? "other";

const byPair = new Map();
for (const g of audit.exact_duplicate_groups) {
  const buckets = [...new Set(g.items.map(bucket))].sort();
  const key = buckets.join(" + ");
  if (!byPair.has(key)) byPair.set(key, []);
  byPair.get(key).push(g);
}

const refBuckets = new Set([
  "scribd-nigeria-ee",
  "ee-100-ideas",
  "creativity-think",
  "iet-lucknow",
]);

let newVsNew = 0;
let newVsOld = 0;
let oldVsOld = 0;
const newVsOldExamples = [];

for (const g of audit.exact_duplicate_groups) {
  const b = new Set(g.items.map(bucket));
  const hasNew = [...b].some((x) => refBuckets.has(x));
  const hasOld = [...b].some((x) => !refBuckets.has(x) && x !== "reference-other");
  const onlyRef = [...b].every((x) => refBuckets.has(x) || x === "reference-other");

  if (onlyRef && b.size > 1) newVsNew++;
  else if (hasNew && hasOld) {
    newVsOld++;
    if (newVsOldExamples.length < 25)
      newVsOldExamples.push({
        norm: g.normalized,
        items: g.items.map((i) => ({ bucket: i.bucket, title: i.title, batch: i.batch })),
      });
  } else if (!hasNew) oldVsOld++;
}

console.log("=== Exact duplicate summary ===");
console.log("groups_total", audit.exact_duplicate_group_count);
console.log("rows_in_dup_groups", audit.rows_in_exact_duplicate_groups);
console.log("new_import_vs_new_import_groups", newVsNew);
console.log("new_import_vs_legacy_dit_other_groups", newVsOld);
console.log("legacy_only_groups", oldVsOld);
console.log("cross_source_in_report", audit.cross_source_exact_group_count);

console.log("\n=== By bucket combination (top) ===");
const sortedPairs = [...byPair.entries()].sort((a, b) => b[1].length - a[1].length);
for (const [k, groups] of sortedPairs.slice(0, 20)) {
  console.log(groups.length, k);
}

console.log("\n=== New reference vs DIT/legacy (sample) ===");
for (const ex of newVsOldExamples) {
  console.log("-", ex.norm.slice(0, 65));
  for (const i of ex.items) console.log("   ", i.bucket, "|", i.title.slice(0, 60));
}

// Within-batch dupes for creativity (orphan titles from re-import)
const ctDupes = audit.exact_duplicate_groups.filter((g) =>
  g.items.every((i) => i.bucket === "creativity-think"),
);
console.log("\ncreativity-think internal exact dupes", ctDupes.length);

const scribdVsEe = audit.exact_duplicate_groups.filter((g) => {
  const b = new Set(g.items.map(bucket));
  return b.has("scribd-nigeria-ee") && b.has("ee-100-ideas");
});
console.log("scribd-ee vs ee-100-ideas exact", scribdVsEe.length);

const ctVsEe = audit.exact_duplicate_groups.filter((g) => {
  const b = new Set(g.items.map(bucket));
  return b.has("creativity-think") && (b.has("ee-100-ideas") || b.has("scribd-nigeria-ee"));
});
console.log("creativity vs scribd/ee-ideas exact", ctVsEe.length);

if (ctVsEe.length) {
  console.log("\nSample creativity vs other reference:");
  for (const g of ctVsEe.slice(0, 10)) {
    console.log(g.normalized.slice(0, 70));
    for (const i of g.items) console.log(" ", i.bucket, i.title.slice(0, 55));
  }
}