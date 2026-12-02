/** User-facing name for the /portal/titles catalogue (formerly “Literature review”). */
export const FINAL_YEAR_TITLES_LABEL = "Final year titles";

/**
 * Honic Nexis / Nexis Desk membership (mobile money via Snippe).
 * Title hides: Yearly = unlimited free; Semester & Monthly = 2 free; Free plan & 2-week trial = none free.
 * Anyone can buy more: HIDE_PACK_COUNT hides for HIDE_PACK_TSH, or EXTRA_TITLE_HIDE_FEE_TSH per title.
 * Yearly and Semester include free consultancy.
 */
export const SUBSCRIPTION_YEAR_TSH = 24_000;
/** Six-month / one-semester plan. */
export const SUBSCRIPTION_SEMESTER_TSH = 12_000;
/** Pay-as-you-go Nexis Desk — billed per calendar month at checkout. */
export const SUBSCRIPTION_MONTH_TSH = 3_000;
/**
 * Starter pass: the paid way in. Full write-ups and Desk tools for a few days at a small price,
 * once per account. Stored as desk_plan "trial" so it keeps the trial limits
 * (hides still paid, source documents locked). Replaces the old free 14-day trial.
 */
export const STARTER_PASS_TSH = 990;
export const STARTER_PASS_DAYS = 3;

/** Max consecutive months purchasable in one monthly checkout. */
export const MAX_MEMBERSHIP_MONTHS = 12;

/** Free hides included with an active paid desk plan. */
export const PAID_PLAN_FREE_HIDES = 2;
/** Free hides on the free (no membership) plan — every hide is paid. */
export const FREE_PLAN_FREE_HIDES = 0;

/** @deprecated Use PAID_PLAN_FREE_HIDES — kept for older UI imports. */
export const FREE_TITLE_SLOTS = PAID_PLAN_FREE_HIDES;

/** Pay this to hide one title when no free hide remains. */
export const EXTRA_TITLE_HIDE_FEE_TSH = 900;

/** Offer: hide up to HIDE_PACK_COUNT titles for one payment of HIDE_PACK_TSH. */
export const HIDE_PACK_TSH = 2_000;
export const HIDE_PACK_COUNT = 3;

/** Plans with unlimited free title hides. */
export const UNLIMITED_HIDE_PLANS = ["year"] as const;

/** Plans that include free consultancy with Honic. */
export const CONSULTANCY_PLANS = ["year", "semester"] as const;

export function planIncludesConsultancy(deskPlan: string | null | undefined): boolean {
  return (CONSULTANCY_PLANS as readonly string[]).includes(String(deskPlan ?? ""));
}

/** How long a pending mobile-money prompt stays open before it expires (students can retry after). */
export const PENDING_PAYMENT_TTL_MS = 15 * 60 * 1000;

/**
 * Unlock published documents on literature / earlier projects (study files, not a finished FYP for sale).
 */
export const PROJECT_DOCUMENTS_ACCESS_TSH = 8_000;

/**
 * Workspace file storage by plan (Project files page).
 * Free 250 MB · Monthly (3k) 2 GB · Semester (12k) 10 GB · Year (24k) 50 GB.
 */
export const FREE_PLAN_FILE_STORAGE_BYTES = 250 * 1024 * 1024; // 250 MB
export const MONTHLY_PLAN_FILE_STORAGE_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB
export const SEMESTER_PLAN_FILE_STORAGE_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB
export const YEAR_PLAN_FILE_STORAGE_BYTES = 50 * 1024 * 1024 * 1024; // 50 GB
/** @deprecated Prefer plan-specific quotas — equals monthly (smallest paid). */
export const PAID_PLAN_FILE_STORAGE_BYTES = MONTHLY_PLAN_FILE_STORAGE_BYTES;

export type DeskPlanId = "monthly" | "semester" | "year";

export function fileStorageBytesForDeskPlan(deskPlan: string | null | undefined): number {
  if (deskPlan === "year") return YEAR_PLAN_FILE_STORAGE_BYTES;
  if (deskPlan === "semester") return SEMESTER_PLAN_FILE_STORAGE_BYTES;
  // Trial uses the same service limits as the 1-month plan.
  if (deskPlan === "monthly" || deskPlan === "trial") return MONTHLY_PLAN_FILE_STORAGE_BYTES;
  return FREE_PLAN_FILE_STORAGE_BYTES;
}

export function formatStorageQuota(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    const gb = bytes / (1024 * 1024 * 1024);
    return Number.isInteger(gb) ? `${gb} GB` : `${gb.toFixed(1)} GB`;
  }
  const mb = Math.round(bytes / (1024 * 1024));
  return `${mb} MB`;
}

/**
 * Legacy: fee to release a held title and pick a replacement.
 * Prefer EXTRA_TITLE_HIDE_FEE_TSH for new “extra hide” purchases.
 */
/** Release a held title and pick another (kept separate from the hide price). */
export const TITLE_CHANGE_FEE_TSH = 3_500;

/** Legacy alias kept so older copy still compiles. */
export const TITLE_SELECT_FEE_TSH = EXTRA_TITLE_HIDE_FEE_TSH;

/** Live mobile-money provider. Set SNIPPE_API_KEY; webhook confirms payment. */
export const PAYMENT_PROVIDER = "snippe" as const;

export const PAYMENT_NETWORKS = ["M-Pesa", "Mixx by Yas (Tigo Pesa)", "Airtel Money", "HaloPesa"] as const;

export const YEARS_OF_STUDY = ["Year 1", "Year 2", "Year 3", "Year 4", "Year 5"] as const;

export const STUDY_LEVELS = [
  { value: "ordinary_diploma", label: "Ordinary Diploma" },
  { value: "bachelor", label: "Bachelor's degree" },
  { value: "masters", label: "Master's degree" },
  { value: "other", label: "Other" },
] as const;

export type StudyLevel = (typeof STUDY_LEVELS)[number]["value"];

export const PROJECT_CATEGORIES = [
  { value: "fyp", label: "Final Year Project (FYP)" },
  { value: "research", label: "Research project" },
  { value: "innovation", label: "Innovation project" },
] as const;

export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number]["value"];

export function studyLevelLabel(level: string | null, levelOther?: string | null): string | null {
  if (!level) return null;
  if (level === "other") return levelOther?.trim() || "Other";
  return STUDY_LEVELS.find((l) => l.value === level)?.label ?? null;
}

export function projectCategoryLabel(category: string | null): string | null {
  return PROJECT_CATEGORIES.find((c) => c.value === category)?.label ?? null;
}

export const DEFAULT_INSTITUTION = "Dar es Salaam Institute of Technology (DIT)";

/** Select value meaning "the student types the value"; never stored. */
export const OTHER_OPTION = "__other__";

/** Course code used when the student types a course that is not in the list. */
export const OTHER_COURSE_CODE = "OTHER";

/** Tanzanian universities and colleges whose students do project and research work. */
export const INSTITUTIONS = [
  "Dar es Salaam Institute of Technology (DIT)",
  "University of Dar es Salaam (UDSM)",
  "Ardhi University (ARU)",
  "Arusha Technical College (ATC)",
  "Catholic University of Health and Allied Sciences (CUHAS)",
  "College of Business Education (CBE)",
  "Dar es Salaam Maritime Institute (DMI)",
  "Dar es Salaam University College of Education (DUCE)",
  "Institute of Accountancy Arusha (IAA)",
  "Institute of Finance Management (IFM)",
  "Institute of Rural Development Planning (IRDP)",
  "Institute of Social Work (ISW)",
  "Kampala International University in Tanzania (KIUT)",
  "Karume Institute of Science and Technology (KIST)",
  "Kilimanjaro Christian Medical University College (KCMUCo)",
  "Mbeya University of Science and Technology (MUST)",
  "Mkwawa University College of Education (MUCE)",
  "Moshi Co-operative University (MoCU)",
  "Mount Meru University (MMU)",
  "Muhimbili University of Health and Allied Sciences (MUHAS)",
  "Mwalimu Nyerere Memorial Academy (MNMA)",
  "Mzumbe University (MU)",
  "National Institute of Transport (NIT)",
  "Nelson Mandela African Institution of Science and Technology (NM-AIST)",
  "Open University of Tanzania (OUT)",
  "Ruaha Catholic University (RUCU)",
  "Sokoine University of Agriculture (SUA)",
  "St. Augustine University of Tanzania (SAUT)",
  "St. Joseph University in Tanzania (SJUIT)",
  "State University of Zanzibar (SUZA)",
  "Tanzania Institute of Accountancy (TIA)",
  "Tumaini University Makumira (TUMA)",
  "University of Dodoma (UDOM)",
  "University of Iringa (UoI)",
  "Vocational Education and Training Authority (VETA)",
  "Water Institute (WI)",
] as const;
