import type { SupabaseClient } from "@supabase/supabase-js";

import { hasActiveDeskPlan } from "@/lib/portal/title-limits";

/** Free desk trial length (old sign-up trial; still used for trials already running). */
export const DESK_TRIAL_DAYS = 14;

/** New accounts no longer get a free trial: they buy the starter pass instead. */
export const FREE_SIGNUP_TRIAL = false;

export function isDeskTrialPlan(deskPlan: string | null | undefined): boolean {
  return String(deskPlan ?? "").toLowerCase() === "trial";
}

/**
 * Grant a one-time 14-day desk trial with monthly-plan service limits.
 * Skips if trial already used, an active paid desk is already running,
 * or another account with the same phone number already had a trial.
 */
export async function ensureDeskTrial(
  db: SupabaseClient,
  userId: string,
): Promise<{ granted: boolean; deskExpiresAt: string | null; deskPlan: string | null }> {
  const id = String(userId ?? "").trim();
  if (!id) return { granted: false, deskExpiresAt: null, deskPlan: null };

  const { data: profile, error } = await db
    .from("student_profiles")
    .select("desk_expires_at, desk_plan, desk_trial_started_at, phone")
    .eq("user_id", id)
    .maybeSingle();
  if (error) {
    // Column missing until migration 044 is applied — do not block the portal.
    if (/desk_trial_started_at|column|schema cache|does not exist/i.test(error.message)) {
      const { data: plain } = await db
        .from("student_profiles")
        .select("desk_expires_at, desk_plan")
        .eq("user_id", id)
        .maybeSingle();
      return {
        granted: false,
        deskExpiresAt: plain?.desk_expires_at ? String(plain.desk_expires_at) : null,
        deskPlan: plain?.desk_plan ? String(plain.desk_plan) : null,
      };
    }
    throw new Error(error.message);
  }
  if (!profile) return { granted: false, deskExpiresAt: null, deskPlan: null };

  const deskExpiresAt = profile.desk_expires_at ? String(profile.desk_expires_at) : null;
  const deskPlan = profile.desk_plan ? String(profile.desk_plan) : null;
  if (profile.desk_trial_started_at) {
    return { granted: false, deskExpiresAt, deskPlan };
  }
  // The free sign-up trial is replaced by the paid starter pass (STARTER_PASS_TSH).
  if (!FREE_SIGNUP_TRIAL) {
    return { granted: false, deskExpiresAt, deskPlan };
  }
  // Already on a paid desk (or leftover active expiry) — mark trial consumed without resetting dates.
  if (hasActiveDeskPlan(deskExpiresAt) && !isDeskTrialPlan(deskPlan)) {
    await db
      .from("student_profiles")
      .update({ desk_trial_started_at: new Date().toISOString() })
      .eq("user_id", id)
      .is("desk_trial_started_at", null);
    return { granted: false, deskExpiresAt, deskPlan };
  }

  // One trial per phone number: a second account on the same number gets no new trial.
  if (await phoneHadTrial(db, id, profile.phone)) {
    await db
      .from("student_profiles")
      .update({ desk_trial_started_at: new Date().toISOString() })
      .eq("user_id", id)
      .is("desk_trial_started_at", null);
    return { granted: false, deskExpiresAt, deskPlan };
  }

  const started = new Date();
  const ends = new Date(started.getTime() + DESK_TRIAL_DAYS * 24 * 60 * 60 * 1000);
  const { error: upErr } = await db
    .from("student_profiles")
    .update({
      desk_plan: "trial",
      desk_expires_at: ends.toISOString(),
      desk_trial_started_at: started.toISOString(),
      updated_at: started.toISOString(),
    })
    .eq("user_id", id)
    .is("desk_trial_started_at", null);
  if (upErr) {
    if (/desk_trial_started_at|column|schema cache|does not exist/i.test(upErr.message)) {
      return { granted: false, deskExpiresAt, deskPlan };
    }
    throw new Error(upErr.message);
  }
  return { granted: true, deskExpiresAt: ends.toISOString(), deskPlan: "trial" };
}

/** Last 9 digits of a Tanzanian number ("0712…", "+255712…", "255712…" all match). */
export function phoneKey(phone: unknown): string | null {
  const digits = String(phone ?? "").replace(/\D/g, "");
  return digits.length >= 9 ? digits.slice(-9) : null;
}

async function phoneHadTrial(db: SupabaseClient, userId: string, phone: unknown): Promise<boolean> {
  const key = phoneKey(phone);
  if (!key) return false;
  const { data, error } = await db
    .from("student_profiles")
    .select("user_id, phone")
    .neq("user_id", userId)
    .not("desk_trial_started_at", "is", null)
    // Last 3 digits narrow the search even when the number was saved with spaces; exact match below.
    .like("phone", `%${key.slice(-3)}`)
    .limit(500);
  if (error || !data) return false;
  return data.some((row) => phoneKey(row.phone) === key);
}
