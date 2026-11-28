import { Suspense } from "react";
import Link from "next/link";

import { ExploreFeaturePanel } from "@/components/portal/explore-feature-panel";
import { MyJobsBoard } from "@/components/portal/jobs-board";
import { PortalShell } from "@/components/portal/portal-shell";
import { ProfileForm } from "@/components/portal/profile-form";
import { studyLevelLabel } from "@/lib/portal/config";
import { loadPortalState } from "@/lib/portal/data";
import { listPeerHelpStages } from "@/lib/portal/job-escrow";
import { listChatThreads, listMyApplications, listMyJobs } from "@/lib/portal/jobs";
import { hasActiveDeskPlan } from "@/lib/portal/title-limits";
import { getSupabaseAdminClient } from "@/lib/supabase-server";
import { findMembership } from "@/lib/workspace/access";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = { title: "My peer help · Honic Nexis" };

export default async function PortalMyJobsPage() {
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

  if (guest) {
    return (
      <Suspense fallback={<main className="bg-dash-canvas min-h-screen" />}>
        <PortalShell
          guest
          viewer={{ name: "Guest", detail: "Preview · sign in to post or manage jobs" }}
          hasWorkspace={false}
          hasProgress={false}
          deskExpiresAt={null}
        >
          <div className="mx-auto max-w-5xl space-y-6 pb-10">
            <header>
              <p className="text-dash-muted-foreground text-[11px] font-semibold tracking-[0.22em] uppercase">Honic Nexis</p>
              <h1 className="text-dash-foreground mt-1 text-3xl font-semibold tracking-tight">Manage my jobs</h1>
              <p className="text-dash-muted-foreground mt-1 text-sm">
                Post campus and project jobs, review applicants, and message people who apply.
              </p>
            </header>
            <ExploreFeaturePanel featureKey="messages" hasPaidPlan={false} hasWorkspace={false} needsSignIn />
            <p className="text-dash-muted-foreground text-center text-xs">
              <Link href="/portal/jobs" className="text-dash-accent font-semibold">
                Browse open jobs without signing in →
              </Link>
            </p>
          </div>
        </PortalShell>
      </Suspense>
    );
  }

  const membership = db && !state.isStaff ? await findMembership(db, user.id) : null;
  const viewerDetail = state.isStaff
    ? "Staff · jobs overview"
    : [profile?.courseOther ?? profile?.courseCode, studyLevelLabel(profile?.studyLevel ?? null, profile?.studyLevelOther), profile?.institution]
        .filter(Boolean)
        .join(" · ") || user.email;

  const [myJobs, myApplications, threads, stages] = db
    ? await Promise.all([
        listMyJobs(db, user.id),
        listMyApplications(db, user.id),
        listChatThreads(db, user.id),
        listPeerHelpStages(db, user.id),
      ])
    : [[], [], [], {}];

  return (
    <Suspense fallback={<main className="bg-dash-canvas min-h-screen" />}>
      <PortalShell
        viewer={{ name: profile?.fullName || user.email, detail: viewerDetail }}
        hasWorkspace={Boolean(membership)}
        hasProgress={Boolean(profile?.trackedProjectId)}
        deskExpiresAt={profile?.deskExpiresAt ?? null}
      >
        <MyJobsBoard
          myJobs={myJobs}
          myApplications={myApplications}
          canUseJobs={state.isStaff || hasActiveDeskPlan(profile?.deskExpiresAt)}
          canManageOwn={myJobs.length > 0 || state.isStaff}
          needsPolicy={Boolean(user) && !state.isStaff && !state.peerHelpAccepted}
          threads={threads}
          stages={stages}
        />
      </PortalShell>
    </Suspense>
  );
}
