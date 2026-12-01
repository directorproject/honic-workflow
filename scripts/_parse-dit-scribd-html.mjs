/**
 * Parse DIT Beng title-defence table from saved Scribd HTML (text_layer spans).
 * Usage: node scripts/_parse-dit-scribd-html.mjs "C:/path/to/file.html"
 */
import fs from "fs";

const htmlPath = process.argv[2];
if (!htmlPath || !fs.existsSync(htmlPath)) {
  console.error("Usage: node scripts/_parse-dit-scribd-html.mjs <scribd-save.html>");
  process.exit(1);
}

const html = fs.readFileSync(htmlPath, "utf8");

function spanText(raw) {
  return raw
    .replace(/<span class="w[^"]*"[^>]*><\/span>/gi, "")
    .replace(/<span class="l[^"]*"[^>]*>/gi, "")
    .replace(/<\/span>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractSpans(block) {
  const spanRe =
    /<span class="a" style="left:(\d+)px;top:(\d+)px[^"]*">([\s\S]*?)<\/span>/gi;
  const spans = [];
  let m;
  while ((m = spanRe.exec(block))) {
    const left = Number(m[1]);
    const top = Number(m[2]);
    const text = spanText(m[3]);
    if (!text) continue;
    spans.push({ left, top, text });
  }
  return spans;
}

function titleFromParts(parts) {
  const sorted = [...parts].sort((a, b) => a.top - b.top || a.left - b.left);
  const lines = [];
  for (const p of sorted) {
    const line = lines.find((l) => Math.abs(l.top - p.top) <= 50);
    if (line) {
      line.parts.push(p);
      line.top = Math.min(line.top, p.top);
    } else {
      lines.push({ top: p.top, parts: [p] });
    }
  }
  lines.sort((a, b) => a.top - b.top);
  return lines
    .map((l) =>
      l.parts
        .sort((a, b) => a.left - b.left)
        .map((x) => x.text)
        .join(" ")
        .trim(),
    )
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

const REG_LEFT = (l) => l >= 930 && l <= 1010;
const TITLE_LEFT = (l) => l >= 1740 && l <= 1800;
const SUP_LEFT = (l) => l >= 1380 && l <= 1460;

const pageRe = /<div class="newpage" id="page\d+"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/gi;
const pages = html.match(pageRe) ?? [html];

const titles = [];
for (const page of pages) {
  const spans = extractSpans(page);
  const regSpans = spans
    .filter((s) => REG_LEFT(s.left) && /^\d{10,14}$/.test(s.text.replace(/\s/g, "")))
    .sort((a, b) => a.top - b.top);

  for (let i = 0; i < regSpans.length; i++) {
    const reg = regSpans[i];
    const regNo = reg.text.replace(/\s/g, "");
    const rowTop = reg.top;
    const prevTop = i > 0 ? regSpans[i - 1].top : rowTop - 520;
    const bandMin = prevTop + 35;
    const bandMax = rowTop + 8;

    const titleParts = spans.filter((s) => TITLE_LEFT(s.left) && s.top >= bandMin && s.top <= bandMax);
    const title = titleFromParts(titleParts);

    const supervisorParts = spans
      .filter((s) => SUP_LEFT(s.left) && s.top >= rowTop - 100 && s.top <= rowTop + 5)
      .sort((a, b) => a.top - b.top);
    const supervisor = titleFromParts(supervisorParts);

    if (title.length < 12) continue;
    if (/beng title defending|department of electronics|dar es salaam institute/i.test(title)) continue;
    titles.push({ regNo, title, supervisor });
  }
}

const norm = (s) => s.toLowerCase().replace(/&/g, " and ").replace(/\W+/g, " ").replace(/\s+/g, " ").trim();
const seen = new Set();
const unique = [];
for (const t of titles) {
  const k = `${norm(t.title)}|${t.regNo}`;
  if (seen.has(k)) continue;
  seen.add(k);
  unique.push(t);
}

console.log("pages", pages.length);
console.log("reg_rows", titles.length);
console.log("unique_titles", unique.length);
console.log("--- sample ---");
for (const t of unique.slice(0, 12)) {
  console.log(t.regNo, "—", t.title);
}

const outPath = process.argv[3] || "data/titles-import/dit-beng-defence-2024-25-scribd-parsed.json";
fs.mkdirSync("data/titles-import", { recursive: true });
fs.writeFileSync(outPath, JSON.stringify({ source: htmlPath, count: unique.length, titles: unique }, null, 2));
console.log("wrote", outPath);