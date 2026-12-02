import {
  EXTRA_TITLE_HIDE_FEE_TSH,
  FREE_PLAN_FREE_HIDES,
  FREE_TITLE_SLOTS,
  HIDE_PACK_COUNT,
  HIDE_PACK_TSH,
  PAID_PLAN_FREE_HIDES,
  UNLIMITED_HIDE_PLANS,
  planIncludesConsultancy,
} from "@/lib/portal/config";

export {
  FREE_TITLE_SLOTS,
  EXTRA_TITLE_HIDE_FEE_TSH,
  PAID_PLAN_FREE_HIDES,
  FREE_PLAN_FREE_HIDES,
  HIDE_PACK_COUNT,
  HIDE_PACK_TSH,
};

/** Stand-in "count" for unlimited hides (kept finite so it survives JSON / server→client props). */
export const UNLIMITED_HIDES = 999;

/** Soft upper bound on simultaneous shortlisted titles. */
export const MAX_TITLE_CHOICES = 20;

/** Titles a student without a paid plan (free or trial) may keep shortlisted but not hidden. */
export const FREE_SHORTLIST_LIMIT = 3;

/** A shortlisted title that is not hidden is released after this many days. */
export const SHORTLIST_HOLD_DAYS = 7;

/** The hold rule started on this day; older shortlists count their 7 days from here. */
export const SHORTLIST_HOLD_FROM = "2026-12-03T00:00:00+03:00";

/** How many not-yet-hidden titles this student may keep on the shortlist at once. */
export function openShortlistLimit(deskExpiresAt: string | null | undefined, deskPlan: string | null | undefined): number {
  const paid = hasActiveDeskPlan(deskExpiresAt) && String(deskPlan ?? "").toLowerCase() !== "trial";
  return paid ? MAX_TITLE_CHOICES : FREE_SHORTLIST_LIMIT;
}

/** Signed-in students without a plan or pass see this many titles (briefs trimmed). */
export const FREE_TITLE_PREVIEW_LIMIT = 20;

/** Ids a signed-in student without a plan or pass may open: the first titles plus their own shortlist. */
export function freePreviewIds(items: { id: string }[], mineIds: string[]): Set<string> {
  return new Set([...items.slice(0, FREE_TITLE_PREVIEW_LIMIT).map((item) => item.id), ...mineIds]);
}

/** Guests may browse this many titles before Create account is required. */
export const GUEST_TITLE_PREVIEW_LIMIT = 10;

/** How many titles to paint at first / each Load more on the literature list. */
export const TITLE_LIST_PAGE_SIZE = 30;

export function hasActiveDeskPlan(deskExpiresAt: string | null | undefined): boolean {
  if (!deskExpiresAt) return false;
  const t = new Date(deskExpiresAt).getTime();
  return Number.isFinite(t) && t > Date.now();
}

/**
 * Free hides by plan: Yearly unlimited, Semester/Monthly 2, Free plan and the 2-week trial none.
 * (Trial users can still buy hides.)
 */
export function freeHideAllowance(hasPaidPlan: boolean, deskPlan?: string | null): number {
  if (!hasPaidPlan) return FREE_PLAN_FREE_HIDES;
  const plan = String(deskPlan ?? "").toLowerCase();
  if (plan === "trial") return 0;
  if ((UNLIMITED_HIDE_PLANS as readonly string[]).includes(plan)) return UNLIMITED_HIDES;
  return PAID_PLAN_FREE_HIDES;
}

export function planModeLabel(input: {
  deskExpiresAt?: string | null;
  deskPlan?: string | null;
}): { mode: "paid" | "trial" | "free"; title: string; detail: string } {
  const active = hasActiveDeskPlan(input.deskExpiresAt);
  if (!active) {
    return {
      mode: "free",
      title: "Free plan",
      detail: "",
    };
  }
  const until = input.deskExpiresAt
    ? new Date(input.deskExpiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : "";
  if (String(input.deskPlan ?? "").toLowerCase() === "trial") {
    return {
      mode: "trial",
      title: "Starter pass",
      detail: until
        ? `Full access until ${until}. Hiding titles is paid and source documents need a plan. Pay a plan to keep access after.`
        : `Full access for a few days. Hiding titles is paid and source documents need a plan. Pay a plan to keep access after.`,
    };
  }
  const plan =
    input.deskPlan === "semester"
      ? "Nexis Desk · Semester"
      : input.deskPlan === "monthly"
        ? "Nexis Desk · Monthly"
        : "Nexis Desk · Full year";
  const hides =
    freeHideAllowance(true, input.deskPlan) >= UNLIMITED_HIDES ? "unlimited title hides" : `${PAID_PLAN_FREE_HIDES} free title hides`;
  const perks = `${hides}${planIncludesConsultancy(input.deskPlan) ? ", free consultancy" : ""}, Jobs posting & applying`;
  return {
    mode: "paid",
    title: plan,
    detail: until ? `Active until ${until}. Includes ${perks}.` : `Includes ${perks}.`,
  };
}

export type TitleHideEntitlement = {
  hasPaidPlan: boolean;
  /** Yearly plan: hide as many titles as you like. */
  unlimited: boolean;
  freeAllowance: number;
  freeRemaining: number;
  hideCredits: number;
  /** Titles currently shortlisted (selected). */
  selectedCount: number;
  /** Titles currently hidden from peers. */
  hiddenCount: number;
  canHideNow: boolean;
  needsPayment: boolean;
  feeTsh: number;
  packTsh: number;
  packCount: number;
};

/** How many peer-hides this student may still apply without paying again. */
export function titleHideEntitlement(input: {
  deskExpiresAt?: string | null;
  deskPlan?: string | null;
  changeCredits: number;
  selectedCount: number;
  hiddenCount: number;
}): TitleHideEntitlement {
  const hasPaidPlan = hasActiveDeskPlan(input.deskExpiresAt);
  const freeAllowance = freeHideAllowance(hasPaidPlan, input.deskPlan);
  const unlimited = freeAllowance >= UNLIMITED_HIDES;
  const freeRemaining = unlimited ? UNLIMITED_HIDES : Math.max(0, freeAllowance - input.hiddenCount);
  const hideCredits = Math.max(0, Math.floor(Number(input.changeCredits) || 0));
  const canHideNow = freeRemaining > 0 || hideCredits > 0;
  return {
    hasPaidPlan,
    unlimited,
    freeAllowance,
    freeRemaining,
    hideCredits,
    selectedCount: input.selectedCount,
    hiddenCount: input.hiddenCount,
    canHideNow,
    needsPayment: !canHideNow,
    feeTsh: EXTRA_TITLE_HIDE_FEE_TSH,
    packTsh: HIDE_PACK_TSH,
    packCount: HIDE_PACK_COUNT,
  };
}
