import Link from "next/link";
import { after } from "next/server";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { NexisBrandBar } from "@/components/brand/nexis-brand-bar";
import { BriefLockNote, TitlesFrame } from "@/components/portal/cohort-title-board";
import { DocumentsUnlockPanel } from "@/components/portal/documents-unlock-panel";
import { LinkifiedText } from "@/components/portal/linkified-text";
import { ProfileForm } from "@/components/portal/profile-form";
import { SiteFooter } from "@/components/portal/site-footer";
import { TitleAiHelp } from "@/components/portal/title-ai";
import { TitleJumpNav } from "@/components/portal/title-jump-nav";
import { ExpandableText, TitleMobileBar } from "@/components/portal/title-page-ui";
import { TitleRelated } from "@/components/portal/title-related";
import { TitleBriefReplacePanel } from "@/components/portal/title-brief-replace-panel";
import { TitleSelectAction } from "@/components/portal/title-select-panel";
import { TitleTermsGate } from "@/components/portal/title-terms-gate";
import { isTemporaryBrief } from "@/lib/portal/temporary-title-brief";
import { EXTRA_TITLE_HIDE_FEE_TSH, studyLevelLabel } from "@/lib/portal/config";
import { loadPortalState } from "@/lib/portal/data";
import { canReadFullBrief, gateTitleItem } from "@/lib/portal/brief-access";
import { hasProjectDocumentsAccess } from "@/lib/portal/document-access";
import { claimsForTarget, publishedDocuments, type TitleTargetKind } from "@/lib/portal/title-claims";
import { recordPageVisit } from "@/lib/portal/page-visits";
import { visitSessionKeyFromCookie } from "@/lib/portal/visit-session-cookie";
import { recordTitleClick } from "@/lib/portal/title-engagement";
import { projectMark } from "@/lib/portal/project-mark";
import { loadGuestLiteratureCatalogue, loadStudentLiteratureCatalogue } from "@/lib/portal/literature-guest-cache";
import { loadReviewItemWithCatalogue, type ReviewItem } from "@/lib/portal/title-choices";
import {
  freePreviewIds,
  GUEST_TITLE_PREVIEW_LIMIT,
  hasActiveDeskPlan,
  planModeLabel,
  titleHideEntitlement,
  type TitleHideEntitlement,
} from "@/lib/portal/title-limits";
import { getSupabaseAdminClient } from "@/lib/supabase-server";
import { findMembership } from "@/lib/workspace/access";
import { parseTitleListFiltersFromRecord, titleListHref } from "@/lib/portal/title-list-filters";
import {
  portalFixedHeaderAsideSticky,
  portalTitleSectionScrollMt,
} from "@/lib/portal/fixed-header";
import { formatDate } from "@/lib/workspace/dates";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = { title: "Title · Honic Company Limited" };

const NOTICES: Record<string, string> = {
  selected: "Title shortlisted. Classmates can still see it until you pay to make it yours and hide it.",
  owned: "This title is yours and hidden from classmates at your institution / course / level.",
  published: "The document is published. Viewers need a Nexis Desk plan or documents unlock to open it.",
  brief_cleared: "Temporary brief deleted. Upload a PDF to rewrite problem and objectives.",
  brief_rewritten: "Brief rewritten from the uploaded PDF.",
};

export default async function PortalTitlePage(props: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, search] = await Promise.all([
    props.params,
    props.searchParams ?? Promise.resolve({} as Record<string, string | string[] | undefined>),
  ]);
  const listFilters = parseTitleListFiltersFromRecord(search);
  const listHref = titleListHref(listFilters);
  const state = await loadPortalState();
  const { user, profile } = state;
  const db = getSupabaseAdminClient();
  const routeId = decodeURIComponent(id);
  const guest = !user;
  const detailNext = `/portal?auth=signup&next=${encodeURIComponent(`/portal/titles/${encodeURIComponent(routeId)}`)}`;

  if (!db) {
    return (
      <Gate>
        <p className="text-dash-muted-foreground text-sm">The title list is not available right now.</p>
      </Gate>
    );
  }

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

  const terms = state.titleTerms ?? { accepted: false, policyAccepted: false, rulesAccepted: false, acceptedAt: null };
  const acceptedAt = terms.acceptedAt;
  if (user && !state.isStaff && profile && !terms.accepted) {
    return (
      <Gate>
        <TitleTermsGate
          step={terms.policyAccepted ? "rules" : "policy"}
          nextHref={`/portal/titles/${encodeURIComponent(routeId)}`}
        />
      </Gate>
    );
  }

  const cataloguePromise =
    guest || state.isStaff
      ? loadGuestLiteratureCatalogue({ forGuest: guest })
      : loadStudentLiteratureCatalogue(user!.id, profile!);
  const membershipPromise =
    user && !state.isStaff ? findMembership(db, user.id) : Promise.resolve(null);

  const [prefetched, membership] = await Promise.all([cataloguePromise, membershipPromise]);

  if (guest) {
    const previewIds = new Set(prefetched.items.slice(0, GUEST_TITLE_PREVIEW_LIMIT).map((entry) => entry.id));
    if (!previewIds.has(routeId)) {
      redirect(detailNext);
    }
  }

  const { item, review } = await loadReviewItemWithCatalogue(
    db,
    guest || state.isStaff ? null : user!.id,
    guest || state.isStaff ? null : profile,
    routeId,
    guest
      ? { mine: [], items: prefetched.items.slice(0, GUEST_TITLE_PREVIEW_LIMIT) }
      : prefetched,
  );

  // Without a plan or the starter pass, students open only their free preview titles.
  if (!guest && !state.isStaff && profile && !hasActiveDeskPlan(profile.deskExpiresAt)) {
    const allowed = freePreviewIds(prefetched.items, review.mine.map((t) => t.id));
    if (!allowed.has(routeId)) redirect("/portal/packs?wall=titles");
  }

  let showBriefReplace = false;
  if (state.isStaff && item) {
    const missingCore =
      !item.problemStatement || !item.objectives || !item.specificObjectives;
    let notes: string | null = null;
    if (item.kind === "earlier") {
      const rawId = item.id.startsWith("earlier:") ? item.id.slice("earlier:".length) : item.id;
      const { data } = await db.from("last_year_projects").select("notes").eq("id", rawId).maybeSingle();
      notes = typeof data?.notes === "string" ? data.notes : null;
    } else {
      const { data } = await db.from("title_proposals").select("notes").eq("id", item.id).maybeSingle();
      notes = typeof data?.notes === "string" ? data.notes : null;
    }
    showBriefReplace = isTemporaryBrief(notes) || missingCore;
  }

  const courseName = new Map(state.courses.map((course) => [course.code, course.name]));
  const noticeKey =
    typeof search.notice === "string" ? search.notice : Array.isArray(search.notice) ? search.notice[0] : undefined;
  const notice = noticeKey ? NOTICES[noticeKey] : null;
  const target = item ? titleTarget(item) : null;
  // Claims and plan/document access don't depend on each other: load them together.
  const [claims, planDocumentAccess, shortlistedBy] = await Promise.all([
    target ? claimsForTarget(db, target.kind, target.id) : Promise.resolve([]),
    !guest && user
      ? hasProjectDocumentsAccess(db, {
          userId: user.id,
          deskExpiresAt: profile?.deskExpiresAt ?? null,
          isStaff: state.isStaff,
        })
      : Promise.resolve(false),
    // How many other students have this on their shortlist right now (not hidden yet).
    target?.kind === "proposal"
      ? db
          .from("title_selections")
          .select("id", { count: "exact", head: true })
          .eq("proposal_id", target.id)
          .is("released_at", null)
          .neq("user_id", user?.id ?? "00000000-0000-0000-0000-000000000000")
          .then(({ count }) => count ?? 0, () => 0)
      : Promise.resolve(0),
  ]);
  const confirmed = claims.filter((claim) => claim.status === "confirmed");
  const mineClaim =
    !guest && !state.isStaff && user ? confirmed.find((claim) => claim.requesterId === user.id) ?? null : null;
  const ownerId = confirmed[0]?.requesterId ?? null;
  // The owner of a confirmed claim can always open its documents.
  const canViewDocuments = planDocumentAccess || Boolean(mineClaim);
  const documents = confirmed.length ? await publishedDocuments(db, confirmed.map((claim) => claim.id)) : [];

  const files = documents.map((document) => ({
    id: document.id,
    name: document.name,
    href: canViewDocuments ? `/api/portal/title-documents/${document.id}` : null,
  }));

  const visitSessionKey = await visitSessionKeyFromCookie();

  // Title opens + page visit on the server (client VisitTracker skips title detail to avoid doubles).
  // Owner viewing their own title is skipped inside recordTitleClick only.
  if (target) {
    after(() => {
      void recordTitleClick(db, {
        targetKind: target.kind,
        targetId: target.id,
        viewerId: user?.id ?? null,
        ownerId,
        isStaff: false,
      });
      void recordPageVisit(db, {
        path: `/portal/titles/${routeId}`,
        sessionKey: visitSessionKey,
        viewerId: user?.id ?? null,
      });
    });
  }

  const isMine = Boolean(item && review.mine.some((entry) => entry.id === item.id));
  // Full write-up: staff, any plan or the trial, or a student who made this title theirs.
  const fullBrief =
    canReadFullBrief({ isStaff: state.isStaff, deskExpiresAt: profile?.deskExpiresAt ?? null }) ||
    Boolean(mineClaim) ||
    Boolean(item?.isHiddenFromPeers && isMine);
  const shownItem = item ? gateTitleItem(item, { fullBrief, documents: canViewDocuments }) : null;
  const gateForList = (entry: ReviewItem) => gateTitleItem(entry, { fullBrief, documents: false });
  const viewer = guest
    ? { name: "Guest", detail: "Preview · create account for full catalogue", homeHref: "/portal/home" as string | null }
    : state.isStaff
      ? { name: user!.email, detail: "Staff · reading only", homeHref: null }
      : {
          name: profile?.fullName || user!.email,
          detail: profile
            ? [profile.courseOther ?? profile.courseCode, studyLevelLabel(profile.studyLevel, profile.studyLevelOther), profile.institution]
                .filter(Boolean)
                .join(" · ") || null
            : null,
          homeHref: "/portal",
        };
  const catalogueItems = (guest ? prefetched.items.slice(0, GUEST_TITLE_PREVIEW_LIMIT) : review.items).map(gateForList);
  const others = item ? [...review.mine.map(gateForList), ...catalogueItems].filter((entry) => entry.id !== item.id) : [];
  const related = item
    ? {
        department: item.courseCode ? others.filter((entry) => entry.courseCode === item.courseCode).slice(0, 6) : [],
        institution: item.institution ? others.filter((entry) => entry.institution === item.institution).slice(0, 6) : [],
        year: others.filter((entry) => entry.yearLabel === item.yearLabel).slice(0, 6),
      }
    : null;

  const locked = guest || state.isStaff;
  // The frame only needs the count and year range here, not every title (keeps this page light).
  const siteSummary = {
    count: prefetched.items.length,
    years: catalogueYears(prefetched.items),
  };

  return (
    <TitlesFrame
      items={guest ? catalogueItems : []}
      siteSummary={siteSummary}
      mine={guest ? [] : review.mine.map(gateForList)}
      courses={state.courses}
      studentYear={guest || state.isStaff ? null : profile?.academicYear ?? null}
      acceptedOn={acceptedAt ? formatDate(acceptedAt) : null}
      readOnly={locked}
      guest={guest}
      guestTotalCount={guest ? prefetched.items.length : undefined}
      viewer={viewer}
      hasWorkspace={Boolean(membership)}
      hasProgress={Boolean(profile?.trackedProjectId)}
      deskExpiresAt={profile?.deskExpiresAt ?? null}
      catalogueTools={false}
    >
      <article className="w-full px-3 pt-3 pb-28 sm:px-6 sm:pt-5 lg:px-8 xl:pb-10">
        {guest ? (
          <p className="border-dash-border bg-dash-card text-dash-muted-foreground mb-4 rounded-xl border px-3.5 py-2.5 text-[13px] leading-relaxed">
            Preview mode.{" "}
            <Link href={detailNext} className="text-dash-accent font-semibold">
              Create a free account
            </Link>{" "}
            to shortlist, make titles yours and open source files.
          </p>
        ) : null}
        {notice ? <p className="border-dash-border mb-6 rounded-lg border bg-emerald-500/10 px-3 py-2 text-sm">{notice}</p> : null}
        {shownItem && target && related ? (
          <TitleDetail
            listHref={listHref}
            listFilters={listFilters}
            item={shownItem}
            shortlistedBy={shortlistedBy}
            routeId={routeId}
            department={shownItem.courseCode ? (courseName.get(shownItem.courseCode) ?? shownItem.courseCode) : null}
            files={files}
            related={related}
            isMine={isMine}
            selectedCount={review.mine.length}
            readOnly={locked}
            readOnlyReason={guest ? "guest" : "staff"}
            phone={profile?.phone ?? ""}
            canViewDocuments={canViewDocuments}
            entitlement={
              profile
                ? titleHideEntitlement({
                    deskExpiresAt: profile.deskExpiresAt,
                    deskPlan: profile.deskPlan,
                    changeCredits: profile.changeCredits,
                    selectedCount: review.mine.length,
                    hiddenCount: review.mine.filter((t) => t.isHiddenFromPeers).length,
                  })
                : null
            }
            isHiddenFromPeers={Boolean(shownItem.isHiddenFromPeers)}
            planMode={
              profile
                ? {
                    deskExpiresAt: profile.deskExpiresAt,
                    deskPlan: profile.deskPlan,
                  }
                : null
            }
            showTemporaryBriefReplace={showBriefReplace}
          />
        ) : (
          <MissingTitle listHref={listHref} />
        )}
      </article>
    </TitlesFrame>
  );
}

function Gate({ children }: { children: ReactNode }) {
  return (
    <main className="bg-dash-canvas text-dash-foreground flex min-h-screen flex-col">
      <div className="border-dash-border bg-dash-canvas/95 sticky top-0 z-30 shrink-0 border-b backdrop-blur-md">
        <NexisBrandBar />
      </div>
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{children}</div>
      <SiteFooter />
    </main>
  );
}

function MissingTitle({ listHref }: { listHref: string }) {
  return (
    <div>
      <h1 className="text-dash-foreground text-2xl font-semibold tracking-tight">This title is not available</h1>
      <p className="text-dash-muted-foreground mt-3 text-sm leading-relaxed">It may be hidden for your group, or it is no longer on the list.</p>
      <Link href={listHref} className="text-dash-accent mt-4 inline-block text-sm font-semibold">
        Back to all titles
      </Link>
    </div>
  );
}

function TitleDetail({
  listHref,
  listFilters,
  item,
  routeId,
  department,
  files,
  related,
  isMine,
  selectedCount,
  readOnly,
  readOnlyReason = "staff",
  phone,
  canViewDocuments,
  entitlement,
  isHiddenFromPeers,
  planMode,
  showTemporaryBriefReplace = false,
  shortlistedBy = 0,
}: {
  shortlistedBy?: number;
  listHref: string;
  listFilters: ReturnType<typeof parseTitleListFiltersFromRecord>;
  item: ReviewItem;
  routeId: string;
  department: string | null;
  files: { id: string; name: string; href: string | null }[];
  related: { department: ReviewItem[]; institution: ReviewItem[]; year: ReviewItem[] };
  isMine: boolean;
  selectedCount: number;
  readOnly: boolean;
  readOnlyReason?: "staff" | "guest";
  phone: string;
  canViewDocuments: boolean;
  entitlement: TitleHideEntitlement | null;
  isHiddenFromPeers: boolean;
  planMode: { deskExpiresAt?: string | null; deskPlan?: string | null } | null;
  showTemporaryBriefReplace?: boolean;
}) {
  const mark = projectMark(item);
  const plan = planMode ? planModeLabel(planMode) : null;
  const hasSourceFile = Boolean(files.length || item.sourceUrl);
  const jumps: [string, string][] = [
    ["#ai", "Ask AI"],
    ["#details", "Details"],
    ["#brief", "Problem"],
    ["#objectives", "Objectives"],
    ["#recommendations", "Recommendations"],
    ["#references", "References"],
    ...(item.hardware ? [["#hardware", "Hardware"] as [string, string]] : []),
    ["#documents", "Documents"],
    ["#more", "Related"],
  ];
  const selectPanel = (
    <TitleSelectAction
      proposalId={item.id}
      canChoose={item.canChoose}
      isMine={isMine}
      isHiddenFromPeers={isHiddenFromPeers}
      selectedCount={selectedCount}
      readOnly={readOnly}
      readOnlyReason={readOnlyReason}
      needsPayment={Boolean(entitlement?.needsPayment)}
      hasPaidPlan={Boolean(entitlement?.hasPaidPlan)}
      freeRemaining={entitlement?.freeRemaining ?? 0}
      hideCredits={entitlement?.hideCredits ?? 0}
      phone={phone}
    />
  );

  const guestView = readOnly && readOnlyReason === "guest";
  const freeHides = (entitlement?.freeRemaining ?? 0) + (entitlement?.hideCredits ?? 0);
  const chips = [mark.year, mark.group, department ?? mark.courseCode, mark.institute].filter(
    (v): v is string => Boolean(v),
  );
  const quickFacts = [
    ["Year", yearSpan(item.yearLabel)],
    ["Department", department],
    ["Institution", item.institution],
    ["Category", mark.category],
    ["Code", mark.code],
    ["Group", item.batch],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
  const card = `border-dash-border bg-dash-card rounded-2xl border p-4 sm:p-5 ${portalTitleSectionScrollMt}`;
  const h2 = "text-dash-foreground flex items-center gap-2 text-base font-semibold";
  const bar = <span aria-hidden className="bg-dash-accent h-4 w-1 rounded-full" />;
  const textBlock = (text: string) => (
    <ExpandableText long={text.length > 520}>
      <LinkifiedText text={text} />
    </ExpandableText>
  );
  // "1. …" / "- …" lines read better as a numbered list on a phone than as a text block.
  const listBlock = (text: string) => {
    const lines = text
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
    const marker = /^(\d{1,2}[.)]|[-•*])\s+/;
    if (lines.length < 2 || lines.filter((line) => marker.test(line)).length < lines.length - 1) return textBlock(text);
    return (
      <ol className="grid gap-2">
        {lines.map((line, i) => (
          <li key={i} className="bg-dash-muted/50 flex gap-3 rounded-xl px-3 py-2.5">
            <span className="bg-dash-accent/15 text-dash-accent mt-px inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums">
              {i + 1}
            </span>
            <span className="text-dash-foreground min-w-0 text-[15px] leading-6 break-words sm:text-sm">
              <LinkifiedText text={line.replace(marker, "")} />
            </span>
          </li>
        ))}
      </ol>
    );
  };

  const lock = item.briefLocked ?? null;
  const lockNote = (only: "objectives" | "recommendations" | "references") =>
    lock ? (
      <div className="mt-3">
        <BriefLockNote lock={lock} guest={guestView} next={`/portal/titles/${encodeURIComponent(routeId)}`} only={only} />
      </div>
    ) : null;

  return (
    <div className="w-full min-w-0 pb-8">
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem] xl:gap-12">
        <div className="min-w-0 space-y-4 sm:space-y-5">
          {/* Hero */}
          <header className="border-dash-border bg-dash-card relative overflow-hidden rounded-2xl border p-4 sm:p-6">
            <div aria-hidden className="from-dash-accent/10 pointer-events-none absolute inset-0 bg-gradient-to-br via-transparent to-transparent" />
            <div className="relative">
              <Link href={listHref} className="text-dash-muted-foreground hover:text-dash-foreground inline-flex items-center gap-1 text-xs font-semibold">
                ← All titles
              </Link>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {chips.map((chip, i) => (
                  <span
                    key={`${chip}-${i}`}
                    className={`max-w-full truncate rounded-md px-2 py-0.5 text-[11px] font-medium ${
                      i === 0 ? "bg-dash-accent/15 text-dash-accent font-semibold" : "bg-dash-muted text-dash-muted-foreground"
                    }`}
                  >
                    {chip}
                  </span>
                ))}
                {isHiddenFromPeers ? (
                  <span className="bg-dash-foreground text-dash-canvas rounded-md px-2 py-0.5 text-[11px] font-semibold">Yours · hidden</span>
                ) : isMine ? (
                  <span className="border-dash-accent text-dash-foreground rounded-md border px-2 py-px text-[11px] font-semibold">Shortlisted</span>
                ) : null}
              </div>
              <h1 className="text-dash-foreground mt-3 text-[1.35rem] leading-snug font-bold tracking-tight break-words sm:text-2xl lg:text-[1.85rem]">
                {item.title}
              </h1>
              <p className="text-dash-muted-foreground mt-2 text-xs leading-relaxed break-words">{mark.citation}</p>
              <p className="border-dash-accent/60 text-dash-muted-foreground mt-3 border-l-2 pl-3 text-[13px] leading-relaxed">{mark.note}</p>
              {shortlistedBy > 0 && !isHiddenFromPeers ? (
                <p className="bg-dash-accent/10 text-dash-foreground mt-3 rounded-lg px-3 py-2 text-[13px] leading-snug font-medium">
                  {shortlistedBy === 1 ? "1 other student has" : `${shortlistedBy} other students have`} this on their shortlist.
                  <span className="text-dash-muted-foreground font-normal"> The first to make it theirs hides it from the rest of their group.</span>
                </p>
              ) : null}
              {!readOnly && plan ? (
                <div className="border-dash-border mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 border-t pt-3 text-xs">
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      plan.mode === "paid" || plan.mode === "trial"
                        ? "bg-dash-accent/15 text-dash-foreground"
                        : "bg-dash-muted text-dash-muted-foreground"
                    }`}
                  >
                    {plan.title}
                  </span>
                  <span className="text-dash-muted-foreground break-words">
                    {selectedCount} shortlisted
                    {entitlement ? ` · ${entitlement.hiddenCount} hidden` : null}
                    {entitlement?.hasPaidPlan ? ` · ${entitlement.unlimited ? "unlimited" : entitlement.freeRemaining} free hides left` : null}
                  </span>
                </div>
              ) : null}
            </div>
          </header>

          <TitleJumpNav jumps={jumps} />

          {/* Make it yours (phone / tablet). Desktop shows it in the side column. */}
          {guestView ? null : (
            <section data-make-yours aria-label="Make this title yours" className={`${card} scroll-mt-28 xl:hidden`}>
              {selectPanel}
            </section>
          )}

          <TitleAiHelp
            titleId={item.id}
            guest={guestView}
            next={`/portal/titles/${encodeURIComponent(routeId)}`}
            isMine={isMine}
            isHidden={isHiddenFromPeers}
            canChoose={item.canChoose && !readOnly}
            freeHides={freeHides}
          />

          {quickFacts.length ? (
            <section id="details" aria-label="Details" className={card}>
              <h2 className={h2}>
                {bar}Details
              </h2>
              <dl className="border-dash-border mt-2 divide-y sm:grid sm:grid-cols-2 sm:gap-x-6 sm:divide-y-0">
                {quickFacts.map(([label, value]) => (
                  <div
                    key={label}
                    className="border-dash-border flex min-w-0 items-baseline justify-between gap-4 py-2.5 sm:border-b"
                  >
                    <dt className="text-dash-muted-foreground shrink-0 text-[13px] sm:text-xs">{label}</dt>
                    <dd className="text-dash-foreground min-w-0 text-right text-sm leading-snug font-medium break-words">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          <section id="brief" className={`${card} space-y-4`}>
            {showTemporaryBriefReplace ? <TitleBriefReplacePanel routeId={routeId} /> : null}
            <div>
              <h2 className={h2}>
                {bar}Problem statement
              </h2>
              <div className="mt-2.5">
                {textBlock(item.problemStatement ?? (item.summary ? item.summary : "No problem statement was found in the source document yet."))}
              </div>
            </div>
          </section>

          <section id="objectives" className={card}>
            <h2 className={h2}>
              {bar}Objectives
            </h2>
            <div className="bg-dash-accent/10 border-dash-accent/30 mt-3 rounded-xl border px-3.5 py-3">
              <p className="text-dash-accent text-[11px] font-bold tracking-wide uppercase">Main objective</p>
              <div className="mt-1">{textBlock(item.objectives ?? "No main objective was found in the source document yet.")}</div>
            </div>
            <p className="text-dash-muted-foreground mt-4 mb-2 text-[11px] font-bold tracking-wide uppercase">Specific objectives</p>
            {listBlock(item.specificObjectives ?? "No specific objectives were found in the source document yet.")}
            {lock?.moreObjectives ? lockNote("objectives") : null}
          </section>

          <section id="recommendations" className={card}>
            <h2 className={h2}>
              {bar}Recommendations
            </h2>
            {lock ? (
              lock.recommendations ? (
                lockNote("recommendations")
              ) : (
                <p className="text-dash-muted-foreground mt-2.5 text-sm">No recommendations section was found in the source document yet.</p>
              )
            ) : (
              <div className="mt-2.5">{listBlock(item.limitations ?? "No recommendations section was found in the source document yet.")}</div>
            )}
          </section>

          <section id="references" className={card}>
            <h2 className={h2}>
              {bar}References
            </h2>
            <p className="text-dash-muted-foreground mt-1 text-xs">Up to 5 from the source report. Open the full document for the complete list.</p>
            {lock ? (
              lock.references ? (
                lockNote("references")
              ) : (
                <p className="text-dash-muted-foreground mt-2.5 text-sm">No references were found in the source document yet.</p>
              )
            ) : (
              <div className="mt-2.5">{listBlock(item.references ?? "No references were found in the source document yet.")}</div>
            )}
          </section>

          {item.hardware ? (
            <section id="hardware" className={card}>
              <h2 className={h2}>
                {bar}Hardware
              </h2>
              <p className="text-dash-foreground mt-2.5 text-[15px] leading-7 break-words sm:text-sm sm:leading-relaxed">{item.hardware}</p>
            </section>
          ) : null}

          <section id="documents" className={card}>
            <h2 className={h2}>
              {bar}Project source file
            </h2>
            {hasSourceFile ? (
              canViewDocuments ? (
                <ul className="mt-3 grid gap-2">
                  {files.map((file) => (
                    <li key={file.id}>
                      {file.href ? (
                        <a
                          href={file.href}
                          className="border-dash-border hover:bg-dash-muted text-dash-foreground flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-sm font-semibold"
                          target="_blank"
                          rel="noreferrer"
                        >
                          <span className="min-w-0 truncate">{file.name}</span>
                          <span className="text-dash-accent shrink-0">View ↗</span>
                        </a>
                      ) : (
                        <span className="text-dash-muted-foreground text-sm">{file.name}</span>
                      )}
                    </li>
                  ))}
                  {item.sourceUrl ? (
                    <li>
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="border-dash-border hover:bg-dash-muted text-dash-foreground flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-sm font-semibold"
                      >
                        <span>
                          {/catalogue-docs/i.test(item.sourceUrl)
                            ? "Project report (PDF)"
                            : /github\.com/i.test(item.sourceUrl)
                              ? "Source repository"
                              : "Source page"}
                        </span>
                        <span className="text-dash-accent shrink-0">Open ↗</span>
                      </a>
                      <p className="text-dash-muted-foreground mt-1 text-xs">Opens in the browser for viewing. Download is discouraged.</p>
                    </li>
                  ) : null}
                </ul>
              ) : (
                <>
                  <p className="text-dash-muted-foreground mt-2 flex items-start gap-2 text-sm leading-relaxed">
                    <span aria-hidden>🔒</span>
                    <span>A source file is attached but locked. Any paid Nexis Desk plan opens it (not the starter pass), or pay once for document access.</span>
                  </p>
                  {!readOnly ? <DocumentsUnlockPanel phone={phone} /> : null}
                </>
              )
            ) : (
              <p className="text-dash-muted-foreground mt-2 text-sm">No full report or source document is stored here yet.</p>
            )}
          </section>
        </div>

        <aside
          className={`min-w-0 space-y-6 xl:sticky xl:max-h-[calc(100dvh-3.6rem)] xl:overflow-y-auto xl:pr-0.5 sm:xl:max-h-[calc(100dvh-4.25rem)] ${portalFixedHeaderAsideSticky}`}
        >
          <div data-make-yours className="border-dash-border bg-dash-card hidden scroll-mt-28 rounded-2xl border p-5 xl:block">
            {selectPanel}
          </div>
          <TitleRelated item={item} related={related} listFilters={listFilters} className="border-dash-border bg-dash-card mt-0 rounded-2xl border p-4 sm:p-5" />
        </aside>
      </div>

      <TitleMobileBar
        titleId={item.id}
        guest={guestView}
        signupHref={`/portal?auth=signup&next=${encodeURIComponent(`/portal/titles/${encodeURIComponent(routeId)}`)}`}
        owned={isHiddenFromPeers}
        canChoose={item.canChoose && !readOnly}
        freeHides={freeHides}
        feeLabel={`TSh ${EXTRA_TITLE_HIDE_FEE_TSH.toLocaleString("en-US")}`}
      />
    </div>
  );
}

function catalogueYears(list: ReviewItem[]): string {
  let start = Infinity;
  let end = -Infinity;
  for (const entry of list) {
    const match = /^(20\d{2})\/(20\d{2})$/.exec(entry.yearLabel);
    if (!match) continue;
    start = Math.min(start, Number(match[1]));
    end = Math.max(end, Number(match[2]));
  }
  if (!Number.isFinite(start)) return list.length ? "Year not recorded" : "";
  return `from ${start} to ${end}`;
}

function titleTarget(item: ReviewItem): { kind: TitleTargetKind; id: string } {
  if (item.kind === "earlier") return { kind: "earlier", id: item.id.replace(/^earlier:/, "") };
  return { kind: "proposal", id: item.id };
}

function yearSpan(label: string): string {
  const match = /^(20\d{2})\/(20\d{2})$/.exec(label);
  if (!match) return label;
  return `30 Sep ${match[1]} – 29 Sep ${match[2]}`;
}
