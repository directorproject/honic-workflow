# Duplicate project titles audit

Generated: 2026-12-01T22:10:03.826Z

## Summary

| Metric | Count |
|--------|------:|
| Total rows in `title_proposals` | 2141 |
| Exact duplicate groups (normalized title) | 129 |
| Rows sitting in an exact-duplicate group | 258 |
| Exact groups touching **new reference imports** | 3 |
| Exact groups **only** among reference imports | 3 |
| Near-duplicate pairs (≥82% token overlap, sampled) | 54 |
| Near pairs: reference ↔ reference (different catalogues) | 4 |
| Near pairs: reference ↔ DIT Tanzania | 1 |
| Near pairs: reference ↔ legacy `2024/2025` / OD mirror | 30 |

### What “exact” means
Titles are lowercased, punctuation stripped, and common tech words (IoT/GSM/Arduino) neutralized for matching.

### Main finding — legacy DIT mirror
Most exact duplicates (**~126 groups**) are the same OD mini-list stored twice: batch `2024/2025` (migration seed `od-nta6-*`) and `OD NTA Level 6 · 2024/2025` (DIT institution). These are **not** caused by the new Scribd/CT/100-ideas imports.

### New reference imports vs each other
- **Scribd Nigeria EE (87)** vs **100 EE ideas (97)**: **0** exact duplicates.
- **Creativity Think (292)** vs Scribd / 100-ideas: **0** exact duplicates.
- **Creativity Think internal** exact duplicates (re-import / parser artefacts): **2** groups.
- **IET Lucknow**: **1** exact duplicate group (same title imported twice with different seed keys).

## A. Exact duplicates — new reference imports only

### “real time oscilloscope display using a microcontroller and colour screen” (2 rows)
- **Real-time oscilloscope display using a microcontroller and colour screen** — Institute of Engineering and Technology (IET) Lucknow · IET Lucknow ECE · 2018/2019
- **Real-time oscilloscope display using a microcontroller and colour screen** — Institute of Engineering and Technology (IET) Lucknow · IET Lucknow ECE · 2018/2019

### “water flow measurement system using” (2 rows)
- **WATER FLOW MEASUREMENT SYSTEM USING** — Reference catalogue (Creativity Think Gadag EE) · EEE final year projects · Creativity Think 2024/2025
- **WATER FLOW MEASUREMENT SYSTEM USING ARDUINO** — Reference catalogue (Creativity Think Gadag EE) · EEE final year projects · Creativity Think 2024/2025

### “underground cable fault distance locator using based project” (2 rows)
- **UNDERGROUND CABLE FAULT DISTANCE LOCATOR USING cellular SMS cellular SMS BASED PROJECT** — Reference catalogue (Creativity Think Gadag EE) · EEE final year projects · Creativity Think 2024/2025
- **UNDERGROUND CABLE FAULT DISTANCE LOCATOR USING internet-linked internet-linked BASED PROJECT** — Reference catalogue (Creativity Think Gadag EE) · EEE final year projects · Creativity Think 2024/2025

## B. Near duplicates — reference catalogues vs DIT / legacy

These are **not** always exact strings but strong overlap (themes you may want one canonical entry for).

**Similarity 1**
- A: Smart Shopping Trolley That Follows the Customer · Dar es Salaam Institute of Technology (DIT)
- B: SMART SHOPPING TROLLEY THAT FOLLOWS CUSTOMER · Reference catalogue (Creativity Think Gadag EE)

## C. Near duplicates — between reference catalogues

**Similarity 1** · DTMF (phone-tone) BASED LOAD CONTROL SYSTEM ↔ LOAD CONTROL SYSTEM USING DTMF (phone-tone) DTMF (
  - Reference catalogue (100 EE project ideas)
  - Reference catalogue (Creativity Think Gadag EE)

**Similarity 1** · UNDERGROUND CABLE FAULT DISTANCE LOCATOR ↔ UNDERGROUND CABLE FAULT DISTANCE LOCATOR USING cel
  - Reference catalogue (100 EE project ideas)
  - Reference catalogue (Creativity Think Gadag EE)

**Similarity 1** · UNDERGROUND CABLE FAULT DISTANCE LOCATOR ↔ UNDERGROUND CABLE FAULT DISTANCE LOCATOR USING int
  - Reference catalogue (100 EE project ideas)
  - Reference catalogue (Creativity Think Gadag EE)

**Similarity 0.833** · UNDERGROUND CABLE FAULT DISTANCE LOCATOR ↔ UNDERGROUND CABLE FAULT DETECTION AND DISTANCE LOC
  - Reference catalogue (100 EE project ideas)
  - Reference catalogue (Creativity Think Gadag EE)

## D. Exact duplicates — DIT vs legacy `2024/2025` batch (first 30)

- an automatic antisleep alarm for vehicle drivers (2×)
- designing and implementation of backup power supply for lights in supermarkets (2×)
- smart shopping trolley that follows the customer (2×)
- smart gate pass system (2×)
- home gas leak mitigation (2×)
- automatic elevator abnormality detection system with alerting and calling (2×)
- home parking car anti theft backup system (2×)
- based fire gas leakage detection system (2×)
- automated bran drying machine (2×)
- wireless health patient monitoring and alert system for temperature and heart rate (2×)
- based venue reservation and payment verification system (2×)
- automatic air condition detection when the door is open (2×)
- automatic system for removing clothes during raining (2×)
- water levelling and detection system (2×)
- smart egg incubator with based temperature and humidity control (2×)
- automated shower and lighting solution at faraja hospital (2×)
- temperature based fan speed control with bi directional people counter (2×)
- smart acquisition rain gauge system (2×)
- smart freshwater management system (2×)
- automatic patient presence display system for doctor s room (2×)
- automatic antenna system (2×)
- smart perimeter surveillance radar system (2×)
- touch free water faucet hand and temperature detection approach (2×)
- auto solar panel wiper system by using water (2×)
- smart mining helmet for gas detection and gps tracking (2×)
- auto mobile charging service with multi coin acceptor (2×)
- home gas cylinder level detection system (2×)
- fingerprint and nfc based student identity verification for exam authentication (2×)
- active vibration controlled infant transport incubator (2×)
- light switch with double clap features (2×)

… and **30** more DIT ↔ legacy groups. Full list: `duplicate-titles-audit.json`.

## E. Reference imports vs DIT Tanzania (targeted scan)

See **`DUPLICATE-REF-VS-DIT.md`** — full-table pagination, token overlap ≥72% against all DIT + legacy `2024/2025` rows.

## Machine-readable export

- `data/titles-import/duplicate-titles-audit.json` — all exact groups (up to 200) + near pairs
- `data/titles-import/DUPLICATE-REF-VS-DIT.md` — reference-only overlap with DIT/legacy
- Re-run: `node scripts/_audit-duplicate-titles.mjs` and `node scripts/_audit-ref-vs-dit-near.mjs`