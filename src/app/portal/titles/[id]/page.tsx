import Link from "next/link";
import { after } from "next/server";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { NexisBrandBar } from "@/components/brand/nexis-brand-bar";
import { TitlesFrame } from "@/components/portal/cohort-title-board";
import { DocumentsUnlockPanel } from "@/components/portal/documents-unlock-panel";
import { LinkifiedText } from "@/components/portal/linkified-text";
import { ProfileForm } from "@/components/portal/profile-form";
import { SiteFooter } from "@/components/portal/site-footer";
import { TitleAiHelp } from "@/components/portal/title-ai";
import { TitleJumpNav } from "@/components/portal/title-jump-nav";
import { TitleRelated } from "@/components/portal/title-related";
import { TitleBriefReplacePanel } from "@/components/portal/title-brief-replace-panel";
import { TitleSelectAction } from "@/components/portal/title-select-panel";
import { TitleTermsGate } from "@/components/portal/title-terms-gate";
import { isTemporaryBrief } from "@/lib/portal/temporary-title-brief";
import { studyLevelLabel } from "@/lib/portal/config";
import { loadPortalState } from "@/lib/portal/data";
import { hasProjectDocumentsAccess } from "@/lib/portal/document-access";
import { claimsForTarget, publishedDocuments, type TitleTargetKind } from "@/lib/portal/title-claims";
import { recordPageVisit } from "@/lib/portal/page-visits";
import { visitSessionKeyFromCookie } from "@/lib/portal/visit-session-cookie";
import { recordTitleClick } from "@/lib/portal/title-engagement";
import { projectMark } from "@/lib/portal/project-mark";
import { loadGuestLiteratureCatalogue, loadStudentLiteratureCatalogue } from "@/lib/portal/literature-guest-cache";
import { loadReviewItemWithCatalogue, type ReviewItem } from "@/lib/portal/title-choices";
import {
  GUEST_TITLE_PREVIEW_LIMIT,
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
  const [claims, planDocumentAccess] = await Promise.all([
    target ? claimsForTarget(db, target.kind, target.id) : Promise.resolve([]),
    !guest && user
      ? hasProjectDocumentsAccess(db, {
          userId: user.id,
          deskExpiresAt: profile?.deskExpiresAt ?? null,
          isStaff: state.isStaff,
        })
      : Promise.resolve(false),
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
  const catalogueItems = guest ? prefetched.items.slice(0, GUEST_TITLE_PREVIEW_LIMIT) : review.items;
  const others = item ? [...review.mine, ...catalogueItems].filter((entry) => entry.id !== item.id) : [];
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
      mine={guest ? [] : review.mine}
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
      <article className="w-full px-4 pt-4 pb-10 sm:px-6 sm:pt-5 lg:px-8">
        {guest ? (
          <p className="border-dash-border bg-dash-card mb-6 rounded-xl border px-4 py-3 text-sm">
            Preview mode — read this brief.{" "}
            <Link href={detailNext} className="text-dash-accent font-semibold">
              Create a free account
            </Link>{" "}
            to open the full catalogue, shortlist, or open source files.
          </p>
        ) : null}
        {notice ? <p className="border-dash-border mb-6 rounded-lg border bg-emerald-500/10 px-3 py-2 text-sm">{notice}</p> : null}
        {item && target && related ? (
          <TitleDetail
            listHref={listHref}
            listFilters={listFilters}
            item={item}
            routeId={routeId}
            department={item.courseCode ? (courseName.get(item.courseCode) ?? item.courseCode) : null}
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
            isHiddenFromPeers={Boolean(item.isHiddenFromPeers)}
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
}: {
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
  const facts = [
    ["Kind", mark.group],
    ["Category", mark.category],
    ["Code", mark.code],
    ["Catalogue", mark.citation],
    ["Year", yearSpan(item.yearLabel)],
    ["Department", department],
    ["Institution", item.institution],
    ["Group", item.batch],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
  const hasSourceFile = Boolean(files.length || item.sourceUrl);
  const sectionTitle = "text-blue-600 text-sm font-semibold dark:text-blue-400";
  const jumps: [string, string][] = [
    ["#ai", "Ask AI"],
    ["#details", "Details"],
    ["#brief", "Problem & objectives"],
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

  return (
    <div className="w-full min-w-0 pb-8">
      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_22rem] xl:gap-12">
        <div className="min-w-0">
          <Link href={listHref} className="text-dash-muted-foreground hover:text-dash-foreground text-xs font-semibold">
            ← All titles
          </Link>
          <p className="text-dash-muted-foreground mt-4 text-[11px] leading-relaxed tracking-wide break-words uppercase">
            <span>{mark.year}</span>
            <span aria-hidden="true"> | </span>
            <span>{mark.group}</span>
            {mark.courseCode || department ? (
              <>
                <span aria-hidden="true"> | </span>
                <span className="lg:hidden">{mark.courseCode ?? department}</span>
                <span className="hidden lg:inline">{department ?? mark.courseCode}</span>
              </>
            ) : null}
            {mark.institute ? (
              <>
                <span aria-hidden="true"> | </span>
                <span className="break-words">{mark.institute}</span>
              </>
            ) : null}
          </p>
          <h1 className="text-dash-foreground mt-2 text-xl leading-snug font-semibold tracking-tight break-words sm:text-2xl lg:text-[1.75rem]">
            {item.title}
          </h1>
          <p className="text-dash-muted-foreground mt-2 text-xs leading-relaxed break-words">{mark.citation}</p>
          <p className="mt-2 max-w-3xl text-xs leading-relaxed text-red-700 italic dark:text-red-400">{mark.note}</p>
          {!readOnly && plan ? (
            <div className="mt-3 space-y-1.5">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    plan.mode === "trial"
                      ? "bg-sky-500/15 text-sky-800 dark:text-sky-200"
                      : plan.mode === "paid"
                        ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
                        : "bg-dash-muted text-dash-muted-foreground"
                  }`}
                >
                  {plan.title}
                </span>
                <span className="text-dash-muted-foreground break-words">
                  {selectedCount} shortlisted
                  {entitlement ? ` · ${entitlement.hiddenCount} hidden from classmates` : null}
                  {entitlement?.hasPaidPlan ? ` · ${entitlement.freeRemaining} free hides left` : null}
                </span>
              </p>
              {plan.detail ? (
                <p className="text-dash-muted-foreground max-w-2xl text-xs leading-relaxed">{plan.detail}</p>
              ) : null}
            </div>
          ) : null}

          <div data-make-yours className="mt-6 scroll-mt-28 xl:hidden">{selectPanel}</div>

          <TitleJumpNav jumps={jumps} />

          <TitleAiHelp
            titleId={item.id}
            guest={readOnly && readOnlyReason === "guest"}
            next={`/portal/titles/${encodeURIComponent(routeId)}`}
            isMine={isMine}
            isHidden={isHiddenFromPeers}
            canChoose={item.canChoose && !readOnly}
            freeHides={(entitlement?.freeRemaining ?? 0) + (entitlement?.hideCredits ?? 0)}
          />

          {facts.length ? (
            <dl id="details" className={`border-dash-border mt-8 border-t ${portalTitleSectionScrollMt}`}>
              {facts.map(([label, value]) => (
                <div key={label} className="border-dash-border grid gap-1 border-b py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-6">
                  <dt className="text-dash-muted-foreground text-xs font-semibold">{label}</dt>
                  <dd className="text-dash-foreground min-w-0 text-sm leading-relaxed break-words">{value}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          <section id="brief" className={`mt-10 space-y-5 ${portalTitleSectionScrollMt}`}>
            {showTemporaryBriefReplace ? <TitleBriefReplacePanel routeId={routeId} /> : null}
            <div>
              <h2 className={sectionTitle}>Problem statement</h2>
              <p className="text-dash-foreground mt-2 text-sm leading-relaxed break-words whitespace-pre-wrap">
                <LinkifiedText
                  text={
                    item.problemStatement ??
                    (item.summary ? item.summary : "No problem statement was found in the source document yet.")
                  }
                />
              </p>
            </div>
            <div>
              <h2 className={sectionTitle}>Main objective</h2>
              <p className="text-dash-foreground mt-2 text-sm leading-relaxed break-words whitespace-pre-wrap">
                <LinkifiedText text={item.objectives ?? "No main objective was found in the source document yet."} />
              </p>
            </div>
            <div>
              <h2 className={sectionTitle}>Specific objectives</h2>
              <p className="text-dash-foreground mt-2 text-sm leading-relaxed break-words whitespace-pre-wrap">
                <LinkifiedText
                  text={item.specificObjectives ?? "No specific objectives were found in the source document yet."}
                />
              </p>
            </div>
          </section>

          <section id="recommendations" className={`mt-10 ${portalTitleSectionScrollMt}`}>
            <h2 className={sectionTitle}>Recommendations</h2>
            <p className="text-dash-foreground mt-2 text-sm leading-relaxed break-words whitespace-pre-wrap">
              <LinkifiedText
                text={
                  item.limitations ??
                  "No recommendations section was found in the source document yet."
                }
              />
            </p>
          </section>

          <section id="references" className={`mt-10 ${portalTitleSectionScrollMt}`}>
            <h2 className={sectionTitle}>References</h2>
            <p className="text-dash-muted-foreground mt-1 text-xs">Up to 5 from the source report. Open the full document for the complete list.</p>
            <p className="text-dash-foreground mt-2 text-sm leading-relaxed break-words whitespace-pre-wrap">
              <LinkifiedText
                text={
                  item.references ??
                  "No references were found in the source document yet."
                }
              />
            </p>
          </section>

          {item.hardware ? (
            <section id="hardware" className={`mt-10 ${portalTitleSectionScrollMt}`}>
              <h2 className={sectionTitle}>Hardware</h2>
              <p className="text-dash-foreground mt-2 text-sm leading-relaxed break-words">{item.hardware}</p>
            </section>
          ) : null}

          <section id="documents" className={`mt-10 ${portalTitleSectionScrollMt}`}>
            <h2 className={sectionTitle}>Project source file</h2>
            {hasSourceFile ? (
              canViewDocuments ? (
                <ul className="mt-3 space-y-2">
                  {files.map((file) => (
                    <li key={file.id}>
                      {file.href ? (
                        <a
                          href={file.href}
                          className="text-dash-accent text-sm font-semibold"
                          target="_blank"
                          rel="noreferrer"
                        >
                          View {file.name}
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
                        className="text-dash-accent text-sm font-semibold"
                      >
                        {/catalogue-docs/i.test(item.sourceUrl)
                          ? "View project report (PDF)"
                          : /github\.com/i.test(item.sourceUrl)
                            ? "Open source repository"
                            : "Open source page"}
                      </a>
                      <p className="text-dash-muted-foreground mt-0.5 text-xs">
                        Opens in the browser for viewing. Download is discouraged.
                      </p>
                    </li>
                  ) : null}
                </ul>
              ) : (
                <>
                  <p className="text-dash-muted-foreground mt-2 text-sm">
                    A source file is attached, but it stays locked until payment. Active Nexis Desk plans unlock viewing;
                    or pay once for project documents access.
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
          className={`min-w-0 space-y-8 xl:sticky xl:max-h-[calc(100dvh-3.6rem)] xl:overflow-y-auto xl:pr-0.5 sm:xl:max-h-[calc(100dvh-4.25rem)] ${portalFixedHeaderAsideSticky}`}
        >
          <div data-make-yours className="hidden scroll-mt-28 xl:block">{selectPanel}</div>
          <TitleRelated item={item} related={related} listFilters={listFilters} className="mt-0" />
        </aside>
      </div>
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
