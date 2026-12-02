"use client";

import {
  createContext,
  Suspense,
  startTransition,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { portalSignOutAction } from "@/app/portal/auth-actions";
import { LinkifiedText } from "@/components/portal/linkified-text";
import { PortalNavLinks } from "@/components/portal/portal-nav";
import { PlanModeChip } from "@/components/portal/plan-mode-chip";
import { SiteFooter } from "@/components/portal/site-footer";
import { TitleAiSearch } from "@/components/portal/title-ai";
import { TitleRules } from "@/components/portal/title-terms-gate";
import type { Course } from "@/lib/portal/data";
import { isTanzanianCatalogueTitle, projectMark } from "@/lib/portal/project-mark";
import { titleCohortFromText, titleCohortKey } from "@/lib/portal/title-cohort";
import type { ReviewItem } from "@/lib/portal/title-choices";
import { STARTER_PASS_DAYS, STARTER_PASS_TSH, SUBSCRIPTION_MONTH_TSH } from "@/lib/portal/config";
import { hasActiveDeskPlan, MAX_TITLE_CHOICES, TITLE_LIST_PAGE_SIZE } from "@/lib/portal/title-limits";

/** TZ / earlier literature → FYP; outsourced foreign lists → New project title. */
function isFinalYearCatalogueItem(item: ReviewItem): boolean {
  if (item.kind === "earlier") return true;
  return isTanzanianCatalogueTitle({
    institution: item.institution,
    batch: item.batch,
    source: item.source,
  });
}
import {
  EMPTY_TITLE_LIST_FILTERS,
  parseTitleListFilters,
  pushTitleListFilters,
  TITLE_FILTER_ALL,
  TITLE_FILTER_NONE,
  titleDetailHref,
  titleMatchesKeywordSearch,
  type TitleListFilters,
} from "@/lib/portal/title-list-filters";

const LINE =
  "border-dash-foreground/30 text-dash-foreground placeholder:text-dash-muted-foreground w-full border-0 border-b bg-transparent px-0 py-2 text-sm outline-none focus:border-dash-accent";

type FrameValue = {
  items: ReviewItem[];
  mine: ReviewItem[];
  courseName: Map<string, string>;
  studentYear: string | null;
  readOnly: boolean;
  order: Map<string, number> | null;
  setOrder: (order: Map<string, number>) => void;
  filtering: boolean;
  matched: ReviewItem[];
  ordered: ReviewItem[];
  groups: [string, ReviewItem[]][];
  completedCount: number;
  proposalCount: number;
  listFilters: TitleListFilters;
  guest: boolean;
};

const FrameContext = createContext<FrameValue | null>(null);

export function useTitlesFrame(): FrameValue {
  const value = useContext(FrameContext);
  if (!value) throw new Error("Titles frame is missing.");
  return value;
}

export function CohortTitleBoard(props: {
  items: ReviewItem[];
  mine: ReviewItem[];
  courses: Course[];
  studentYear: string | null;
  acceptedOn?: string | null;
  readOnly: boolean;
  guest?: boolean;
  /** Full catalogue size when `items` is a guest preview slice. */
  guestTotalCount?: number;
  /** Signed-in without a plan or pass: `items` is a preview slice of this many titles. */
  freePreviewTotal?: number;
  viewer?: { name: string; detail: string | null; homeHref: string | null } | null;
  hasWorkspace?: boolean;
  hasProgress?: boolean;
  deskExpiresAt?: string | null;
  deskPlan?: string | null;
}) {
  return (
    <TitlesFrame {...props} catalogueTools>
      <TitlesMainPanel />
    </TitlesFrame>
  );
}

export function TitlesFrame(props: Parameters<typeof TitlesFrameBody>[0]) {
  return (
    <Suspense fallback={<main className="bg-dash-canvas min-h-screen" aria-busy="true" />}>
      <TitlesFrameBody {...props} />
    </Suspense>
  );
}

function TitlesFrameBody({
  items,
  mine,
  courses,
  studentYear,
  acceptedOn,
  readOnly,
  guest = false,
  guestTotalCount,
  freePreviewTotal,
  viewer,
  hasWorkspace = false,
  hasProgress = false,
  deskExpiresAt = null,
  deskPlan = null,
  catalogueTools = false,
  siteSummary,
  children,
}: {
  items: ReviewItem[];
  mine: ReviewItem[];
  courses: Course[];
  studentYear: string | null;
  acceptedOn?: string | null;
  readOnly: boolean;
  guest?: boolean;
  guestTotalCount?: number;
  freePreviewTotal?: number;
  viewer?: { name: string; detail: string | null; homeHref: string | null } | null;
  hasWorkspace?: boolean;
  hasProgress?: boolean;
  deskExpiresAt?: string | null;
  deskPlan?: string | null;
  /** Year / department / institution filters at the top of the titles side nav. */
  catalogueTools?: boolean;
  /** Header count + year range when `items` is left empty to keep the page light (title page). */
  siteSummary?: { count: number; years: string };
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const onListPage = pathname === "/portal/titles";
  const urlFilters = onListPage ? parseTitleListFilters(searchParams) : EMPTY_TITLE_LIST_FILTERS;
  const [order, setOrder] = useState<Map<string, number> | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const [isLg, setIsLg] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    queueMicrotask(() => setOrder(shuffle(items.map((item) => item.id))));
  }, [items]);
  const year = onListPage ? urlFilters.year : TITLE_FILTER_ALL;
  const institution = onListPage ? urlFilters.institution : TITLE_FILTER_ALL;
  const department = onListPage ? urlFilters.department : TITLE_FILTER_ALL;
  const level = onListPage ? urlFilters.level : TITLE_FILTER_ALL;
  const q = onListPage ? urlFilters.q : "";
  const listFilters = onListPage ? urlFilters : parseTitleListFilters(searchParams);
  const [searchDraft, setSearchDraft] = useState(q);
  useEffect(() => {
    setSearchDraft(q);
  }, [q]);

  const setYear = (value: string) => {
    if (!onListPage) return;
    pushTitleListFilters(router, pathname, { ...urlFilters, year: value });
  };
  const setInstitution = (value: string) => {
    if (!onListPage) return;
    pushTitleListFilters(router, pathname, { ...urlFilters, institution: value });
  };
  const setDepartment = (value: string) => {
    if (!onListPage) return;
    pushTitleListFilters(router, pathname, { ...urlFilters, department: value });
  };
  const setLevel = (value: string) => {
    if (!onListPage) return;
    pushTitleListFilters(router, pathname, { ...urlFilters, level: value });
  };
  const commitSearch = (value: string) => {
    if (!onListPage) return;
    const next = value.trim().replace(/\s+/g, " ").slice(0, 120);
    if (next === urlFilters.q) return;
    pushTitleListFilters(router, pathname, { ...urlFilters, q: next });
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const apply = () => setIsLg(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);
  useEffect(() => {
    if (!accountOpen) return;
    const close = (event: MouseEvent) => {
      if (!accountRef.current?.contains(event.target as Node)) setAccountOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAccountOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [accountOpen]);

  const sidebarVisible = isLg || drawer;

  const courseName = useMemo(() => new Map(courses.map((course) => [course.code, course.name])), [courses]);
  const years = unique(items.map((item) => item.yearLabel));
  const institutions = unique(items.map((item) => item.institution));
  const departments = unique(items.map((item) => item.courseCode));
  const levelOptions = (() => {
    const byKey = new Map<string, string>();
    for (const item of items) {
      const cohort = titleCohortFromText(item.batch, item.source);
      if (cohort) byKey.set(cohort.key, cohort.label);
    }
    return [...byKey.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([value, label]) => ({ value, label }));
  })();
  const missingInstitution = items.some((item) => !item.institution);
  const slotsLeft = MAX_TITLE_CHOICES - mine.length;
  const filtering =
    year !== TITLE_FILTER_ALL ||
    institution !== TITLE_FILTER_ALL ||
    department !== TITLE_FILTER_ALL ||
    level !== TITLE_FILTER_ALL ||
    Boolean(q);

  const matched = items.filter((item) => {
    if (year !== TITLE_FILTER_ALL && item.yearLabel !== year) return false;
    if (department !== TITLE_FILTER_ALL && item.courseCode !== department) return false;
    if (
      institution === TITLE_FILTER_NONE
        ? Boolean(item.institution)
        : institution !== TITLE_FILTER_ALL && item.institution !== institution
    )
      return false;
    if (level !== TITLE_FILTER_ALL) {
      const itemLevel = titleCohortKey(item.batch, item.source);
      if (itemLevel !== level) return false;
    }
    if (q && !titleMatchesKeywordSearch(item, q)) return false;
    return true;
  });

  const ordered = order ? [...matched].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)) : [];
  // Keep year sections when filtering, but honor shuffle order inside each year.
  const groups = filtering
    ? groupByYear(matched).map(([label, group]): [string, ReviewItem[]] => [
        label,
        order
          ? [...group].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
          : group,
      ])
    : [];
  const siteYears = siteSummary?.years ?? yearFromTo(items);
  const completedCount = matched.filter((item) => isFinalYearCatalogueItem(item)).length;
  const proposalCount = matched.filter((item) => !isFinalYearCatalogueItem(item)).length;

  function clearFilters() {
    if (!onListPage) return;
    router.replace("/portal/titles", { scroll: false });
  }

  const field =
    "w-full border-0 border-b border-white/25 bg-transparent px-0 py-2 text-sm text-white outline-none placeholder:text-white/40 focus:border-dash-accent";
  const labelTone = "text-white/55";

  /** Titles page side nav: Filter → Selected titles → (portal links follow in PortalNavLinks). */
  const catalogueTop = catalogueTools ? (
    <div className="border-white/10 space-y-5 border-t pt-5">
      <section>
        <div className="mb-3 flex items-baseline justify-between gap-3 px-3">
          <h2 className="text-sm font-semibold text-white">Filter by</h2>
          {filtering ? (
            <button type="button" onClick={clearFilters} className="text-xs font-semibold text-white underline">
              Clear
            </button>
          ) : null}
        </div>
        <div className="space-y-3 px-3">
          <label className="block">
            <span className={`mb-1 block text-[11px] font-semibold tracking-wide uppercase ${labelTone}`}>Search</span>
            <input
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitSearch(searchDraft);
                }
              }}
              onBlur={() => commitSearch(searchDraft)}
              placeholder="Keywords in title or brief…"
              className={field}
              aria-label="Search titles by keyword"
            />
          </label>
          <Filter
            label="Year"
            value={year}
            onChange={setYear}
            fieldClass={field}
            labelClass={labelTone}
            options={[
              { value: TITLE_FILTER_ALL, label: "All years" },
              ...years.map((value) => ({
                value,
                label: `${yearSpan(value)}${studentYear && value < studentYear ? " · before your year" : ""}`,
              })),
            ]}
          />
          <Filter
            label="Department"
            value={department}
            onChange={setDepartment}
            fieldClass={field}
            labelClass={labelTone}
            options={[
              { value: TITLE_FILTER_ALL, label: "All departments" },
              ...departments.map((code) => ({ value: code, label: courseName.get(code) ?? code })),
            ]}
          />
          <Filter
            label="Institution"
            value={institution}
            onChange={setInstitution}
            fieldClass={field}
            labelClass={labelTone}
            options={[
              { value: TITLE_FILTER_ALL, label: "All institutions" },
              ...(missingInstitution ? [{ value: TITLE_FILTER_NONE, label: "Not recorded" }] : []),
              ...institutions.map((value) => ({ value, label: value })),
            ]}
          />
          <Filter
            label="Level"
            value={level}
            onChange={setLevel}
            fieldClass={field}
            labelClass={labelTone}
            options={[
              { value: TITLE_FILTER_ALL, label: "All levels" },
              ...levelOptions,
            ]}
          />
        </div>
      </section>

      {!readOnly ? (
        <section className="px-3">
          <h2 className="text-sm font-semibold text-white">Titles selected</h2>
          {mine.length ? (
            <ul className="mt-3 space-y-2">
              {mine.map((item) => (
                <li key={item.id}>
                  <Link
                    href={titleDetailHref(item.id, listFilters)}
                    className="text-sm leading-snug font-medium text-white hover:underline"
                  >
                    {item.title}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-white/60">None selected yet.</p>
          )}
        </section>
      ) : null}
    </div>
  ) : null;

  const policyOpen = onListPage && searchParams.get("view") === "policy";
  const catalogueExtras = catalogueTools ? (
    <div className="border-white/10 border-t pt-5">
      <Link
        href="/portal/titles?view=policy"
        prefetch
        aria-current={policyOpen ? "page" : undefined}
        onClick={() => setDrawer(false)}
        className={`mx-3 block rounded-lg px-3 py-2 text-sm font-medium ${
          policyOpen ? "bg-white/15 text-white" : "text-white/75 hover:bg-white/10 hover:text-white"
        }`}
      >
        Policy and rules
      </Link>
    </div>
  ) : null;

  /** Guests see a preview slice in the list; headline always shows full catalogue size. */
  const siteTitleCount = siteSummary?.count ?? (guest && guestTotalCount != null ? guestTotalCount : items.length);

  const titleBand = (
    <div className="flex min-h-[3.6rem] flex-nowrap items-center gap-x-2 px-3 py-2 sm:h-[4.25rem] sm:gap-4 sm:px-6 sm:py-0">
      <button
        type="button"
        className="hover:bg-dash-muted focus-visible:ring-dash-accent inline-flex shrink-0 rounded-lg p-2 focus-visible:ring-2 focus-visible:outline-none lg:hidden"
        aria-expanded={drawer}
        aria-controls="portal-side-nav"
        aria-label={drawer ? "Hide sidebar" : "Show sidebar"}
        onClick={() => setDrawer((open) => !open)}
      >
        {drawer ? <SidebarCloseIcon /> : <SidebarOpenIcon />}
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-dash-foreground flex flex-wrap items-baseline gap-x-2">
          <span className="text-base font-semibold tracking-tight tabular-nums sm:text-xl">
            {siteTitleCount.toLocaleString("en-TZ")}
          </span>
          <span className="text-dash-muted-foreground text-[11px] sm:text-sm">titles on this site</span>
        </p>
        <p className="text-dash-muted-foreground mt-0.5 max-w-xl truncate text-[10px] leading-relaxed sm:text-xs">
          {siteYears.startsWith("from ") ? `These are project titles collected ${siteYears}.` : "These are project titles collected for this site."}
        </p>
      </div>
      <div className="border-dash-border ml-auto flex shrink-0 flex-wrap items-center justify-end gap-0.5 border-l pl-2 sm:gap-1 sm:pl-3">
        {!readOnly ? <PlanModeChip deskExpiresAt={deskExpiresAt} deskPlan={deskPlan} compact /> : null}
        {viewer?.homeHref ? (
          <Link href={viewer.homeHref} className="text-dash-muted-foreground hover:bg-dash-muted hover:text-dash-foreground inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold sm:px-2.5">
            <HomeIcon />
            <span className="hidden sm:inline">Home</span>
          </Link>
        ) : null}
        <div ref={accountRef} className="relative">
          <button
            type="button"
            className="text-dash-foreground hover:bg-dash-muted inline-flex items-center gap-2 rounded-lg py-1 pr-1.5 pl-1 sm:pr-2"
            aria-expanded={accountOpen}
            aria-label="Account"
            onClick={() => setAccountOpen((open) => !open)}
          >
            <span className="bg-dash-foreground text-dash-canvas inline-flex h-8 w-8 items-center justify-center rounded-full">
              <AccountIcon />
            </span>
            <span className="hidden max-w-[6rem] truncate text-xs font-medium sm:inline sm:max-w-[11rem]">{viewer?.name ?? "Account"}</span>
          </button>
          {accountOpen ? (
            <div className="bg-dash-card text-dash-foreground border-dash-border absolute top-full right-0 z-20 mt-2 w-64 rounded-lg border p-3 shadow-sm">
              <p className="text-sm font-semibold">{viewer?.name ?? "Account"}</p>
              {viewer?.detail ? <p className="text-dash-muted-foreground mt-1 text-xs leading-relaxed">{viewer.detail}</p> : null}
              {!readOnly ? (
                <p className="text-dash-muted-foreground mt-2 text-xs">
                  {mine.length} shortlisted · {mine.filter((t) => t.isHiddenFromPeers).length} hidden from classmates.
                  {slotsLeft ? " Select free; hide when you need conflict protection." : " Shortlist limit reached."}
                </p>
              ) : (
                <p className="text-dash-muted-foreground mt-2 text-xs">
                  {guest ? "Preview only — sign in to shortlist." : "You can read every title."}
                </p>
              )}
              {acceptedOn ? <p className="text-dash-muted-foreground mt-1 text-xs">Rules accepted {acceptedOn}</p> : null}
              {!readOnly ? (
                <Link href="/portal/home?tab=projects" className="text-dash-accent mt-3 inline-block text-xs font-semibold">
                  Selected titles
                </Link>
              ) : guest ? (
                <Link href="/portal?auth=signin" className="text-dash-accent mt-3 inline-block text-xs font-semibold">
                  Sign in to use →
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>
        {guest ? (
          <>
            <Link
              href="/portal?auth=signin&next=/portal/titles"
              className="text-dash-foreground hover:bg-dash-muted hidden items-center rounded-lg px-2.5 py-1.5 text-xs font-semibold sm:inline-flex"
            >
              Sign in
            </Link>
            <Link
              href="/portal?auth=signup&next=/portal/titles"
              className="bg-dash-accent inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-95"
            >
              <span className="sm:hidden">Join free</span>
              <span className="hidden sm:inline">Create free account</span>
            </Link>
          </>
        ) : (
          <form action={portalSignOutAction}>
            <button
              type="submit"
              className="text-dash-muted-foreground hover:bg-dash-muted hover:text-dash-foreground inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
            >
              <LogoutIcon />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );

  const frame: FrameValue = {
    items,
    mine,
    courseName,
    studentYear,
    readOnly,
    order,
    setOrder,
    filtering,
    matched,
    ordered,
    groups,
    completedCount,
    proposalCount,
    listFilters,
    guest,
  };

  return (
    <FrameContext.Provider value={frame}>
    <div className="bg-dash-canvas text-dash-foreground min-h-screen overflow-x-clip">
      <button
        type="button"
        aria-label="Close menu"
        className={`fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden ${drawer ? "" : "hidden"}`}
        onClick={() => setDrawer(false)}
      />

      <aside
        id="portal-side-nav"
        aria-hidden={sidebarVisible ? undefined : true}
        inert={!sidebarVisible ? true : undefined}
        className={`bg-dash-sidebar fixed inset-y-0 left-0 z-50 flex w-[17rem] -translate-x-full flex-col overflow-y-auto pb-5 shadow-xl transition-transform duration-200 ease-out motion-reduce:transition-none lg:translate-x-0 ${drawer ? "max-lg:translate-x-0" : "max-lg:pointer-events-none"}`}
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("a")) setDrawer(false);
        }}
      >
        <Suspense fallback={<div className="px-3 text-sm text-white/60">Loading…</div>}>
          <PortalNavLinks
            hasWorkspace={hasWorkspace}
            hasProgress={hasProgress}
            hasPaidDesk={!guest && hasActiveDeskPlan(deskExpiresAt)}
            onSide
            showSignOut={!guest}
            topExtras={catalogueTop}
            extras={catalogueExtras}
          />
        </Suspense>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-col lg:pl-[17rem]">
        <header
          className={`border-dash-border bg-dash-card/95 supports-[backdrop-filter]:bg-dash-card/80 fixed top-0 right-0 left-0 z-30 border-b backdrop-blur-md transition-shadow duration-300 lg:left-[17rem] ${
            scrolled ? "shadow-[0_8px_24px_-16px_rgba(15,23,42,0.55)]" : ""
          }`}
        >
          {titleBand}
          <span
            aria-hidden
            className={`bg-dash-accent pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-left transition-transform duration-500 ${scrolled ? "scale-x-100" : "scale-x-0"}`}
          />
        </header>
        <div className="h-[3.6rem] shrink-0 sm:h-[4.25rem]" aria-hidden />

        <div className="min-w-0 flex-1 overflow-visible">
          {guest && catalogueTools ? (
            <div className="px-3 pt-4 sm:px-6 lg:px-8">
              <GuestTitlesBanner shown={items.length} total={guestTotalCount ?? items.length} />
            </div>
          ) : null}
          {!guest && catalogueTools && freePreviewTotal != null && freePreviewTotal > items.length ? (
            <div className="px-3 pt-4 sm:px-6 lg:px-8">
              <GuestTitlesBanner shown={items.length} total={freePreviewTotal} free />
            </div>
          ) : null}
          {children}
          {guest && catalogueTools && guestTotalCount != null && guestTotalCount > items.length ? (
            <GuestUnlockCard shown={items.length} total={guestTotalCount} />
          ) : null}
          {!guest && catalogueTools && freePreviewTotal != null && freePreviewTotal > items.length ? (
            <GuestUnlockCard shown={items.length} total={freePreviewTotal} free />
          ) : null}
        </div>
        <SiteFooter className="lg:pl-0" />
      </div>
    </div>
    </FrameContext.Provider>
  );
}

function TitlesMainPanel() {
  const searchParams = useSearchParams();
  if (searchParams.get("view") === "policy") {
    return <TitlePolicyPanel />;
  }
  return <TitleCatalogue />;
}

function TitlePolicyPanel() {
  return (
    <div className="mx-auto w-full max-w-5xl px-3 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="mb-6 flex justify-end">
        <Link
          href="/portal/titles"
          className="text-dash-muted-foreground hover:text-dash-accent text-sm font-semibold transition-colors"
        >
          ← Back to titles
        </Link>
      </div>
      <TitleRules />
    </div>
  );
}

function takeGroupedPage(groups: [string, ReviewItem[]][], limit: number): [string, ReviewItem[]][] {
  let left = limit;
  const out: [string, ReviewItem[]][] = [];
  for (const [label, group] of groups) {
    if (left <= 0) break;
    const slice = group.slice(0, left);
    if (slice.length) out.push([label, slice]);
    left -= slice.length;
  }
  return out;
}

function TitleCatalogue() {
  const {
    courseName,
    studentYear,
    order,
    setOrder,
    filtering,
    matched,
    ordered,
    groups,
    completedCount,
    proposalCount,
    listFilters,
    guest,
    items,
  } = useTitlesFrame();
  const openIds = useMemo(() => (guest ? new Set(items.map((item) => item.id)) : null), [guest, items]);
  const pathname = usePathname();
  const router = useRouter();
  const [showEarlier, setShowEarlier] = useState(true);
  const [showStudy, setShowStudy] = useState(true);
  const [visibleCount, setVisibleCount] = useState(TITLE_LIST_PAGE_SIZE);
  const [searchDraft, setSearchDraft] = useState(listFilters.q);
  useEffect(() => {
    setSearchDraft(listFilters.q);
  }, [listFilters.q]);

  const visible = (item: ReviewItem) => (isFinalYearCatalogueItem(item) ? showEarlier : showStudy);
  const visibleMatched = matched.filter(visible);
  const visibleOrdered = ordered.filter(visible);
  const visibleGroups = groups
    .map(([label, group]): [string, ReviewItem[]] => [label, group.filter(visible)])
    .filter(([, group]) => group.length > 0);

  // Reset the paint window when filters / shuffle / category toggles change.
  useEffect(() => {
    setVisibleCount(TITLE_LIST_PAGE_SIZE);
  }, [listFilters.year, listFilters.department, listFilters.institution, listFilters.level, listFilters.q, order, showEarlier, showStudy]);

  const totalVisible = visibleMatched.length;
  const hasMore = totalVisible > visibleCount;
  const pagedOrdered = visibleOrdered.slice(0, visibleCount);
  const pagedGroups = takeGroupedPage(visibleGroups, visibleCount);

  const list =
    matched.length === 0 ? (
      <p className="text-dash-muted-foreground py-8 text-sm">Nothing matches. Clear the filters to see every title.</p>
    ) : !showEarlier && !showStudy ? (
      <p className="text-dash-muted-foreground py-8 text-sm">Both categories are hidden. Use the eye icons above to show them again.</p>
    ) : visibleMatched.length === 0 ? (
      <p className="text-dash-muted-foreground py-8 text-sm">Nothing to show in the categories you left visible.</p>
    ) : !filtering && !order ? (
      <p className="text-dash-muted-foreground py-8 text-sm">Mixing the titles.</p>
    ) : filtering ? (
      <div>
        {pagedGroups.map(([label, group]) => (
          <section key={label} className="mt-8 first:mt-0">
            <h2 className="text-dash-foreground flex items-baseline justify-between gap-4 border-b border-dash-border pb-2 text-sm font-semibold">
              <span>
                {yearSpan(label)}
                {studentYear && label < studentYear ? <span className="text-dash-muted-foreground ml-3 font-normal">Before your year</span> : null}
              </span>
              <span className="text-dash-muted-foreground tabular-nums">{group.length}</span>
            </h2>
            <ul>
              {group.map((item) => (
                <TitleRow key={item.id} item={item} courseName={courseName} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    ) : (
      <ul>
        {pagedOrdered.map((item) => (
          <TitleRow key={item.id} item={item} courseName={courseName} />
        ))}
      </ul>
    );

  return (
    <>
      <div className="mx-3 mt-4 mb-4 sm:mx-8 sm:mt-5 sm:mb-5">
        <TitleAiSearch guest={guest} listFilters={listFilters} openIds={openIds} />
        <form
          className="border-dash-border bg-dash-card mb-3 flex gap-2 rounded-lg border px-3 py-2.5 sm:px-4"
          onSubmit={(e) => {
            e.preventDefault();
            const next = searchDraft.trim().replace(/\s+/g, " ").slice(0, 120);
            pushTitleListFilters(router, pathname, { ...listFilters, q: next });
          }}
        >
          <input
            type="search"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="Search titles by keyword…"
            className={`${LINE} flex-1 border-0 py-1.5`}
            aria-label="Search titles by keyword"
          />
          <button type="submit" className="bg-dash-accent shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold text-white">
            Search
          </button>
          {listFilters.q ? (
            <button
              type="button"
              onClick={() => {
                setSearchDraft("");
                pushTitleListFilters(router, pathname, { ...listFilters, q: "" });
              }}
              className="text-dash-muted-foreground hover:text-dash-foreground shrink-0 rounded-lg px-2 py-1.5 text-xs font-semibold"
            >
              Clear
            </button>
          ) : null}
        </form>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-dash-muted-foreground mr-1 text-xs font-semibold">Show</span>
          <CategoryToggle
            count={completedCount}
            label="Final year projects"
            detail="Titles from Tanzanian institutes (DIT and other local programmes)."
            visible={showEarlier}
            onToggle={() => setShowEarlier((v) => !v)}
          />
          <CategoryToggle
            count={proposalCount}
            label="New project titles"
            detail="Ideas from global sources and open repositories. Adapt them to your course."
            visible={showStudy}
            onToggle={() => setShowStudy((v) => !v)}
          />
          <button
            type="button"
            onClick={() => setOrder(shuffle(matched.map((item) => item.id)))}
            className="border-dash-border text-dash-foreground hover:bg-dash-muted ml-auto inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold"
          >
            <ShuffleIcon /> Shuffle
          </button>
        </div>
        <p className="text-dash-muted-foreground mt-3 text-xs leading-relaxed">
          Every title is a starting point. Study the gap, then change the project before you submit it.
        </p>
        {filtering ? (
          <p className="text-dash-muted-foreground mt-2 text-xs leading-relaxed">
            Filter match: <span className="text-dash-foreground font-semibold tabular-nums">{matched.length}</span>
            {" · "}
            <span className="tabular-nums">{completedCount}</span> final year
            {" · "}
            <span className="tabular-nums">{proposalCount}</span> new titles
            {!showStudy ? (
              <span className="text-amber-700 dark:text-amber-300"> — new project titles are hidden (use the eye icon).</span>
            ) : null}
            {!showEarlier ? (
              <span className="text-amber-700 dark:text-amber-300"> — final year projects are hidden (use the eye icon).</span>
            ) : null}
          </p>
        ) : null}
      </div>
      <div className="px-3 pb-6 sm:px-8">
        {list}
        {hasMore ? (
          <div className="mt-8 flex flex-col items-center gap-2 border-t border-dash-border pt-6">
            <p className="text-dash-muted-foreground text-xs tabular-nums">
              Showing {Math.min(visibleCount, totalVisible)} of {totalVisible}
            </p>
            <button
              type="button"
              onClick={() =>
                startTransition(() => {
                  setVisibleCount((n) => n + TITLE_LIST_PAGE_SIZE);
                })
              }
              className="bg-dash-accent inline-flex items-center justify-center rounded-lg px-5 py-2.5 text-sm font-semibold text-white"
            >
              Load more
            </button>
          </div>
        ) : totalVisible > TITLE_LIST_PAGE_SIZE ? (
          <p className="text-dash-muted-foreground mt-6 text-center text-xs tabular-nums">
            Showing all {totalVisible} titles
          </p>
        ) : null}
      </div>
    </>
  );
}

/** Pill switch: tap to show or hide one category. Count = titles matching the current filters. */
function CategoryToggle({
  count,
  label,
  detail,
  visible,
  onToggle,
}: {
  count: number;
  label: string;
  detail: string;
  visible: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={visible}
      title={`${detail} Tap to ${visible ? "hide" : "show"}.`}
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
        visible
          ? "border-dash-accent bg-dash-accent/15 text-dash-foreground"
          : "border-dash-border text-dash-muted-foreground hover:bg-dash-muted"
      }`}
    >
      {visible ? <CheckSmallIcon /> : <EyeOffIcon />}
      <span className={visible ? "" : "line-through decoration-1"}>{label}</span>
      <span className={`rounded-full px-1.5 py-px text-[11px] tabular-nums ${visible ? "bg-dash-accent/25 text-dash-foreground" : "bg-dash-muted"}`}>
        {count}
      </span>
    </button>
  );
}

function CheckSmallIcon() {
  return (
    <svg className="text-dash-accent h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function ShuffleIcon() {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228L3 3m13.5 13.5L21 21m-4.5-4.5L21 21"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="M9.88 9.88a3 3 0 104.24 4.24" />
    </svg>
  );
}

function SidebarCloseIcon() {
  return (
    <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M18.75 19.5l-7.5-7.5 7.5-7.5m-6 15L5.25 12l7.5-7.5" />
    </svg>
  );
}

function SidebarOpenIcon() {
  return (
    <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
    </svg>
  );
}

function Filter({
  label,
  value,
  onChange,
  options,
  fieldClass = LINE,
  labelClass = "text-dash-muted-foreground",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  fieldClass?: string;
  labelClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ top?: number; bottom?: number; left: number; width: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const current = options.find((option) => option.value === value)?.label ?? value;

  useEffect(() => {
    if (!open) return;
    const placeCard = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(Math.max(rect.width, 220), window.innerWidth - 16);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      const spaceBelow = window.innerHeight - rect.bottom;
      if (spaceBelow < 220 && rect.top > spaceBelow) {
        setPlace({ bottom: window.innerHeight - rect.top + 8, left, width });
      } else {
        setPlace({ top: rect.bottom + 8, left, width });
      }
    };
    placeCard();
    const close = (event: MouseEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest("[data-filter-card]")) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("resize", placeCard);
    window.addEventListener("scroll", placeCard, true);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", placeCard);
      window.removeEventListener("scroll", placeCard, true);
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef}>
      <span className={`${labelClass} font-mono text-[11px] tracking-[0.14em] uppercase`}>{label}</span>
      <button
        ref={buttonRef}
        type="button"
        className={`${fieldClass} flex items-center justify-between gap-3 text-left`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((next) => !next)}
      >
        <span className="truncate">{current}</span>
        <svg className="h-4 w-4 shrink-0 opacity-70" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
        </svg>
      </button>
      {open && place
        ? createPortal(
            <div
              data-filter-card
              role="listbox"
              aria-label={label}
              style={{ position: "fixed", top: place.top, bottom: place.bottom, left: place.left, width: place.width, zIndex: 70 }}
              className="bg-dash-card text-dash-foreground border-dash-border max-h-64 overflow-y-auto rounded-lg border shadow-lg"
            >
              {options.map((option) => {
                const selected = option.value === value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`hover:bg-dash-muted block w-full border-b border-dash-border px-3 py-2 text-left text-sm break-words last:border-b-0 ${selected ? "bg-dash-muted font-medium" : ""}`}
                    onClick={() => {
                      onChange(option.value);
                      setOpen(false);
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function AccountIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 7.5a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.5 19.25a7.5 7.5 0 0115 0" />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 8.25V6A2.25 2.25 0 0013.5 3.75h-6A2.25 2.25 0 005.25 6v12A2.25 2.25 0 007.5 20.25h6A2.25 2.25 0 0015.75 18v-2.25M18 12H9m0 0l2.25-2.25M9 12l2.25 2.25" />
    </svg>
  );
}

const GUEST_PERKS = [
  "Open every title for your course",
  "Read full write-ups with the starter pass",
  "Shortlist and keep a title yours",
  "Hide it so classmates can't pick it",
];

/** Guest: top of the list. Shows what is locked and why an account is worth it. */
function GuestTitlesBanner({ shown, total, free = false }: { shown: number; total: number; free?: boolean }) {
  const more = Math.max(0, total - shown);
  const pass = `TSh ${STARTER_PASS_TSH.toLocaleString("en-US")}`;
  return (
    <div className="border-dash-border bg-dash-card relative mb-4 overflow-hidden rounded-2xl border">
      <div
        aria-hidden
        className="from-dash-accent/12 pointer-events-none absolute inset-0 bg-gradient-to-r via-transparent to-transparent"
      />
      <div className="relative flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-5">
        <div className="min-w-0 flex-1 basis-[18rem]">
          <p className="text-dash-muted-foreground text-[11px] font-semibold tracking-[0.16em] uppercase">
            {free ? "Free account preview" : "Free preview"}
          </p>
          <p className="text-dash-foreground mt-1 text-base font-semibold tracking-tight sm:text-lg">
            You&apos;re seeing {shown} of {total.toLocaleString("en-TZ")} final year titles
          </p>
          {more > 0 ? (
            <p className="text-dash-muted-foreground mt-0.5 text-sm">
              {free
                ? `Open the other ${more.toLocaleString("en-TZ")} with the starter pass: ${pass} for ${STARTER_PASS_DAYS} days.`
                : `Create a free account to shortlist. The starter pass (${pass}) opens all of them.`}
            </p>
          ) : null}
          <div className="bg-dash-muted mt-3 h-1.5 w-full max-w-sm overflow-hidden rounded-full" aria-hidden>
            <div className="bg-dash-accent h-full rounded-full" style={{ width: `${Math.max(3, Math.min(100, (shown / Math.max(1, total)) * 100))}%` }} />
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {free ? (
            <Link
              href="/portal/packs"
              className="bg-dash-accent inline-flex items-center justify-center rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 dark:text-slate-950"
            >
              Get the pass · {pass}
            </Link>
          ) : null}
          <Link
            href="/portal?auth=signup&next=/portal/titles"
            className={`bg-dash-accent items-center justify-center rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 ${free ? "hidden" : "inline-flex"}`}
          >
            Create free account
          </Link>
          <Link
            href="/portal?auth=signin&next=/portal/titles"
            className={`border-dash-border text-dash-foreground hover:bg-dash-muted items-center justify-center rounded-lg border px-4 py-2.5 text-sm font-semibold ${free ? "hidden" : "inline-flex"}`}
          >
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Guest: end of the preview list. Faded "locked" rows + one clear ask. */
function GuestUnlockCard({ shown, total, free = false }: { shown: number; total: number; free?: boolean }) {
  const more = Math.max(0, total - shown);
  const pass = `TSh ${STARTER_PASS_TSH.toLocaleString("en-US")}`;
  return (
    <div className="mx-3 mb-10 sm:mx-8">
      {/* Hint that the list keeps going behind the lock. */}
      <div aria-hidden className="relative -mt-2 space-y-2 select-none">
        {[0, 1, 2].map((i) => (
          <div key={i} className="border-dash-border bg-dash-card rounded-xl border px-4 py-3 blur-[3px]" style={{ opacity: 0.7 - i * 0.2 }}>
            <div className="bg-dash-muted h-3 w-3/4 rounded" />
            <div className="bg-dash-muted mt-2 h-2.5 w-1/3 rounded" />
          </div>
        ))}
        <div className="from-dash-canvas pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t to-transparent" />
      </div>

      <div className="border-dash-border bg-dash-card mt-3 rounded-2xl border px-5 py-8 text-center shadow-sm sm:px-8">
        <span className="bg-dash-muted text-dash-foreground mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full">
          <LockIcon />
        </span>
        <p className="text-dash-foreground mt-3 text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
          +{more.toLocaleString("en-TZ")}
        </p>
        <p className="text-dash-foreground mt-1 text-base font-semibold">more final year titles are waiting</p>
        <p className="text-dash-muted-foreground mx-auto mt-1 max-w-md text-sm leading-relaxed">
          Showing {shown} of {total.toLocaleString("en-TZ")}.{" "}
          {free
            ? `The starter pass opens all of them for ${STARTER_PASS_DAYS} days for ${pass}. Claim yours before a classmate does.`
            : "Open a free account, then the starter pass opens them all. Claim yours before a classmate does."}
        </p>
        <ul className="text-dash-foreground mx-auto mt-5 grid max-w-lg gap-2 text-left text-sm sm:grid-cols-2">
          {GUEST_PERKS.map((perk) => (
            <li key={perk} className="flex items-start gap-2">
              <CheckIcon />
              <span>{perk}</span>
            </li>
          ))}
        </ul>
        {free ? (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <Link
              href="/portal/packs"
              className="bg-dash-accent inline-flex items-center justify-center rounded-lg px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 dark:text-slate-950"
            >
              Get the starter pass · {pass}
            </Link>
          </div>
        ) : null}
        <div className={`mt-6 flex-wrap items-center justify-center gap-2 ${free ? "hidden" : "flex"}`}>
          <Link
            href="/portal?auth=signup&next=/portal/titles"
            className="bg-dash-accent inline-flex items-center justify-center rounded-lg px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-95"
          >
            Create free account: see all {total.toLocaleString("en-TZ")}
          </Link>
          <Link
            href="/portal?auth=signin&next=/portal/titles"
            className="border-dash-border text-dash-foreground hover:bg-dash-muted inline-flex items-center justify-center rounded-lg border px-5 py-3 text-sm font-semibold"
          >
            I have an account
          </Link>
        </div>
        <p className="text-dash-muted-foreground mt-3 text-xs">
          {free ? "Once per account. After that, plans from TSh 3,000 a month." : "Free to join. A free account lets you shortlist titles."}
        </p>
      </div>
    </div>
  );
}

function LockIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <rect x="4.5" y="10.5" width="15" height="10" rx="2" />
      <path strokeLinecap="round" d="M8 10.5V7.5a4 4 0 018 0v3" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg className="text-dash-foreground mt-0.5 h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function HomeIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 10.5L12 3.75l8.25 6.75V20.25a.75.75 0 01-.75.75h-5.25v-6h-4.5v6H4.5a.75.75 0 01-.75-.75V10.5z" />
    </svg>
  );
}

function yearSpan(label: string): string {
  const match = /^(20\d{2})\/(20\d{2})$/.exec(label);
  if (!match) return label;
  return `30 Sep ${match[1]} – 29 Sep ${match[2]}`;
}

function yearFromTo(list: ReviewItem[]): string {
  const starts: number[] = [];
  const ends: number[] = [];
  for (const item of list) {
    const match = /^(20\d{2})\/(20\d{2})$/.exec(item.yearLabel);
    if (!match) continue;
    starts.push(Number(match[1]));
    ends.push(Number(match[2]));
  }
  if (!starts.length) return list.length ? "Year not recorded" : "";
  return `from ${Math.min(...starts)} to ${Math.max(...ends)}`;
}

/** What a free account / guest does not get from the brief, with the way to open it. */
export function BriefLockNote({
  lock,
  guest,
  next,
  only,
}: {
  lock: NonNullable<ReviewItem["briefLocked"]>;
  guest: boolean;
  next: string;
  /** Name only this part (title page sections); omit for everything (list rows). */
  only?: "objectives" | "recommendations" | "references";
}) {
  const parts = [
    lock.moreObjectives && (!only || only === "objectives")
      ? `${lock.moreObjectives} more specific objective${lock.moreObjectives === 1 ? "" : "s"}`
      : null,
    lock.recommendations && (!only || only === "recommendations") ? "recommendations" : null,
    lock.references && (!only || only === "references") ? "references" : null,
  ].filter(Boolean);
  const what = parts.length ? parts.join(", ").replace(/, ([^,]*)$/, " and $1") : "the full write-up";
  return (
    <div className="border-dash-accent/40 bg-dash-accent/10 rounded-xl border px-3.5 py-3">
      <p className="text-dash-foreground text-sm font-semibold">{what.charAt(0).toUpperCase() + what.slice(1)} locked</p>
      <p className="text-dash-muted-foreground mt-1 text-xs leading-relaxed">
        {guest
          ? `Create a free account, then the starter pass (TSh ${STARTER_PASS_TSH.toLocaleString("en-US")} for ${STARTER_PASS_DAYS} days) opens the full write-up.`
          : `Open the full write-up with the starter pass (TSh ${STARTER_PASS_TSH.toLocaleString("en-US")}) or any plan.`}
      </p>
      <Link
        href={guest ? `/portal?auth=signup&next=${encodeURIComponent(next)}` : "/portal/packs"}
        className="bg-dash-accent mt-2.5 inline-flex h-9 items-center rounded-lg px-3.5 text-xs font-semibold text-white dark:text-slate-950"
      >
        {guest ? "Create free account" : `Get the pass · TSh ${STARTER_PASS_TSH.toLocaleString("en-US")}`}
      </Link>
    </div>
  );
}

type LazyBrief = {
  problemStatement: string | null;
  objectives: string | null;
  specificObjectives: string | null;
  limitations: string | null;
  summary: string | null;
  briefLocked?: ReviewItem["briefLocked"];
};

function emptyProblem(item: ReviewItem, brief: LazyBrief | null): string {
  if (brief?.problemStatement) return brief.problemStatement;
  if (item.problemStatement) return item.problemStatement;
  if (brief?.summary) return brief.summary;
  if (item.summary) return item.summary;
  return "No problem statement has been published yet for this title.";
}

function TitleRow({ item, courseName }: { item: ReviewItem; courseName: Map<string, string> }) {
  const { listFilters, guest } = useTitlesFrame();
  const [open, setOpen] = useState(false);
  const [brief, setBrief] = useState<LazyBrief | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const mark = projectMark(item);
  const courseFull = mark.courseCode ? (courseName.get(mark.courseCode) ?? mark.courseCode) : null;

  useEffect(() => {
    if (!open) return;
    if (brief || item.problemStatement || item.objectives) return;
    let cancelled = false;
    setBriefLoading(true);
    setBriefError(null);
    void (async () => {
      try {
        const res = await fetch(`/api/portal/title-brief?id=${encodeURIComponent(item.id)}`, { cache: "no-store" });
        const data = (await res.json()) as { ok?: boolean; brief?: LazyBrief; message?: string };
        if (cancelled) return;
        if (!res.ok || !data.ok || !data.brief) {
          setBriefError(data.message || "Could not load brief.");
          return;
        }
        setBrief(data.brief);
      } catch {
        if (!cancelled) setBriefError("Could not load brief.");
      } finally {
        if (!cancelled) setBriefLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, brief, item.id, item.problemStatement, item.objectives]);

  const problem = emptyProblem(item, brief);
  const objectives = brief?.objectives ?? item.objectives;
  const specific = brief?.specificObjectives ?? item.specificObjectives;
  const recommendations = brief?.limitations ?? item.limitations;
  const locked = brief?.briefLocked ?? item.briefLocked ?? null;

  return (
    <li className="border-dash-foreground/15 border-b py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip strong>{mark.year}</Chip>
            <Chip>{mark.group}</Chip>
            {mark.courseCode ? (
              <Chip title={courseFull ?? undefined}>
                <span className="lg:hidden">{mark.courseCode}</span>
                <span className="hidden lg:inline">{courseFull}</span>
              </Chip>
            ) : null}
            {mark.institute ? <Chip>{mark.institute}</Chip> : null}
          </div>
          <p className="text-dash-foreground mt-2 text-base leading-snug font-semibold break-words sm:text-lg">
            <Link href={titleDetailHref(item.id, listFilters)} className="hover:underline">
              {item.title}
              <PendingDot />
            </Link>
          </p>
          <p className="text-dash-muted-foreground mt-1 text-xs break-words">
            {item.batch && !mark.citation.includes(item.batch) ? `${item.batch} · ` : ""}
            {mark.citation}
          </p>
          {open ? (
            <div className="border-dash-border mt-3 space-y-3 rounded-lg border px-3 py-3">
              {briefLoading ? <p className="text-dash-muted-foreground text-sm">Loading brief…</p> : null}
              {briefError ? <p className="text-sm text-red-600 dark:text-red-300">{briefError}</p> : null}
              <div>
                <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">Problem statement</p>
                <p className="text-dash-muted-foreground mt-1 text-sm leading-relaxed break-words whitespace-pre-wrap">
                  <LinkifiedText text={problem} />
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">Main objective</p>
                <p className="text-dash-muted-foreground mt-1 text-sm leading-relaxed break-words whitespace-pre-wrap">
                  <LinkifiedText text={objectives ?? "No main objective has been published yet for this title."} />
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">Specific objectives</p>
                <p className="text-dash-muted-foreground mt-1 text-sm leading-relaxed break-words whitespace-pre-wrap">
                  <LinkifiedText
                    text={specific ?? "Open the title page — extracted from the source document when available."}
                  />
                </p>
              </div>
              {locked ? (
                <BriefLockNote lock={locked} guest={guest} next={titleDetailHref(item.id, listFilters)} />
              ) : (
                <div>
                  <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">Recommendations</p>
                  <p className="text-dash-muted-foreground mt-1 text-sm leading-relaxed break-words whitespace-pre-wrap">
                    <LinkifiedText
                      text={recommendations ?? "Open the title page — extracted from the source document when available."}
                    />
                  </p>
                </div>
              )}
              {item.sourceUrl ? (
                <Link
                  href={`${titleDetailHref(item.id, listFilters)}#documents`}
                  className="text-dash-accent inline-block text-sm font-semibold"
                >
                  Source file on title page (unlock to view)
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:w-28 sm:flex-col">
          <Link
            href={titleDetailHref(item.id, listFilters)}
            className="bg-dash-accent text-white dark:text-slate-950 inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold shadow-sm transition hover:opacity-90"
          >
            <PendingLabel label="Select" busy="Opening…" />
          </Link>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            className="border-dash-border text-dash-foreground hover:bg-dash-muted inline-flex items-center justify-center rounded-lg border px-4 py-2 text-sm font-semibold"
            aria-expanded={open}
          >
            {open ? "Hide" : "Read"}
          </button>
        </div>
      </div>
    </li>
  );
}

/** Inside a Link: swaps the label for a spinner while that link is opening. */
function PendingLabel({ label, busy }: { label: string; busy: string }) {
  const { pending } = useLinkStatus();
  return pending ? (
    <span className="inline-flex items-center gap-2" role="status">
      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" />
      {busy}
    </span>
  ) : (
    <>{label}</>
  );
}

/** Small spinner after a title link while it opens (fixed size, no layout shift). */
function PendingDot() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={`border-dash-accent ml-2 inline-block h-3.5 w-3.5 rounded-full border-2 border-t-transparent align-middle transition-opacity ${
        pending ? "animate-spin opacity-100" : "opacity-0"
      }`}
    />
  );
}

function Chip({ children, strong = false, title }: { children: ReactNode; strong?: boolean; title?: string }) {
  return (
    <span
      title={title}
      className={`inline-flex max-w-full items-center truncate rounded-md px-2 py-0.5 text-[11px] font-medium ${
        strong ? "bg-dash-foreground/10 text-dash-foreground" : "bg-dash-muted text-dash-muted-foreground"
      }`}
    >
      {children}
    </span>
  );
}

function unique(values: (string | null)[]): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))].sort();
}

function shuffle(ids: string[]): Map<string, number> {
  const copy = [...ids];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    const current = copy[index];
    copy[index] = copy[swap];
    copy[swap] = current;
  }
  return new Map(copy.map((id, index) => [id, index]));
}

function groupByYear(items: ReviewItem[]): [string, ReviewItem[]][] {
  const groups = new Map<string, ReviewItem[]>();
  for (const item of items) {
    const list = groups.get(item.yearLabel) ?? [];
    list.push(item);
    groups.set(item.yearLabel, list);
  }
  return [...groups.entries()].sort(([a], [b]) => {
    if (a === "Year not recorded") return 1;
    if (b === "Year not recorded") return -1;
    return b.localeCompare(a);
  });
}
