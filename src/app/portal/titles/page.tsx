import Link from "next/link";
import { after } from "next/server";

import { portalSignOutAction } from "@/app/portal/auth-actions";
import { NexisBrandBar } from "@/components/brand/nexis-brand-bar";
import { CohortTitleBoard } from "@/components/portal/cohort-title-board";
import { ProfileForm } from "@/components/portal/profile-form";
import { SiteFooter } from "@/components/portal/site-footer";
import { TitleTermsGate } from "@/components/portal/title-terms-gate";
import { FINAL_YEAR_TITLES_LABEL, studyLevelLabel } from "@/lib/portal/config";
import { loadPortalState } from "@/lib/portal/data";
import { canReadFullBrief, gateTitleItem } from "@/lib/portal/brief-access";
import { loadGuestLiteratureCatalogue, loadStudentLiteratureCatalogue } from "@/lib/portal/literature-guest-cache";
import { recordPageVisit } from "@/lib/portal/page-visits";
import { visitSessionKeyFromCookie } from "@/lib/portal/visit-session-cookie";
import { freePreviewIds, GUEST_TITLE_PREVIEW_LIMIT } from "@/lib/portal/title-limits";
import { getSupabaseAdminClient } from "@/lib/supabase-server";
import { findMembership } from "@/lib/workspace/access";
import { formatDate } from "@/lib/workspace/dates";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = { title: `${FINAL_YEAR_TITLES_LABEL} · Honic Company Limited` };

export default async function PortalTitlesPage() {
  const state = await loadPortalState();
  const { user, profile } = state;
  const db = getSupabaseAdminClient();

  // Server-side visit so analytics sees /portal/titles even when the browser beacon misses.
  if (db) {
    const visitSessionKey = await visitSessionKeyFromCookie();
    after(() => {
      void recordPageVisit(db, {
        path: "/portal/titles",
        sessionKey: visitSessionKey,
        viewerId: user?.id ?? null,
      });
    });
  }

  let content: React.ReactNode;
  let catalogue = false;
  if (!user && db) {
    const review = await loadGuestLiteratureCatalogue();
    const guestSiteTotal = review.items.length;
    const preview = review.items
      .slice(0, GUEST_TITLE_PREVIEW_LIMIT)
      .map((item) => gateTitleItem(item, { fullBrief: false, documents: false }));
    catalogue = true;
    content = (
      <CohortTitleBoard
        items={preview}
        mine={[]}
        courses={state.courses}
        studentYear={null}
        readOnly
        guest
        guestTotalCount={guestSiteTotal}
        viewer={{ name: "Guest", detail: "Preview · sign in to shortlist", homeHref: "/portal/home" }}
      />
    );
  } else if (!user) {
    content = (
      <p className="text-dash-muted-foreground text-sm">
        {FINAL_YEAR_TITLES_LABEL} are not available right now.{" "}
        <Link href="/portal?auth=signin" className="text-dash-accent font-semibold">
          Sign in
        </Link>
      </p>
    );
  } else if (state.isStaff && db) {
    const review = await loadGuestLiteratureCatalogue({ forGuest: false });
    catalogue = true;
    content = (
      <CohortTitleBoard
        items={review.items}
        mine={[]}
        courses={state.courses}
        studentYear={null}
        readOnly
        viewer={{ name: user.email, detail: "Staff · reading only", homeHref: null }}
      />
    );
  } else if (!db || !profile || state.profileAcademicPending) {
    return (
      <ProfileForm
        courses={state.courses}
        profile={profile}
        suggestedName={user.suggestedName}
        academicStepPending={state.profileAcademicPending}
      />
    );
  } else {
    const terms = state.titleTerms ?? { accepted: false, policyAccepted: false, rulesAccepted: false, acceptedAt: null };
    if (!terms.accepted) {
      content = (
        <TitleTermsGate step={terms.policyAccepted ? "rules" : "policy"} nextHref="/portal/titles" />
      );
    } else {
      const [review, membership] = await Promise.all([
        loadStudentLiteratureCatalogue(user.id, profile),
        findMembership(db, user.id),
      ]);
      catalogue = true;
      // The list never needs real source links; the brief is trimmed without a plan or trial.
      const fullBrief = canReadFullBrief({ deskExpiresAt: profile.deskExpiresAt });
      // Without a plan or the starter pass: a preview of the first titles (and their own shortlist).
      const preview = fullBrief ? null : freePreviewIds(review.items, review.mine.map((t) => t.id));
      const items = (preview ? review.items.filter((item) => preview.has(item.id)) : review.items).map((item) =>
        gateTitleItem(item, { fullBrief, documents: false }),
      );
      content = (
        <CohortTitleBoard
          items={items}
          freePreviewTotal={preview ? review.items.length : undefined}
          mine={review.mine}
          courses={state.courses}
          studentYear={profile.academicYear}
          acceptedOn={formatDate(terms.acceptedAt)}
          readOnly={false}
          hasWorkspace={Boolean(membership)}
          hasProgress={Boolean(profile.trackedProjectId)}
          deskExpiresAt={profile.deskExpiresAt}
          deskPlan={profile.deskPlan}
          viewer={{
            name: profile.fullName || user.email,
            detail:
              [profile.courseOther ?? profile.courseCode, studyLevelLabel(profile.studyLevel, profile.studyLevelOther), profile.institution]
                .filter(Boolean)
                .join(" · ") || null,
            homeHref: "/portal",
          }}
        />
      );
    }
  }

  if (catalogue) return content;

  return (
    <main className="bg-dash-canvas text-dash-foreground flex min-h-screen flex-col">
      <div className="border-dash-border bg-dash-canvas/95 sticky top-0 z-30 shrink-0 border-b backdrop-blur-md">
        <NexisBrandBar />
      </div>
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {user && !state.isStaff ? (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm">
              <p className="text-dash-foreground font-semibold">{profile?.fullName ?? user.email}</p>
              {profile ? (
                <p className="text-dash-muted-foreground">
                  {[profile.courseOther ?? profile.courseCode, studyLevelLabel(profile.studyLevel, profile.studyLevelOther), profile.institution]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              ) : null}
            </div>
            <div className="flex items-center gap-3 text-sm">
              <Link href="/portal" className="text-dash-accent font-semibold">
                Portal home
              </Link>
              <form action={portalSignOutAction}>
                <button type="submit" className="text-dash-muted-foreground hover:text-dash-foreground font-semibold">
                  Sign out
                </button>
              </form>
            </div>
          </div>
        ) : null}
        {content}
      </div>
      <SiteFooter />
    </main>
  );
}
