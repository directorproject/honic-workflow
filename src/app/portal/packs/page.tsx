import { Suspense } from "react";

import { DocumentPacksBoard } from "@/components/portal/document-packs-board";
import { PortalShell } from "@/components/portal/portal-shell";
import { ProfileForm } from "@/components/portal/profile-form";
import { studyLevelLabel } from "@/lib/portal/config";
import { loadPortalState } from "@/lib/portal/data";
import { hasActiveDeskPlan } from "@/lib/portal/title-limits";
import { getSupabaseAdminClient } from "@/lib/supabase-server";
import { findMembership } from "@/lib/workspace/access";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = { title: "Plans & access · Honic Nexis" };

const WALL_MESSAGES: Record<string, string> = {
  desk: "Your access has ended. Get the starter pass or a plan to open your workspace and tools again.",
  titles: "That title is outside your free preview. Get the starter pass or a plan to open every title.",
};

export default async function DocumentPacksPage(props: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = props.searchParams ? await props.searchParams : {};
  const wall = typeof sp.wall === "string" ? (WALL_MESSAGES[sp.wall] ?? null) : null;
  const state = await loadPortalState();
  const { user, profile } = state;
  const db = getSupabaseAdminClient();
  const guest = !user;

  if (user && !state.isStaff && (!profile || state.profileAcademicPending)) {
    return (
      <ProfileForm
        courses={state.courses}
        profile={profile}
        suggestedName={user.suggestedName}
        academicStepPending={state.profileAcademicPending}
      />
    );
  }

  const [membership, starterUsed] = await Promise.all([
    db && user && !state.isStaff ? findMembership(db, user.id) : Promise.resolve(null),
    // The starter pass is once per account.
    db && user && !state.isStaff
      ? db
          .from("title_change_payments")
          .select("id")
          .eq("user_id", user.id)
          .eq("status", "paid")
          .ilike("reference", "MEMT%")
          .limit(1)
          .maybeSingle()
          .then(({ data }) => Boolean(data), () => false)
      : Promise.resolve(false),
  ]);
  const viewerDetail = guest
    ? "Preview · sign in to buy a plan"
    : state.isStaff
      ? "Staff · plans overview"
      : [profile?.courseOther ?? profile?.courseCode, studyLevelLabel(profile?.studyLevel ?? null, profile?.studyLevelOther), profile?.institution]
          .filter(Boolean)
          .join(" · ") || user!.email;

  const planActive = !guest && hasActiveDeskPlan(profile?.deskExpiresAt);
  const planName =
    profile?.deskPlan === "trial"
      ? "Starter pass"
      : profile?.deskPlan === "semester"
        ? "Semester"
        : profile?.deskPlan === "monthly"
          ? "Monthly"
          : "Full year";
  const planLabel = guest
    ? "Preview · create a free account to see more titles"
    : planActive
      ? `Active · ${planName} · until ${formatShort(profile?.deskExpiresAt)}`
      : "Free account · starter pass or plan opens everything";

  return (
    <Suspense fallback={<main className="bg-dash-canvas min-h-screen" />}>
      <PortalShell
        guest={guest}
        forceGuide={!guest && !state.isStaff && state.productGuideNeeded}
        viewer={{ name: guest ? "Guest" : profile?.fullName || user!.email, detail: viewerDetail }}
        hasWorkspace={Boolean(membership)}
        hasProgress={Boolean(profile?.trackedProjectId)}
        deskExpiresAt={profile?.deskExpiresAt ?? null}
        deskPlan={profile?.deskPlan ?? null}
      >
        <DocumentPacksBoard
          signedIn={!guest}
          planActive={planActive}
          planLabel={planLabel}
          phone={profile?.phone ?? ""}
          deskExpiresAt={profile?.deskExpiresAt ?? null}
          deskPlan={profile?.deskPlan ?? null}
          starterAvailable={!starterUsed && !(planActive && profile?.deskPlan !== "trial")}
          wallMessage={wall}
        />
      </PortalShell>
    </Suspense>
  );
}

function formatShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
