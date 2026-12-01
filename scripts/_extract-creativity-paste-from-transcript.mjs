import fs from "fs";
import path from "path";

const transcript =
  process.env.TRANSCRIPT ||
  "C:\\Users\\user\\.cursor\\projects\\c-Users-user-Downloads-honic-project-handoff-2026-11-02\\agent-transcripts\\dbfd6c32-3b13-4018-8661-56d8ec2fface\\dbfd6c32-3b13-4018-8661-56d8ec2fface.jsonl";

const lines = fs.readFileSync(transcript, "utf8").split(/\r?\n/);
const row = lines.find((l) => l.includes("CT 001 INTEGRATED") && l.includes("CT 295"));
if (!row) {
  console.error("Paste line not found in transcript");
  process.exit(1);
}
const obj = JSON.parse(row);
const text = obj.message?.content?.[0]?.text ?? "";
const start = text.indexOf("EEE FINAL YEAR PROJECTS CREATIVITY");
let blob = text.slice(start);
const footer = blob.search(/\bWE MAKE ALL TYPES\b/i);
if (footer > 0) blob = blob.slice(0, footer);
blob = blob.replace(/docManager\.addPage\(\{[\s\S]*?\}\);?/g, " ");
blob = blob.replace(/if \(window\.docManagerIEAdded[\s\S]*$/i, "");
blob = blob.replace(/Share this document[\s\S]*$/i, "");
const out = path.join(process.cwd(), "data", "titles-import", "creativity-think-gadag-paste.txt");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, blob);
console.log("wrote", out, "chars", blob.length);