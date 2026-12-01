import fs from "fs";

const raw = fs.readFileSync("data/titles-import/scribd-ee-topics-supervisors-raw.txt", "utf8");
const parts = raw.split(/LIST OF PROJECT TOPICS AND SUPERVISORS\s*/i).filter(Boolean);
const LINE_MAT = /^\d+\s+(?:(?:\d{4}\s*\/\s*(?:[23]\s*\/)?\s*\d{2,5})\s*EE?\s+)?(.+)$/i;
const TOPIC_MARK =
  /\b(AN\s+EVENT|THE\s+DESIGN|DESIGN\s+AND|DEVELOPMENT\s+OF|AUTOMATIC|HIGH\s+TENSION|UNDERGROUND|SMART\s+|FIRE\s+ALARM|ALCOHOL|VOICE\s+BASED|VOICE\s+CODED|IoT\s+BASED|IOT\s+BASED|RFID\s+)/i;

function extractTopic(tail) {
  let s = tail
    .replace(/\s+(ENGR\.?|MAL\.?|DR\.?)\s+[A-Z][\w.\s-]{2,}$/i, "")
    .trim();
  const m = TOPIC_MARK.exec(s);
  return m && m.index !== undefined ? s.slice(m.index).trim() : null;
}

function topic(line) {
  const m = line.trim().match(LINE_MAT);
  if (!m) return null;
  return extractTopic(m[1]);
}

const labels = ["I", "II", "III"];
let all = [];
for (let i = 0; i < parts.length; i++) {
  const lines = parts[i].split(/\r?\n/).filter((l) => /^\d+\s/.test(l.trim()));
  const topics = lines.map(topic).filter(Boolean);
  console.log(`List ${labels[i] ?? i + 1}: table rows ${lines.length}, topics parsed ${topics.length}`);
  all.push(...topics);
}
const norm = (s) => s.toLowerCase().replace(/\W+/g, " ").replace(/\s+/g, " ").trim();
const seen = new Set();
let uniq = 0;
for (const t of all) {
  const k = norm(t);
  if (seen.has(k)) continue;
  seen.add(k);
  uniq++;
}
console.log(`Combined rows topics: ${all.length}, unique after merge: ${uniq}`);