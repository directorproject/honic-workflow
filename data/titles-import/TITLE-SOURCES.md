# Title catalogue sources (save for later imports)

Curated links and files used or identified for pulling **final-year / reference project titles** into `title_proposals` (via `scripts/import-*.mjs`). When adding a new source, copy a row block below.

**DSpace UDSM API pattern (paginated):**

```text
https://libraryrepository.udsm.ac.tz/server/api/discover/search/objects?scope=<UUID>&page=0&size=20&sort=dc.date.issued,DESC
```

Root API: [https://libraryrepository.udsm.ac.tz/server/api](https://libraryrepository.udsm.ac.tz/server/api) (DSpace 10)

---

## Tanzania — primary (BEng / OD cohort fit)

| Status | Source | Link / path | Import script | Notes |
|--------|--------|-------------|---------------|--------|
| Imported | DIT BENG22ETE Min Two (Excel) | `BENG22ETE-MIN2.xlsx` (handoff root + `docs/`) | `scripts/import-beng22ete-min2.mjs` | 43 ETE titles, DIT 2025/2026 |
| Imported | DIT BENG22COE sheet (Google) | [Spreadsheet](https://docs.google.com/spreadsheets/d/1gd49oiJ8ED9NCbOmE63Ti1fDGETLMSo9OHtbiju-jWY/htmlview) · CSV export: `https://docs.google.com/spreadsheets/d/1gd49oiJ8ED9NCbOmE63Ti1fDGETLMSo9OHtbiju-jWY/export?format=csv` | `scripts/import-dit-coe-sheet.mjs` | COE Project Realization titles |
| Imported | DIT OD title lists (PDF) | Paths in `scripts/import-dit-title-lists.mjs` (`FILES[]`) | `scripts/import-dit-title-lists.mjs` | OD NTA L6 lists |
| Imported | DIT lab tech assessment forms | Paths in `scripts/import-dit-labtech-forms.mjs` | `scripts/import-dit-labtech-forms.mjs` | Laboratory science forms |
| Imported | BENG 19 ETE report PDFs | Folder arg to script (default `../../_beng19_extract/...`) | `scripts/import-beng19-ete-reports.mjs` | PDF → storage + briefs |
| Imported | Gift DMI WhatsApp (BMTE) | `data/titles-import/gift-dmi-chat.md` · zip: handoff `Gift DMI.zip` | `scripts/import-gift-dmi-chat-titles.mjs` | 8 DMI BMTE 2022/23 titles |
| **Imported** | Scribd — EE topics & supervisors list (Nigeria-style paste; **not** same PDF as 793903583 DIT doc) | raw: `scribd-ee-topics-supervisors-raw.txt` | `scripts/import-scribd-ee-topics.mjs` | **87** titles (`SCRIBD-EE-###`) |
| **Imported** | DIT Beng title defence **2024/2025** | `dit-beng-title-defence-2024-25.txt` · parse: `dit-beng-defence-2024-25-scribd-parsed.json` | `scripts/import-dit-beng-defence-json.mjs` | **~78** titles (`DIT-DEF25-###`); reg in notes only |
| **Imported** | Final year EEE topics **2023/24** (reference) | `final-year-eee-topics-2023-24.txt` | `scripts/import-final-year-eee-2024.mjs` | **75** titles (`EEE-FY24-###`); student IDs stripped |
| **Imported** | 100 EE project ideas (numbered Scribd list) | raw: `ee-100-project-ideas-raw.txt` | `scripts/import-ee-100-project-ideas.mjs` | **97** unique (`EE-IDEA-###`); 3 repeats dropped from items 78–80 / near-duplicates |
| **Imported** | Creativity Think Gadag — EEE CT catalogue 2024/25 | paste: `creativity-think-gadag-paste.txt` | `scripts/import-creativity-think-eee.mjs` | **292** unique (`CT-REF-###`); vendor CT 001–295, prices/categories stripped |
| **Reference** | Scribd — EE title defense schedule (TZ, has reg. nos.) | [Title Defense](https://www.scribd.com/document/998237171/Title-Defense) | Not imported | Use only if you have rights; strip names/numbers before catalogue |

**Scribd note:** Automated copy from Scribd preview is blocked (login/subscription, ads). Save the PDF locally, then import like IET Lucknow / BENG19 PDFs.

---

## UDSM Library IR (reference — not OD / undergrad lists)

| Status | Source | UI link | Scope UUID | Good for BEng/OD? |
|--------|--------|---------|------------|-------------------|
| Saved | **Research Output** (page user shared) | [Community search](https://libraryrepository.udsm.ac.tz/communities/ad564cd6-36b8-4a43-aa6c-478f3e1c5e0b/search) · [page 2](https://libraryrepository.udsm.ac.tz/communities/ad564cd6-36b8-4a43-aa6c-478f3e1c5e0b/search?spc.page=2) | `ad564cd6-36b8-4a43-aa6c-478f3e1c5e0b` | **No** — mostly journal articles (~566 items) |
| Saved | UDSM Thesis and Dissertations | [Community](https://libraryrepository.udsm.ac.tz/communities/777d1786-cb95-40a4-a2aa-44bd617f31d1) | `777d1786-cb95-40a4-a2aa-44bd617f31d1` | **MSc/PhD** only; not OD |
| Saved | CoET — Research Output | [Community](https://libraryrepository.udsm.ac.tz/communities/22adc7fe-97cf-4eee-894f-9b2aa378c105) | `22adc7fe-97cf-4eee-894f-9b2aa378c105` | Small; papers/reports |
| Saved | CoICT — Research Output | [Community](https://libraryrepository.udsm.ac.tz/communities/ce5a4d7e-7838-49d6-957b-142e94986b45) | `ce5a4d7e-7838-49d6-957b-142e94986b45` | ICT research mix |
| Saved | CoET — Thesis (nested) | Under Thesis community | `7e30cc12-4ed9-4bf2-87c4-c1f3c194239e` | Masters / PhD collections |
| Saved | CoET — Thesis (alt) | Under Thesis community | `41848cf9-2261-4766-a952-596dab37d2f0` | Masters / PhD collections |
| Saved | Dept. of Electrical Engineering (CoET) | Collection under CoET Research | `47381ac7-4eb3-4016-a604-aafd25023a9b` | ~8 items; not FYP lists |
| Pending | UDSM API harvester | Use API pattern above | — | Future: `import-udsm-ir-titles.mjs` (not written yet) |

**Portal institution string:** `University of Dar es Salaam (UDSM)` (see `src/lib/portal/config.ts`). Label imports as **reference / postgraduate or article**, not DIT BEng/OD unless policy changes.

---

## International / Kaggle — “New project title”

| Status | Source | Link | Import script |
|--------|--------|------|---------------|
| Imported | Kaggle Past FYP Data | [Dataset](https://www.kaggle.com/datasets/nabeelqureshitiii/past-fyp-data) (see script for canonical URL) · local `data/kaggle/FYP Data.csv` | `scripts/import-kaggle-fyp.mjs` |
| Partial | MGIT CSE mini | [mgit.ac.in](https://mgit.ac.in/) · `data/titles-import/mgit-cse-mini.pdf` | `scripts/import-public-titles.mjs` |
| Partial | NITT ECE / MCA | [nitt.edu](https://www.nitt.edu/) · `data/titles-import/nitt-*.pdf` | `scripts/import-public-titles.mjs` |
| Partial | Amrita CYS GitHub list | [2022-26 org](https://github.com/amrita-tifac-cys-btech/2022-26) | `scripts/import-public-titles.mjs` |
| Partial | ACM @ UAB ideas | [acmatuab.org/ideas](https://acmatuab.org/ideas/) · `data/titles-import/acm-uab-ideas.html` | `scripts/import-public-titles.mjs` |
| Partial | AISSMS COE student projects | [aissmscoe.com](https://aissmscoe.com/electronics-engineering/academics/students-projects/) · `aissmscoe.html` | `scripts/import-public-titles.mjs` |
| Partial | BIET CSE-A PDF | [biet.ac.in PDF](https://biet.ac.in/pdfs/projecttitles/IV%20CSE-A%20PROJECT%20TITLES.pdf) | `scripts/import-public-titles.mjs` |
| Imported | IET Lucknow ECE catalogue | `data/titles-import/Projects-of-Electronics-and-communication-deptt.pdf` (from handoff PDF) | `scripts/_parse-iet-ece-pdf.py` + `scripts/import-iet-lucknow-ece-titles.mjs` |

---

## Repo / deploy

| Item | Link |
|------|------|
| Git remote | [https://github.com/directorproject/honic-workflow.git](https://github.com/directorproject/honic-workflow.git) |
| Share / prod origin (scripts) | `https://share.honiccompany.com` (env: `NEXT_PUBLIC_SHARE_PUBLIC_ORIGIN`) |

---

## How to use later

1. Add or update a row in this file (status: **Saved** → **Imported** when done).
2. Prefer existing `scripts/import-*.mjs`; copy pattern from Gift DMI or IET Lucknow for new locals.
3. For UDSM: query by `scope` UUID; filter `dc.type` and engineering keywords before upsert.
4. After bulk import, bump guest catalogue cache in `src/lib/portal/portal-catalogue-cache.ts` (e.g. `portal-literature-guest-vNN`).
5. To align **all** catalogue wording with DIT-style titles (no component brands in title, full briefs): `node scripts/backfill-dit-style-catalogue.mjs` (see `scripts/lib/dit-title-style.mjs`).

*Last updated: 2026-12-02 (DIT-style title backfill + cache v17).*