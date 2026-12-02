/**
 * DIT-style catalogue titles: problem/solution wording, no component brands in the visible title.
 * Shared by import scripts and backfill-dit-style-catalogue.mjs.
 */

export function clean(s, max = 280) {
  return String(s ?? "")
    .replace(/\s+/g, " ")
    .replace(/[|\[\]]/g, " ")
    .trim()
    .slice(0, max);
}

const VENDOR_CATEGORY_CUT = [
  /,\s*CORE\s+ELECTRICAL/i,
  /,\s*ELECTRICAL\s+PROJECT/i,
  /,\s*EMBEDDED/i,
  /,\s*SENSOR\s+BASED/i,
  /,\s*AUTOMATION\b/i,
  /,\s*COMMUNICATION\b/i,
  /,\s*ANDROID\b/i,
  /\s+MICROCONTROLLER\s+LESS\s+PROJECT/i,
  /\s+SENSOR\s+BASED\s+PROJECT/i,
  /\s+EMBEDDED\s+PROJECT/i,
];

export function stripVendorCategories(raw) {
  let t = clean(raw, 400);
  let cutAt = t.length;
  for (const re of VENDOR_CATEGORY_CUT) {
    const m = re.exec(t);
    if (m && m.index > 14 && m.index < cutAt) cutAt = m.index;
  }
  return t.slice(0, cutAt).replace(/[,\s]+$/g, "").trim();
}

/** Hardware, toolchain, and vendor tokens to keep out of catalogue titles. */
const COMPONENT_PATTERNS = [
  [/\bardu\s*ino\b/gi, ""],
  [/\brasp\s*berry\s*pi\b/gi, ""],
  [/\besp\s*32\b/gi, ""],
  [/\besp\s*8266\b/gi, ""],
  [/\bnode\s*mcu\b/gi, ""],
  [/\bblynk\b/gi, ""],
  [/\b8051\b/gi, ""],
  [/\bstm\s*32\b/gi, ""],
  [/\batmega\b/gi, ""],
  [/\bpic\s*(?:16|18)?\s*\d*\s*(?:microcontroller)?\b/gi, ""],
  [/\bpic\s+microcontroller\b/gi, ""],
  [/\bgsm\b/gi, ""],
  [/\bcellular\s+sms\b/gi, ""],
  [/\bcellular\s+text\s+message\b/gi, ""],
  [/\bgps\b/gi, ""],
  [/\bgprs\b/gi, ""],
  [/\blcd\s+display\b/gi, "display"],
  [/\blte\b/gi, ""],
  [/\blo\s*ra\b/gi, ""],
  [/\bzig\s*bee\b/gi, ""],
  [/\bx\s*bee\b/gi, ""],
  [/\bbluetooth\b/gi, ""],
  [/\bwi[- ]?fi\b/gi, ""],
  [/\bmqtt\b/gi, ""],
  [/\brfid\b/gi, ""],
  [/\bnfc\b/gi, ""],
  [/\bplc\b/gi, ""],
  [/\bscada\b/gi, ""],
  [/\blab\s*view\b/gi, ""],
  [/\bmatlab\b/gi, ""],
  [/\bvhdl\b/gi, ""],
  [/\bverilog\b/gi, ""],
  [/\bfgpa\b/gi, ""],
  [/\bigbt\b/gi, ""],
  [/\bmosfet\b/gi, ""],
  [/\bmqtt\b/gi, ""],
  [/\bdtmf\b/gi, ""],
  [/\bxbee\b/gi, ""],
  [/\bweb\s*server\b/gi, "online service"],
  [/\bi\s*o\s*t[\s-]*(?:based|enabled)?\b/gi, " networked "],
  [/\binternet[- ]linked\b/gi, " networked "],
  [/\binternet\s+of\s+things\b/gi, " networked "],
  [/\bmicro\s*controller\b/gi, ""],
  [/\bembedded\s+system\b/gi, "embedded solution"],
  [/\bandroid\s+(?:app|application)\b/gi, "mobile application"],
  [/\busing\s+(?:a\s+)?(?:sensor|module|chip|board)\b/gi, ""],
  [/\bwith\s+(?:a\s+)?(?:sensor|module|chip|board)\b/gi, ""],
];

const TYPO_FIX = [
  [/\bcosntruction\b/gi, "construction"],
  [/\bfueless\b/gi, "fuel-less"],
  [/\bsytem\b/gi, "system"],
  [/\bintellig\s+language\b/gi, "intelligent language"],
  [/\bdesi\s+ci\s+on\b/gi, "decision"],
  [/\bsendi\s+d\b/gi, "sending"],
  [/\bmoni\s+usi\b/gi, "monitoring using"],
  [/\bsystemusing\b/gi, "system using"],
  [/\btran\s*smetter\b/gi, "transmitter"],
];

export function deComponentizeFragment(t) {
  let s = t;
  for (const [re, rep] of COMPONENT_PATTERNS) {
    s = s.replace(re, rep);
  }
  s = s
    .replace(/\b(?:based|powered|controlled)\s+on\b/gi, "for")
    .replace(/\b(?:using|via|through)\s+(?:the\s+)?(?=,|\.|$)/gi, "")
    .replace(/\b(?:using|via|through)\s+(?:the\s+)?(?=\s+and\b)/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+,/g, ",")
    .replace(/,\s*,/g, ",")
    .replace(/\s+for\s+for\b/gi, " for ")
    .replace(/\s+of\s+of\b/gi, " of ")
    .replace(/\s+and\s+and\b/gi, " and ")
    .trim();
  return s;
}

const OPENER_STRIP =
  /^(?:the\s+)?(?:design\s+and\s+(?:development|implementation|construction)\s+of|design\s+of|development\s+of|implementation\s+of|construction\s+of|building\s+(?:an?|the)\s+)\s*/i;

export function stripLeadingFraming(title) {
  let core = clean(title, 320);
  if (!core) return "";
  for (let i = 0; i < 4; i++) {
    const next = core.replace(OPENER_STRIP, "").replace(/^(an?|the)\s+/i, "").trim();
    if (next === core) break;
    core = next;
  }
  return core;
}

export function ensureDitFraming(title) {
  let core = stripLeadingFraming(title);
  if (!core) return "";

  core = core
    .replace(/^(networked|digital)\s+/i, "")
    .replace(/^(an?|the)\s+/i, "")
    .trim();
  if (!core) return clean(title, 260);

  core = core.charAt(0).toLowerCase() + core.slice(1);
  return `Design and development of ${core}`;
}

export function sentenceCaseTitle(t) {
  let s = clean(t, 280);
  if (!s) return "";
  const letters = s.replace(/[^a-zA-Z]/g, "");
  if (letters.length > 8 && letters === letters.toUpperCase()) {
    s = s.toLowerCase();
  }
  const framed = /^design and development of\s+/i.test(s);
  if (framed) {
    const head = "Design and development of ";
    const tail = s.slice(head.length).toLowerCase().trim();
    return head + tail;
  }
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function normalizeCasing(t) {
  const s = clean(t, 320);
  if (!s) return "";
  const letters = s.replace(/[^a-zA-Z]/g, "");
  if (letters.length > 10 && letters === letters.toUpperCase()) {
    return s.toLowerCase();
  }
  return s;
}

export function toDitStyleTitle(raw, opts = {}) {
  const source = stripVendorCategories(opts.original ?? raw);
  let t = stripVendorCategories(raw);
  if ((!t || t.length < 12) && source.length >= 12) t = source;

  t = normalizeCasing(t).toLowerCase();
  for (const [re, rep] of TYPO_FIX) t = t.replace(re, rep);
  t = deComponentizeFragment(t);
  t = stripLeadingFraming(t);
  t = t
    .replace(/^\s*based\s+/i, "")
    .replace(/\bbased\s+(?=\w)/i, "")
    .replace(/\s+using\s+networked(\s+and)?\s*$/i, "")
    .replace(/\s+networked(\s+and)?\s*$/i, "")
    .replace(/\s+over\s+a\s*$/i, "")
    .replace(/\s+-\s*$/g, "")
    .replace(/\b-\s*(enhanced|powered)\b/gi, " ")
    .replace(/\bdigital\s+public\s+address\b/i, "public address")
    .replace(/\bwireless\s+battery\b/i, "battery")
    .replace(/\bautomatic\s+changeover\b/i, "changeover")
    .replace(/\(phone-tone\)\s*/gi, "")
    .replace(/\b(projec)\b/gi, "project")
    .replace(/\s+-\s*([a-z])/gi, " $1")
    .replace(/\bcolour\s+based\s+/gi, "colour ")
    .replace(/\bvisual\s+based\s+/gi, "vision ")
    .replace(/\btemperature\s+based\s+/gi, "temperature ")
    .replace(/\bembedded\s+based\s+/gi, "embedded ")
    .replace(/\bmachine\s+learning-?\s*based\s+/gi, "machine learning ")
    .replace(/\bsensor\s+based\s+/gi, "sensor ")
    .replace(/-based\s+/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  t = t
    .replace(/\bautomati\s*on\s+project\b/gi, "")
    .replace(/\bembedded\s+project\b/gi, "")
    .replace(/\bhealthcare\s+projects?\b/gi, "")
    .replace(/\bsensor\s+based\s+project\b/gi, "")
    .replace(/\bcore\s+electronics\b/gi, "")
    .replace(/\bbased\s+project\b/gi, "")
    .replace(/\s+-\s+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();

  t = ensureDitFraming(t);
  t = sentenceCaseTitle(t);

  t = t
    .replace(/\bnetworked\s+networked\b/gi, "networked")
    .replace(/\b_networked\b/gi, "networked")
    .replace(/([a-z])(networked)/gi, "$1 networked")
    .replace(/(networked)([a-z])/gi, "$1 $2")
    .replace(/\s+-\s+/g, " ")
    .replace(/\s+,/g, ",")
    .replace(/,{2,}/g, ",")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+\./g, ".")
    .replace(/[,\s;]+$/g, "")
    .trim();

  return clean(t, 280);
}

export function titleNeedsStylePass(title, original) {
  const raw = `${title ?? ""} ${original ?? ""}`;
  if (
    /\b(arduino|esp32|esp8266|gsm\b|gprs|rfid|mqtt|zigbee|xbee|8051|stm32|raspberry|node\s*mcu|pic\s*micro|labview|matlab|scada|plc\b)/i.test(
      raw,
    )
  ) {
    return true;
  }
  if (/^[^:]{0,24}$/.test(clean(title, 280)) && (original?.length ?? 0) > 20) return true;
  if (/\bCT\s+\d{3}\b/i.test(raw)) return true;
  if (VENDOR_CATEGORY_CUT.some((re) => re.test(raw))) return true;
  if (!/^(design|development|implementation|construction)\s+/i.test(title ?? "") && (title?.length ?? 0) > 18) {
    return true;
  }
  return false;
}

function hasSection(notes, heading) {
  const re = new RegExp(`##\\s*${heading}\\s*\\n([\\s\\S]*?)(?=\\n##\\s|$)`, "i");
  const body = String(notes ?? "").match(re)?.[1]?.trim() ?? "";
  return body.length >= 20;
}

export function briefHasCoreSections(notes) {
  const raw = String(notes ?? "");
  return (
    hasSection(raw, "Problem statement") &&
    hasSection(raw, "Main objective") &&
    hasSection(raw, "Specific objectives")
  );
}

export function isPdfEnrichedBrief(notes) {
  return /##\s*Enriched from PDF\b/i.test(String(notes ?? ""));
}

export function needsBriefBackfill(notes) {
  if (isPdfEnrichedBrief(notes)) return false;
  return !briefHasCoreSections(notes);
}

function literatureSection(existingNotes) {
  const raw = String(existingNotes ?? "");
  const match = raw.match(/##\s*Literature and source\s*\n([\s\S]*?)(?=\n##\s|$)/i);
  const body = match?.[1]?.trim();
  return body ? `## Literature and source\n${body}` : null;
}

function topicFromTitle(title) {
  return clean(title)
    .replace(
      /^(design\s+and\s+(development|implementation)\s+of|design\s+of|development\s+of|implementation\s+of)\s+/i,
      "",
    )
    .replace(/^(an|a|the)\s+/i, "")
    .trim();
}

/** DIT Min Two / title-list style brief (not marked temporary). */
export function buildDitStyleBrief(title, opts = {}) {
  const fullTitle = clean(title) || "this project";
  const topic = topicFromTitle(fullTitle) || fullTitle;
  const summary = opts.summary?.trim() || null;

  const problemParts = [
    summary && summary.length > 48 && !/reference (ee|catalogue)|starting title|vendor code/i.test(summary)
      ? summary
      : null,
    `In practice, work related to ${topic} is still done with limited monitoring, manual steps, or tools that do not fit local campus and community conditions.`,
    `Users and operators need a clearer process, timely feedback, and a prototype that can be tested in a Tanzanian institute or community setting.`,
    `This project — ${fullTitle} — addresses that gap with a measurable student prototype and documented results.`,
  ].filter(Boolean);

  const problem = problemParts.join(" ");

  const main = `To design, implement, and evaluate ${fullTitle} that meets stated requirements and can be demonstrated as a working prototype.`;

  const specific = [
    `1. Review related systems and prior student projects on ${topic}, and summarise requirements for a local use case.`,
    "2. Define functional requirements, interfaces, power, and safety limits without locking the solution to a single commercial part number.",
    "3. Build and integrate a prototype that demonstrates the main functions.",
    "4. Test against requirements, record results, and note environmental and operational limits.",
    "5. Document findings, recommendations, and follow-on improvements.",
  ].join("\n");

  const parts = [
    "## Problem statement",
    problem,
    "",
    "## Main objective",
    main,
    "",
    "## Specific objectives",
    specific,
    "",
    "## Recommendations",
    "Pilot with realistic users, keep a test log, and cite your own literature — adapt this brief to your campus before title registration.",
  ];

  const lit = literatureSection(opts.existingNotes);
  if (lit) parts.push("", lit);
  else if (opts.institution || opts.batch) {
    parts.push(
      "",
      "## Literature and source",
      [opts.institution, opts.batch].filter(Boolean).join(" · "),
      "Catalogue brief aligned to DIT-style objectives (auto-generated).",
    );
  }

  return parts.join("\n");
}

/** Merge missing sections into an existing partial brief. */
export function mergeDitBrief(existingNotes, title, opts = {}) {
  const raw = String(existingNotes ?? "").trim();
  if (!raw) return buildDitStyleBrief(title, { ...opts, existingNotes: raw });

  let out = raw;
  if (!hasSection(out, "Problem statement")) {
    const built = buildDitStyleBrief(title, opts);
    const ps = built.match(/##\s*Problem statement\s*\n([\s\S]*?)(?=\n##\s|$)/i)?.[1]?.trim();
    if (ps) out = `## Problem statement\n${ps}\n\n${out}`;
  }
  if (!hasSection(out, "Main objective")) {
    const main = `To design, implement, and evaluate ${clean(title)} as a working student prototype.`;
    out = `${out.trim()}\n\n## Main objective\n${main}`;
  }
  if (!hasSection(out, "Specific objectives")) {
    const specific = buildDitStyleBrief(title, opts).match(
      /##\s*Specific objectives\s*\n([\s\S]*?)(?=\n##\s|$)/i,
    )?.[1];
    if (specific) out = `${out.trim()}\n\n## Specific objectives\n${specific.trim()}`;
  }
  if (!hasSection(out, "Recommendations")) {
    out = `${out.trim()}\n\n## Recommendations\nKeep a test log and rewrite this brief from your source PDF when available.`;
  }
  return out;
}

export function ditStyleSummary(title, institution) {
  const t = clean(title);
  const inst = institution?.includes("Dar es Salaam Institute") ? "DIT" : institution || "your institution";
  return clean(
    `${inst} final-year project title: ${t}. Write a local problem statement, objectives, and prototype plan for your course.`,
    500,
  );
}