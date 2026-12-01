# -*- coding: utf-8 -*-
"""Parse IET Lucknow ECE project PDF extract into structured JSON."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TXT = ROOT / "data/titles-import/iet-lucknow-ece-extract.txt"
OUT = ROOT / "data/titles-import/iet-lucknow-ece-parsed.json"

text = TXT.read_text(encoding="utf-8")

ROW = re.compile(r"^(\d{1,2})\s+(1[56]\d{8})\s+(\d+)\s+(.*)$")
ROLL_ONLY = re.compile(r"^(\d{1,2})\s+(1[56]\d{8})\s+(\d+)\s*$")
GUIDE_TOPIC = re.compile(
    r"^([A-Z][A-Z.\s]{2,40}?)\s+(.+)$"
)
TYPE_LINE = re.compile(r"^(Software|Hardware|software|hardware)(\s+And\s+(Software|Hardware))?$", re.I)
SKIP = re.compile(
    r"^(Sr|No\.?|Roll|Group|number|Name|Project|Guide|Alloted|Topic|Type|\(Hardware|Department|ELECTRONICS|COMMUNICATION|ENGINEERING|LIST OF|BEST PROJECTS)",
    re.I,
)
YEAR_MAP = {"2018-19": "2018/2019", "2017-18": "2017/2018", "2016-17": "2016/2017", "2015-16": "2015/2016"}


def norm(s: str) -> str:
    return re.sub(r"\W+", " ", s.lower()).strip()


def looks_like_name(line: str) -> bool:
    if ROLL_ONLY.match(line):
        return True
    if re.match(r"^\d{1,2}\s+1[56]\d{8}", line):
        return True
    words = line.replace(".", "").split()
    if len(words) <= 4 and all(w[0:1].isupper() for w in words if w):
        if not any(k in line.lower() for k in ("system", "using", "based", "device", "monitoring", "detection", "automation", "printer", "implementation", "analysis", "control", "irrigation", "voting", "solar", "traffic", "fire", "gas", "water", "brain", "oscilloscope", "processor", "cultivation", "garbage", "accident", "drought", "sewer", "virtual", "safety", "industrial", "security", "recognition", "microstrip", "antenna", "cognitive", "spectrum", "vhdl")):
            if len(line) < 45:
                return True
    return False


def parse_year_list_alt(chunk: str, year: str) -> list[dict]:
    """2017–2015 table layout: GROUP NO. then rolls on following lines."""
    if "GROUP" not in chunk[:400]:
        return []
    parts = re.split(r"(?:^|\n)(\d{1,2})\s*\n(?=14\d{8}|15052319)", chunk, flags=re.M)
    topics: list[dict] = []
    for i in range(1, len(parts), 2):
        group = parts[i].strip()
        block = parts[i + 1] if i + 1 < len(parts) else ""
        if not group.isdigit():
            continue
        lines = [ln.strip() for ln in block.splitlines() if ln.strip()]
        topic_lines: list[str] = []
        for ln in lines:
            if re.match(r"^1[45]\d{8}", ln):
                continue
            if re.match(r"^(Er\.|Dr\.|Prof\.)", ln, re.I):
                continue
            if re.search(r"\b(Hardware|Software)\b", ln) and "using" not in ln.lower():
                break
            if ln in ("&", "Research", "Application", "Product", "review", "& Product"):
                break
            if re.match(r"^[A-Z][A-Z\s\.]{2,45}$", ln) and "using" not in ln.lower() and "system" not in ln.lower():
                if len(ln.split()) <= 4:
                    continue
            topic_lines.append(ln)
        raw = re.sub(r"\s+", " ", " ".join(topic_lines)).strip(" .")
        if len(raw) >= 12:
            topics.append({"year": year, "group": group, "raw_topic": raw})
    seen: set[str] = set()
    out: list[dict] = []
    for t in topics:
        key = norm(t["raw_topic"])
        if key in seen:
            continue
        seen.add(key)
        out.append(t)
    return out


def parse_year_list(chunk: str, year: str) -> list[dict]:
    lines = [ln.rstrip() for ln in chunk.splitlines()]
    topics: list[dict] = []
    current_group: str | None = None
    buf: list[str] = []

    def flush():
        nonlocal buf, current_group
        if not current_group:
            buf = []
            return
        raw = " ".join(buf)
        raw = re.sub(r"\s+", " ", raw).strip(" .")
        raw = re.sub(r"\b\d{1,2}\s+1[56]\d{8}\s+\d+\s+", "", raw)
        raw = re.sub(r"\bSoftware\b.*$", "", raw, flags=re.I)
        if len(raw) >= 10 and not raw.isupper():
            topics.append({"year": year, "group": current_group, "raw_topic": raw})
        buf = []

    for line in lines:
        s = line.strip()
        if not s or SKIP.match(s) or "ELECTRONICS AND COMMUNICATION" in s:
            continue
        if re.search(r"LIST OF PROJECTS|BEST PROJECTS|DETAILED DESCRIPTION|Project Title", s, re.I):
            flush()
            current_group = None
            continue
        m_row = ROW.match(s)
        if m_row:
            flush()
            current_group = m_row.group(3)
            rest = m_row.group(4).strip()
            if rest and not looks_like_name(rest):
                buf = [rest]
            else:
                buf = []
            continue
        if TYPE_LINE.match(s) or s.lower() in ("and", "software and", "hardware and"):
            flush()
            current_group = None
            continue
        if looks_like_name(s):
            continue
        if current_group is None:
            continue
        # guide + topic on one line
        gm = GUIDE_TOPIC.match(s)
        if gm and any(
            k in gm.group(2).lower()
            for k in ("system", "using", "based", "device", "monitoring", "detection", "printer", "processor", "automation", "control", "implementation", "analysis", "voting", "oscilloscope", "cultivation", "garbage", "accident", "drought", "sewer", "sense", "virtual", "safety", "industrial", "security", "solar", "traffic", "recognition", "fire", "alarm", "iot", "gsm", "microstrip", "antenna", "cognitive", "spectrum", "vhdl", "scada", "filter", "password", "audio", "density", "patch", "inductance", "electromagnetic", "microwave", "speech", "street", "power")
        ):
            buf.append(gm.group(2).strip())
            continue
        buf.append(s)

    flush()
    # dedupe by normalized topic
    seen: set[str] = set()
    out: list[dict] = []
    for t in topics:
        key = re.sub(r"\W+", " ", t["raw_topic"].lower()).strip()
        if key in seen:
            continue
        seen.add(key)
        out.append(t)
    return out


def parse_details(chunk: str) -> dict[str, dict]:
    out: dict[str, dict] = {}
    blocks = re.split(r"\nPROJECT\s+\d+\s*[:\-\s]", chunk, flags=re.I)
    for block in blocks[1:]:
        first = block.split("\n", 1)[0].strip()
        title = re.sub(r"^Project Title-\s*", "", first, flags=re.I)
        title = re.sub(r"^\s*Project Title\s*-\s*", "", title, flags=re.I)
        if not title:
            tm = re.search(r"Project Title-\s*([^\n]+)", block, re.I)
            title = tm.group(1).strip() if tm else first
        title = re.sub(r"\s+", " ", title).strip()
        problem_m = re.search(
            r"Problem Statement\s*([\s\S]*?)(?=Solution\s|Subtractive|Simplified Block|Working with|Overview of|Group Members|$)",
            block,
            re.I,
        )
        solution_m = re.search(
            r"Solution\s*([\s\S]*?)(?=Simplified Block|Working with|Overview of|Group Members|PROJECT\s|\n\n\n|$)",
            block,
            re.I,
        )
        overview_m = re.search(r"Overview of Project\s*([\s\S]*?)(?=Problem Statement|Design\s|Solution|Subtractive|$)", block, re.I)

        def clean_body(m):
            if not m:
                return ""
            body = re.sub(r"^[•\u25cf\-\u2013]\s*", "", m.group(1), flags=re.M)
            body = re.sub(r"\s+", " ", body).strip()
            return body[:1400]

        key = re.sub(r"\W+", " ", title.lower()).strip()
        if key:
            out[key] = {
                "title": title,
                "problem": clean_body(problem_m),
                "solution": clean_body(solution_m),
                "overview": clean_body(overview_m),
            }
    return out


list_hdrs = [(m.group(1), m.start()) for m in re.finditer(r"LIST OF PROJECTS (20\d{2}-\d{2})", text)]
all_topics: list[dict] = []
details: dict[str, dict] = {}

for i, (raw_year, start) in enumerate(list_hdrs):
    year = YEAR_MAP.get(raw_year)
    if not year:
        continue
    end = list_hdrs[i + 1][1] if i + 1 < len(list_hdrs) else len(text)
    block = text[start:end]
    # list ends before BEST PROJECTS on same year block
    best_i = block.find("BEST PROJECTS")
    list_chunk = block[:best_i] if best_i > 0 else block
    parsed = parse_year_list(list_chunk, year)
    if len(parsed) < 8:
        parsed = parse_year_list_alt(list_chunk, year) or parsed
    else:
        parsed.extend(parse_year_list_alt(list_chunk, year))
    all_topics.extend(parsed)
    det_i = block.find("DETAILED DESCRIPTION")
    if det_i >= 0:
        details.update(parse_details(block[det_i:]))

# Add explicit Project Title- lines if missing from list
title_lines = re.findall(r"Project Title-\s*([^\n]+)", text, re.I)
for raw_year, year in YEAR_MAP.items():
    yshort = year.split("/")[0][2:]
    block_start = text.find(f"LIST OF PROJECTS {raw_year}")
    if block_start < 0:
        continue
    nxt = text.find("LIST OF PROJECTS", block_start + 10)
    block = text[block_start : nxt if nxt > block_start else len(text)]
    existing = {norm(t["raw_topic"]) for t in all_topics if t["year"] == year}
    for line in re.findall(r"Project Title-\s*([^\n]+)", block, re.I):
        raw = re.sub(r"\s+", " ", line).strip()
        if norm(raw) not in existing and len(raw) > 8:
            all_topics.append({"year": year, "group": "0", "raw_topic": raw})
            existing.add(norm(raw))

# dedupe across list + project title extras (prefer longer raw_topic)
merged: dict[tuple[str, str], dict] = {}
for row in all_topics:
    key = (row["year"], norm(row["raw_topic"]))
    prev = merged.get(key)
    if not prev or len(row["raw_topic"]) > len(prev["raw_topic"]):
        merged[key] = row
all_topics = list(merged.values())

# title codes per year
by_year: dict[str, list] = {}
for row in all_topics:
    by_year.setdefault(row["year"], []).append(row)
for year, rows in by_year.items():
    yshort = year.split("/")[0][2:]
    for n, row in enumerate(sorted(rows, key=lambda r: (int(r["group"]) if r["group"].isdigit() else 99, r["raw_topic"])), 1):
        row["title_code"] = f"IET-ECE-{yshort}-{n:02d}"

# match details
for row in all_topics:
    rk = norm(row["raw_topic"])
    best = None
    best_len = 0
    for dk, dv in details.items():
        if dk in rk or rk in dk:
            overlap = min(len(dk), len(rk))
            if overlap > best_len:
                best_len = overlap
                best = dv
    if best:
        row["detail"] = best

print("topics", len(all_topics), "details", len(details), "matched", sum(1 for t in all_topics if "detail" in t))
OUT.write_text(json.dumps({"topics": all_topics, "details": list(details.values())}, indent=2), encoding="utf-8")
print("wrote", OUT)