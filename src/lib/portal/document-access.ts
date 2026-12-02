import type { SupabaseClient } from "@supabase/supabase-js";

import { isDeskTrialPlan } from "@/lib/portal/desk-trial";
import { hasActiveDeskPlan } from "@/lib/portal/title-limits";

/**
 * Who may open catalogue / published title source files.
 * - Staff: always
 * - Active PAID Nexis Desk plan: yes (the free 14-day trial does not open documents)
 * - Paid project-documents unlock (DOC* payment): yes
 * - Confirmed claim owner for their own published docs: yes (caller passes owner)
 */
export async function hasProjectDocumentsAccess(
  db: SupabaseClient,
  opts: {
    userId: string;
    deskExpiresAt?: string | null;
    isStaff?: boolean;
    isDocumentOwner?: boolean;
  },
): Promise<boolean> {
  if (opts.isStaff || opts.isDocumentOwner) return true;

  // Read the plan from the database (not the caller) so the trial can never count as paid.
  const [{ data: profile }, { data: paid }] = await Promise.all([
    hasActiveDeskPlan(opts.deskExpiresAt)
      ? db.from("student_profiles").select("desk_expires_at, desk_plan").eq("user_id", opts.userId).maybeSingle()
      : Promise.resolve({ data: null as { desk_expires_at: string | null; desk_plan: string | null } | null }),
    db
      .from("title_change_payments")
      .select("id")
      .eq("user_id", opts.userId)
      .eq("status", "paid")
      .ilike("reference", "DOC%")
      .limit(1)
      .maybeSingle(),
  ]);
  if (profile && hasActiveDeskPlan(profile.desk_expires_at) && !isDeskTrialPlan(profile.desk_plan)) return true;
  return Boolean(paid?.id);
}

/** Storage path from a catalogue-docs API URL, or null. */
export function catalogueStoragePathFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = String(url).match(/\/api\/portal\/catalogue-docs\/(.+)$/i);
  if (!m?.[1]) return null;
  try {
    const path = m[1]
      .split("/")
      .map((p) => decodeURIComponent(p))
      .join("/");
    if (!path.startsWith("catalogue/") || path.includes("..") || !/\.pdf$/i.test(path)) return null;
    return path;
  } catch {
    return null;
  }
}
