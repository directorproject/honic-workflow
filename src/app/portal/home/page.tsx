import { redirect } from "next/navigation";

import { ProfileForm } from "@/components/portal/profile-form";
import { loadPortalState } from "@/lib/portal/data";
import { hasActiveDeskPlan } from "@/lib/portal/title-limits";
import { getSupabaseAdminClient } from "@/lib/supabase-server";
import { findMembership } from "@/lib/workspace/access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { PortalHome } from "../portal-home";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata = {
  title: "Honic Nexis · Honic Company Limited",
  manifest: "/portal.webmanifest",
  appleWebApp: { capable: true, title: "Honic Nexis", statusBarStyle: "default" as const },
};

/** Tabs open without a plan: account, payments, and messages from the Help desk. */
const OPEN_TABS = new Set(["account", "payments", "messages"]);

export default async function PortalHomePage(props: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = props.searchParams ? await props.searchParams : {};
  const sp = {
    tab: typeof raw.tab === "string" ? raw.tab : undefined,
    edit: typeof raw.edit === "string" ? raw.edit : undefined,
    notice: typeof raw.notice === "string" ? raw.notice : undefined,
  };

  const state = await loadPortalState();
  const { user, profile } = state;
  const tab = sp.tab ?? (sp.edit === "1" ? "account" : "home");

  if (user && state.isStaff) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
    redirect("/portal?auth=signup&notice=student_only");
  }

  if (!user) {
    const q = new URLSearchParams();
    q.set("auth", "signin");
    if (tab && tab !== "home") q.set("next", `/portal/home?tab=${encodeURIComponent(tab)}`);
    redirect(`/portal?${q.toString()}`);
  }

  if (!profile || state.profileAcademicPending) {
    return (
      <ProfileForm
        courses={state.courses}
        profile={profile}
        suggestedName={user.suggestedName}
        academicStepPending={state.profileAcademicPending}
      />
    );
  }

  // Wall: without a plan or the starter pass, only Account, Payments and Messages stay open here.
  // Team members of an existing workspace keep access (their partner's plan covers the project).
  if (!hasActiveDeskPlan(profile.deskExpiresAt) && !OPEN_TABS.has(tab)) {
    const db = getSupabaseAdminClient();
    const membership = db ? await findMembership(db, user.id) : null;
    if (!membership) redirect("/portal/packs?wall=desk");
  }

  return <PortalHome state={state} tab={tab} notice={sp.notice} />;
}