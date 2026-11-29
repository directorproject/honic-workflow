"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from "react";

import type { PortalResult } from "@/app/portal/auth-actions";
import {
  portalApplyJobAction,
  portalDeleteJobAction,
  portalEscrowStartAction,
  portalJobDetailSyncAction,
  portalLockJobMoneyAction,
  portalMarkJobTakenAction,
  portalPickHelperAction,
  portalPostJobAction,
  portalUpdateJobAction,
} from "@/app/portal/job-actions";
import { JobEscrowPanel } from "@/components/portal/job-escrow-panel";
import { PeerHelpPolicyGate } from "@/components/portal/peer-help-policy-gate";
import { Avatar } from "@/components/zimamoto/ui";
import {
  ChatThreadList,
  PeerChatInbox,
  markThreadRead,
  unreadCount,
  useChatThreads,
  useThreadReads,
  useTotalUnread,
} from "@/components/portal/peer-chat-inbox";
import { PAYMENT_NETWORKS } from "@/lib/portal/config";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  helperStage,
  posterStage,
  type PeerStage,
  type PeerStageInfo,
  type PortalJobDeliverableMeta,
  type PortalJobEscrow,
  type PortalJobEscrowEvent,
} from "@/lib/portal/job-escrow-shared";
import { ESCROW_DELIVERY_HOURS } from "@/lib/portal/job-escrow-shared";
import {
  IconBack,
  IconChat,
  IconCheck,
  IconClock,
  IconEdit,
  IconInbox,
  IconLock,
  IconPlus,
  IconSearch,
  IconSend,
  IconShield,
  IconTag,
  IconTrash,
  IconWallet,
} from "@/components/zimamoto/icons";
import { toUserError } from "@/lib/portal/user-errors";
import {
  JOB_CATEGORIES,
  jobRefLabel,
  type PortalChatThread,
  type JobStatus,
  type PortalJob,
  type PortalJobApplication,
  type PortalJobMessage,
} from "@/lib/portal/jobs-shared";
import { formatTsh } from "@/lib/workspace/constants";
import { formatDate, formatDateTime } from "@/lib/workspace/dates";

const INPUT =
  "border-dash-border bg-dash-canvas text-dash-foreground placeholder:text-dash-muted-foreground focus:ring-dash-accent/25 w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none focus:ring-2";
const PRIMARY =
  "bg-dash-accent inline-flex cursor-pointer items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50";
const SOFT =
  "bg-dash-muted text-dash-foreground inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition hover:opacity-90";
const CARD = "border-dash-border bg-dash-card rounded-2xl border";

/** Peer-help policy gate wrapper: blocks the page until the student accepts the rules. */
function PolicyWall({ needed, children }: { needed: boolean; children: ReactNode }) {
  // Policy blocks posting/offering on the server; keep browse and Manage links clickable while rules are open.
  return (
    <>
      {needed ? <PeerHelpPolicyGate /> : null}
      <div>{children}</div>
    </>
  );
}

/** Plain page header shared by the three peer-help pages (no coloured banner). */
function PageHeader({
  eyebrow = "Peer help",
  title,
  subtitle,
  meta,
  actions,
}: {
  eyebrow?: ReactNode;
  title: string;
  subtitle?: string;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0 max-w-2xl">
        <p className="text-dash-muted-foreground text-[11px] font-semibold tracking-[0.18em] uppercase">{eyebrow}</p>
        <h1 className="text-dash-foreground mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle ? <p className="text-dash-muted-foreground mt-1.5 text-sm leading-relaxed sm:text-base">{subtitle}</p> : null}
        {meta ? <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5">{meta}</div> : null}
      </div>
      {actions ? <div className="flex w-full flex-wrap gap-2 sm:w-auto">{actions}</div> : null}
    </header>
  );
}

function Metric({ value, label }: { value: number; label: string }) {
  return (
    <p className="text-sm">
      <span className="text-dash-foreground font-bold tabular-nums">{value.toLocaleString("en-TZ")}</span>{" "}
      <span className="text-dash-muted-foreground">{label}</span>
    </p>
  );
}

function CountBadge({ n, inverted = false }: { n: number; inverted?: boolean }) {
  if (n <= 0) return null;
  return (
    <span
      className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums ${
        inverted ? "bg-white/25 text-white" : "bg-dash-accent text-white"
      }`}
    >
      {n > 99 ? "99+" : n}
    </span>
  );
}

const STATUS_LABEL: Record<string, string> = {
  open: "Open",
  assigned: "Taken",
  closed: "Closed",
  cancelled: "Cancelled",
  pending: "Pending",
  accepted: "Hired",
  rejected: "Not picked",
  withdrawn: "Withdrawn",
};

/** Neutral status pill: a small dot carries the state, no coloured backgrounds. */
function StatusChip({ status }: { status: string }) {
  const active = status === "open" || status === "pending";
  const working = status === "accepted" || status === "assigned";
  return (
    <span className="border-dash-border text-dash-foreground inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold">
      <span
        aria-hidden
        className={`h-1.5 w-1.5 rounded-full ${active ? "bg-dash-accent" : working ? "bg-dash-foreground" : "bg-dash-muted-foreground/50"}`}
      />
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

function LockNotice({ children, href, cta }: { children: ReactNode; href: string; cta: string }) {
  return (
    <div className={`${CARD} flex flex-wrap items-center justify-between gap-3 px-5 py-4`}>
      <p className="flex min-w-0 flex-1 basis-64 items-start gap-2.5 text-sm">
        <IconLock size={16} className="text-dash-muted-foreground mt-0.5 shrink-0" />
        <span className="text-dash-foreground">{children}</span>
      </p>
      <Link href={href} className={`${SOFT} !py-2`}>
        {cta}
      </Link>
    </div>
  );
}

/** One sign-up prompt for guests (replaces the generic preview banner on these pages). */
function GuestJoinStrip({ next }: { next: string }) {
  return (
    <div className={`${CARD} flex flex-wrap items-center justify-between gap-3 px-5 py-4`}>
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-dash-foreground text-sm font-semibold">You&apos;re browsing as a guest</p>
        <p className="text-dash-muted-foreground mt-0.5 text-sm">Create a free account to post requests, send offers and chat.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={`/portal?auth=signup&next=${next}`} className={PRIMARY}>
          Create free account
        </Link>
        <Link href={`/portal?auth=signin&next=${next}`} className={SOFT}>
          Sign in
        </Link>
      </div>
    </div>
  );
}

function JobsPlanGate({ action, guest = false }: { action: "post" | "apply"; guest?: boolean }) {
  return (
    <div className={`${CARD} p-5`}>
      <span className="bg-dash-muted text-dash-foreground inline-flex h-10 w-10 items-center justify-center rounded-xl">
        <IconLock size={18} />
      </span>
      <h2 className="text-dash-foreground mt-3 text-base font-bold">
        {action === "post" ? "Requesting help needs a plan" : "Offering help needs a plan"}
      </h2>
      <p className="text-dash-muted-foreground mt-1.5 text-sm leading-relaxed">
        Reading requests is free. {action === "post" ? "Posting a request" : "Sending an offer"} needs{" "}
        {guest ? "a free account and " : ""}an active Nexis Desk plan.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {guest ? (
          <>
            <Link href="/portal?auth=signup&next=/portal/jobs" className={PRIMARY}>
              Create free account
            </Link>
            <Link href="/portal?auth=signin&next=/portal/jobs" className={SOFT}>
              Sign in
            </Link>
          </>
        ) : (
          <Link href="/portal/packs#plans" className={PRIMARY}>
            See plans
          </Link>
        )}
      </div>
    </div>
  );
}

const HOW_STEPS = [
  { title: "Post what you need", body: "Describe the task and your price. Your name stays hidden." },
  { title: "Chat with helpers", body: "Helpers send offers. Chat anonymously and compare them." },
  { title: "Lock money, pick one", body: "Your money waits safely in Honic escrow. Then pick a helper with one tap." },
  { title: "Check, then release", body: "See a watermarked preview first. The helper is paid only after you approve." },
];

/** "How it works" button (top right) that opens the four steps in a native modal dialog. */
function HowItWorksButton() {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" onClick={() => ref.current?.showModal()} className={`${SOFT} flex-1 sm:flex-none`}>
        <IconShield size={16} /> How it works
      </button>
      <dialog
        ref={ref}
        aria-label="How peer help works"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-auto max-h-[calc(100dvh-1.5rem)] w-[min(40rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl bg-transparent p-0 backdrop:bg-black/50 backdrop:backdrop-blur-sm"
      >
        <section className={`${CARD} overflow-hidden`}>
          <div className="flex items-start gap-3 px-5 py-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-dash-foreground text-base font-bold">How peer help works</h2>
              <p className="text-dash-muted-foreground mt-0.5 text-xs">Anonymous chat, and your money is protected until you approve the work.</p>
            </div>
            <button
              type="button"
              onClick={() => ref.current?.close()}
              aria-label="Close"
              className="text-dash-muted-foreground hover:bg-dash-muted hover:text-dash-foreground -mt-1 -mr-1 rounded-full px-2.5 py-1 text-lg leading-none"
            >
              ×
            </button>
          </div>
          <ol className="border-dash-border bg-dash-border grid gap-px border-t sm:grid-cols-2">
            {HOW_STEPS.map((step, i) => (
              <li key={step.title} className="bg-dash-card p-5">
                <span className="border-dash-border text-dash-foreground inline-flex h-7 w-7 items-center justify-center rounded-full border text-xs font-bold tabular-nums">
                  {i + 1}
                </span>
                <p className="text-dash-foreground mt-3 text-sm font-semibold">{step.title}</p>
                <p className="text-dash-muted-foreground mt-1 text-xs leading-relaxed">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>
      </dialog>
    </>
  );
}

function unreadForJob(threads: PortalChatThread[], jobPublicId: string, reads: Record<string, number>): number {
  return threads
    .filter((t) => t.jobPublicId === jobPublicId)
    .reduce((sum, t) => sum + unreadCount(t, reads), 0);
}

/** Soft live refresh for list pages: pulls new server data only while the tab is visible. */
function useSoftLiveRefresh(enabled = true, ms = 15000) {
  const router = useRouter();
  useEffect(() => {
    if (!enabled) return;
    const tick = window.setInterval(() => {
      if (!document.hidden) router.refresh();
    }, ms);
    function onVisible() {
      if (!document.hidden) router.refresh();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, ms, router]);
}

function subscribeMinute(onTick: () => void) {
  const t = window.setInterval(onTick, 60_000);
  return () => window.clearInterval(t);
}
/** Current time rounded to the minute (0 on the server, so the first paint shows a date). */
function useNow(): number {
  return useSyncExternalStore(
    subscribeMinute,
    () => Math.floor(Date.now() / 60_000) * 60_000,
    () => 0,
  );
}

function timeAgo(iso: string, now: number): string {
  if (!now) return formatDate(iso);
  const mins = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(iso);
}

/* ---------------------------------------------------------------- Browse */

/** Browse open requests. Anyone can read; posting and offering need a Desk plan. */
export function JobsBrowseBoard({
  openJobs,
  canUseJobs,
  guest = false,
  needsPolicy = false,
  threads: initialThreads = [],
  myRequestCount = 0,
  signedIn = false,
}: {
  openJobs: PortalJob[];
  canUseJobs: boolean;
  guest?: boolean;
  needsPolicy?: boolean;
  threads?: PortalChatThread[];
  myRequestCount?: number;
  signedIn?: boolean;
}) {
  useSoftLiveRefresh(!guest);
  const { threads } = useChatThreads(null, initialThreads, !guest);
  const reads = useThreadReads();
  const unread = useTotalUnread(threads);
  const now = useNow();
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<string>("all");
  const [sort, setSort] = useState<"newest" | "price">("newest");
  const [postOpen, setPostOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const j of openJobs) m.set(j.category, (m.get(j.category) ?? 0) + 1);
    return m;
  }, [openJobs]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = openJobs.filter(
      (j) =>
        (cat === "all" || j.category === cat) &&
        (!q || j.title.toLowerCase().includes(q) || j.description.toLowerCase().includes(q)),
    );
    return [...filtered].sort((a, b) => (sort === "price" ? b.offerTsh - a.offerTsh : a.createdAt < b.createdAt ? 1 : -1));
  }, [openJobs, query, cat, sort]);

  const filtering = query.trim() !== "" || cat !== "all";
  function clearFilters() {
    setQuery("");
    setCat("all");
  }

  const requestAction = canUseJobs ? (
    <button type="button" onClick={() => setPostOpen(true)} className={`${PRIMARY} flex-1 sm:flex-none`}>
      <IconPlus size={16} /> Request help
    </button>
  ) : guest ? (
    <Link href="/portal?auth=signup&next=/portal/jobs" className={`${PRIMARY} flex-1 sm:flex-none`}>
      <IconPlus size={16} /> Request help
    </Link>
  ) : (
    <Link href="/portal/packs#plans" className={`${PRIMARY} flex-1 sm:flex-none`}>
      <IconPlus size={16} /> Request help
    </Link>
  );

  return (
    <PolicyWall needed={needsPolicy}>
      <div className="mx-auto max-w-6xl space-y-5 pb-12">
        <PageHeader
          title="Get help, give help"
          meta={
            <>
              <Metric value={openJobs.length} label={openJobs.length === 1 ? "open request" : "open requests"} />
              {myRequestCount > 0 ? <Metric value={myRequestCount} label="yours" /> : null}
              {unread > 0 ? <Metric value={unread} label="unread" /> : null}
            </>
          }
          actions={
            <>
              <HowItWorksButton />
              {signedIn ? (
                <Link href="/portal/jobs/mine" className={`${SOFT} flex-1 sm:flex-none`}>
                  <IconInbox size={16} /> <span className="sm:hidden">My requests</span>
                  <span className="hidden sm:inline">My requests &amp; offers</span> <CountBadge n={unread} />
                </Link>
              ) : null}
              {requestAction}
            </>
          }
        />

        {notice ? (
          <p role="status" className={`${CARD} text-dash-foreground flex items-center gap-2 px-5 py-3 text-sm`}>
            <IconCheck size={16} /> {notice}
            <Link href="/portal/jobs/mine" className="text-dash-accent ml-auto text-sm font-semibold">
              View my requests
            </Link>
          </p>
        ) : null}

        {guest ? (
          <GuestJoinStrip next="/portal/jobs" />
        ) : !canUseJobs ? (
          myRequestCount > 0 ? (
            <LockNotice href="/portal/packs#plans" cta="See plans">
              You can still manage your open requests. Posting or offering on new ones needs an active Nexis Desk plan.
            </LockNotice>
          ) : (
            <LockNotice href="/portal/packs#plans" cta="See plans">
              Free plan: read any request. Posting and offering help need an active Nexis Desk plan.
            </LockNotice>
          )
        ) : null}

        {openJobs.length ? (
          <div className="bg-dash-canvas/90 supports-[backdrop-filter]:bg-dash-canvas/75 sticky top-[3.6rem] z-20 -mx-3 space-y-2.5 px-3 py-3 backdrop-blur-md sm:top-[4.25rem] sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
            <div className="flex gap-2">
              <label className="relative min-w-0 flex-1">
                <span className="sr-only">Search requests</span>
                <IconSearch size={17} className="text-dash-muted-foreground pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search requests"
                  className={`${INPUT} pl-10`}
                />
              </label>
              <label className="shrink-0">
                <span className="sr-only">Sort</span>
                <select value={sort} onChange={(e) => setSort(e.target.value as "newest" | "price")} className={`${INPUT} w-[8.5rem] sm:w-44`}>
                  <option value="newest">Newest</option>
                  <option value="price">Highest offer</option>
                </select>
              </label>
            </div>
            {counts.size > 1 ? (
              <div role="group" aria-label="Category" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
                <CategoryChip active={cat === "all"} onClick={() => setCat("all")} label="All" count={openJobs.length} />
                {JOB_CATEGORIES.filter((c) => counts.has(c.id)).map((c) => (
                  <CategoryChip key={c.id} active={cat === c.id} onClick={() => setCat(c.id)} label={c.label} count={counts.get(c.id) ?? 0} />
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {filtering && list.length ? (
          <p className="text-dash-muted-foreground -mt-2 text-xs">
            Showing {list.length} of {openJobs.length} ·{" "}
            <button type="button" onClick={clearFilters} className="text-dash-accent font-semibold">
              Clear filters
            </button>
          </p>
        ) : null}

        {list.length ? (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {list.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                canApply={canUseJobs}
                now={now}
                unread={guest ? 0 : unreadForJob(threads, job.publicId, reads)}
              />
            ))}
          </ul>
        ) : openJobs.length ? (
          <EmptyState
            icon={<IconSearch size={22} />}
            title={query.trim() ? `Nothing matches “${query.trim()}”` : "Nothing in this category yet"}
            body="Try another word or category."
            action={
              <button type="button" onClick={clearFilters} className={SOFT}>
                Clear filters
              </button>
            }
          />
        ) : (
          <EmptyState
            icon={<IconInbox size={22} />}
            title="No open requests right now"
            body="New requests show up here as soon as they're posted. Need help with something? Be the first to ask."
            action={requestAction}
          />
        )}
      </div>
      {canUseJobs ? (
        <PostJobDialog
          open={postOpen}
          onClose={() => setPostOpen(false)}
          onPosted={(message) => {
            setPostOpen(false);
            setNotice(message);
          }}
        />
      ) : null}
    </PolicyWall>
  );
}

function CategoryChip({ active, onClick, label, count }: { active: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`focus-visible:ring-dash-accent/40 inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition focus-visible:ring-2 focus-visible:outline-none ${
        active
          ? "border-dash-foreground bg-dash-foreground text-dash-card"
          : "border-dash-border bg-dash-card text-dash-muted-foreground hover:text-dash-foreground"
      }`}
    >
      {label}
      <span className={`tabular-nums ${active ? "opacity-70" : "opacity-60"}`}>{count}</span>
    </button>
  );
}

/** Whole card is one link (stretched); the pill on the right shows what tapping does. */
function JobCard({ job, canApply, unread = 0, now }: { job: PortalJob; canApply: boolean; unread?: number; now: number }) {
  const cta = job.isMine ? "Manage" : canApply ? "Offer help" : "View";
  return (
    <li
      className={`${CARD} group focus-within:ring-dash-accent/30 relative flex flex-col p-5 transition hover:-translate-y-0.5 hover:shadow-md focus-within:ring-2 motion-reduce:transition-none motion-reduce:hover:translate-y-0`}
    >
      <div className="flex items-center gap-2 text-xs">
        <span className="bg-dash-muted text-dash-foreground inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold">
          <IconTag size={11} /> {job.categoryLabel}
        </span>
        <span className="text-dash-muted-foreground truncate">{timeAgo(job.createdAt, now)}</span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          {job.isMine ? (
            <span className="border-dash-border text-dash-foreground rounded-full border px-2 py-0.5 text-[11px] font-semibold">Yours</span>
          ) : null}
          {unread > 0 ? (
            <span className="bg-dash-accent rounded-full px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
              {unread > 99 ? "99+" : unread} new
            </span>
          ) : null}
        </span>
      </div>

      <h3 className="text-dash-foreground mt-3 text-base leading-snug font-semibold break-words sm:text-[17px]">
        <Link href={`/portal/jobs/${job.publicId}`} className="after:absolute after:inset-0 after:rounded-2xl focus:outline-none">
          {job.title}
        </Link>
      </h3>
      <p className="text-dash-muted-foreground mt-1.5 line-clamp-3 flex-1 text-sm leading-relaxed">{job.description}</p>

      <div className="border-dash-border mt-4 flex items-end justify-between gap-3 border-t pt-4">
        <div className="min-w-0">
          <p className="text-dash-foreground text-xl leading-none font-bold tabular-nums">{formatTsh(job.offerTsh)}</p>
          <p className="text-dash-muted-foreground mt-1 truncate text-[11px]">
            {job.priceMode === "negotiable" ? "Negotiable" : "Fixed price"} · {job.posterLabel || "Student"}
          </p>
        </div>
        <span
          aria-hidden
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
            !job.isMine && canApply ? "bg-dash-accent text-white" : "bg-dash-muted text-dash-foreground"
          }`}
        >
          {cta} <span className="transition group-hover:translate-x-0.5">→</span>
        </span>
      </div>
    </li>
  );
}

/* ---------------------------------------------------------------- My requests */

/** Post and manage your own requests and offers. */
export function MyJobsBoard({
  myJobs,
  myApplications,
  canUseJobs,
  canManageOwn = false,
  needsPolicy = false,
  threads: initialThreads = [],
  stages = {},
}: {
  myJobs: PortalJob[];
  myApplications: PortalJobApplication[];
  canUseJobs: boolean;
  /** Open, edit, or delete requests you already posted (does not require Desk for view/manage). */
  canManageOwn?: boolean;
  needsPolicy?: boolean;
  threads?: PortalChatThread[];
  /** Escrow stage per job public id (what happens next). */
  stages?: Record<string, PeerStageInfo>;
}) {
  useSoftLiveRefresh(true, 10000);
  const { threads } = useChatThreads(null, initialThreads);
  const reads = useThreadReads();
  const unread = useTotalUnread(threads);
  const now = useNow();
  const requestsUnread = useMemo(
    () => myJobs.reduce((sum, job) => sum + unreadForJob(threads, job.publicId, reads), 0),
    [myJobs, threads, reads],
  );
  const offersUnread = Math.max(0, unread - requestsUnread);
  const titleByJob = useMemo(() => new Map(threads.map((t) => [t.jobPublicId, t.jobTitle])), [threads]);
  const [tab, setTab] = useState<"chats" | "requests" | "offers">(() =>
    myJobs.length > 0 ? "requests" : myApplications.length > 0 ? "offers" : "chats",
  );
  const [postOpen, setPostOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const requestStages = myJobs.map((job) => ({ job, stage: posterStage(job.status, stages[job.publicId], now) }));
  const offerStages = myApplications.map((app) => ({
    app,
    stage: helperStage(app.status, app.jobPublicId ? stages[app.jobPublicId] : null, now),
  }));
  const actionItems = [
    ...requestStages
      .filter((r) => r.stage.tone === "action")
      .map((r) => ({ key: r.job.id, href: `/portal/jobs/${r.job.publicId}`, title: r.job.title, stage: r.stage, role: "Your request" })),
    ...offerStages
      .filter((o) => o.stage.tone === "action" && o.app.jobPublicId)
      .map((o) => ({
        key: o.app.id,
        href: `/portal/jobs/${o.app.jobPublicId}`,
        title: o.app.jobTitle ?? titleByJob.get(o.app.jobPublicId!) ?? jobRefLabel(o.app.jobPublicId!),
        stage: o.stage,
        role: "Your offer",
      })),
  ];

  const tabs = [
    { id: "chats" as const, label: "Chats", badge: unread },
    { id: "requests" as const, label: "Requests", count: myJobs.length, badge: requestsUnread },
    { id: "offers" as const, label: "Offers", count: myApplications.length, badge: offersUnread },
  ];

  return (
    <PolicyWall needed={needsPolicy}>
      <div className="mx-auto max-w-4xl space-y-5 pb-12">
        <PageHeader
          eyebrow={
            <Link href="/portal/jobs" className="hover:text-dash-foreground inline-flex items-center gap-1">
              <IconBack size={12} /> Peer help
            </Link>
          }
          title="My requests & offers"
          meta={
            <>
              <Metric value={unread} label="unread" />
              <Metric value={myJobs.length} label={myJobs.length === 1 ? "request" : "requests"} />
              <Metric value={myApplications.length} label={myApplications.length === 1 ? "offer" : "offers"} />
            </>
          }
          actions={
            canUseJobs ? (
              <button type="button" onClick={() => setPostOpen(true)} className={`${PRIMARY} flex-1 sm:flex-none`}>
                <IconPlus size={16} /> Request help
              </button>
            ) : (
              <Link href="/portal/packs#plans" className={`${SOFT} flex-1 sm:flex-none`}>
                <IconLock size={15} /> Get a plan to post
              </Link>
            )
          }
        />

        {notice ? (
          <p role="status" className={`${CARD} text-dash-foreground flex items-center gap-2 px-5 py-3 text-sm`}>
            <IconCheck size={16} /> {notice}
          </p>
        ) : null}

        {actionItems.length ? (
          <section aria-labelledby="needs-action" className={`${CARD} overflow-hidden`}>
            <h2 id="needs-action" className="text-dash-foreground flex items-center gap-2 px-5 pt-4 pb-2 text-sm font-bold">
              Needs your action
              <span className="bg-dash-accent flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white tabular-nums">
                {actionItems.length}
              </span>
            </h2>
            <ul className="divide-dash-border divide-y">
              {actionItems.map((item) => (
                <li key={item.key}>
                  <Link href={item.href} className="hover:bg-dash-muted/40 flex items-center gap-3 px-5 py-3.5 transition">
                    <div className="min-w-0 flex-1">
                      <p className="text-dash-muted-foreground text-[11px] font-semibold tracking-wide uppercase">{item.role}</p>
                      <p className="text-dash-foreground truncate text-sm font-semibold">{item.title}</p>
                      <p className="text-dash-muted-foreground mt-0.5 text-xs">
                        <span className="text-dash-foreground font-semibold">{item.stage.label}:</span> {item.stage.next}
                      </p>
                    </div>
                    <span aria-hidden className="text-dash-muted-foreground shrink-0 text-lg">
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div role="tablist" aria-label="Show" className="bg-dash-muted grid grid-cols-3 rounded-full p-1 text-sm font-semibold sm:inline-grid">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`focus-visible:ring-dash-accent/40 flex items-center justify-center gap-1.5 rounded-full px-3 py-2 transition focus-visible:ring-2 focus-visible:outline-none sm:px-5 ${
                tab === t.id ? "bg-dash-card text-dash-foreground shadow-sm" : "text-dash-muted-foreground hover:text-dash-foreground"
              }`}
            >
              {t.label}
              {"count" in t && t.count ? <span className="text-dash-muted-foreground text-xs tabular-nums">{t.count}</span> : null}
              <CountBadge n={t.badge} />
            </button>
          ))}
        </div>

        <div role="tabpanel" className="space-y-3">
          {tab === "chats" ? (
            threads.length ? (
              <PeerChatInbox threads={threads} />
            ) : (
              <EmptyState
                icon={<IconChat size={22} />}
                title="No chats yet"
                body="When you offer help, or someone offers on your request, the chat shows up here."
                action={
                  <Link href="/portal/jobs" className={SOFT}>
                    Browse requests
                  </Link>
                }
              />
            )
          ) : tab === "requests" ? (
            requestStages.length ? (
              requestStages.map(({ job, stage }) => (
                <ManagedPostRow
                  key={job.id}
                  job={job}
                  stage={stage}
                  now={now}
                  canManage={canManageOwn || canUseJobs}
                  unread={unreadForJob(threads, job.publicId, reads)}
                />
              ))
            ) : (
              <EmptyState
                icon={<IconInbox size={22} />}
                title="No requests yet"
                body="Ask for help with a diagram, slides, a circuit or anything else. Your name stays hidden."
                action={
                  canUseJobs ? (
                    <button type="button" onClick={() => setPostOpen(true)} className={PRIMARY}>
                      <IconPlus size={16} /> Request help
                    </button>
                  ) : null
                }
              />
            )
          ) : offerStages.length ? (
            offerStages.map(({ app, stage }) => (
              <article key={app.id} className={`${CARD} relative p-4 transition hover:shadow-md sm:p-5`}>
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <StagePill stage={stage} />
                      <span className="text-dash-muted-foreground">{timeAgo(app.createdAt, now)}</span>
                    </div>
                    <h3 className="text-dash-foreground mt-2 text-base font-semibold break-words">
                      {app.jobPublicId ? (
                        <Link href={`/portal/jobs/${app.jobPublicId}`} className="after:absolute after:inset-0 after:rounded-2xl focus:outline-none">
                          {app.jobTitle ?? titleByJob.get(app.jobPublicId) ?? jobRefLabel(app.jobPublicId)}
                        </Link>
                      ) : (
                        "Request"
                      )}
                    </h3>
                    <p className="text-dash-muted-foreground mt-1 text-sm">{stage.next}</p>
                    {app.proposedTsh != null ? (
                      <p className="text-dash-muted-foreground mt-1 text-xs">You proposed {formatTsh(app.proposedTsh)}</p>
                    ) : null}
                  </div>
                  <span aria-hidden className="text-dash-muted-foreground mt-1 shrink-0 text-lg">
                    →
                  </span>
                </div>
              </article>
            ))
          ) : (
            <EmptyState
              icon={<IconSend size={22} />}
              title="No offers yet"
              body="Browse requests and offer the help you can give. You chat anonymously before anyone is picked."
              action={
                <Link href="/portal/jobs" className={PRIMARY}>
                  Browse requests
                </Link>
              }
            />
          )}
        </div>
      </div>
      {canUseJobs ? (
        <PostJobDialog
          open={postOpen}
          onClose={() => setPostOpen(false)}
          onPosted={(message) => {
            setPostOpen(false);
            setNotice(message);
            setTab("requests");
          }}
        />
      ) : null}
    </PolicyWall>
  );
}

/** Stage badge: filled when it's your move, outlined when waiting, muted when finished. */
function StagePill({ stage }: { stage: PeerStage }) {
  const tone =
    stage.tone === "action"
      ? "bg-dash-accent border-dash-accent text-white"
      : stage.tone === "wait"
        ? "border-dash-border text-dash-foreground"
        : "border-transparent bg-dash-muted text-dash-muted-foreground";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${tone}`}>
      {stage.tone === "done" ? <IconCheck size={11} /> : null}
      {stage.label}
    </span>
  );
}

function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon?: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className={`${CARD} px-6 py-12 text-center`}>
      <span className="bg-dash-muted text-dash-muted-foreground mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl">
        {icon ?? <IconInbox size={22} />}
      </span>
      <p className="text-dash-foreground mt-3 font-semibold">{title}</p>
      <p className="text-dash-muted-foreground mx-auto mt-1 max-w-md text-sm leading-relaxed">{body}</p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

function ManagedPostRow({
  job,
  stage,
  canManage,
  unread = 0,
  now,
}: {
  job: PortalJob;
  stage: PeerStage;
  canManage: boolean;
  unread?: number;
  now: number;
}) {
  const [editing, setEditing] = useState(false);
  const canEdit = canManage && (job.status === "open" || job.status === "assigned");

  return (
    <article className={`${CARD} p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <StagePill stage={stage} />
            <span className="text-dash-muted-foreground">
              {job.categoryLabel} · {timeAgo(job.createdAt, now)}
            </span>
          </div>
          <h3 className="text-dash-foreground mt-2 text-base leading-snug font-semibold break-words sm:text-lg">
            <Link href={`/portal/jobs/${job.publicId}`} className="hover:underline">
              {job.title}
            </Link>
          </h3>
          <p className="text-dash-foreground mt-1 text-sm">{stage.next}</p>
          <p className="text-dash-muted-foreground mt-1 text-xs">
            <span className="text-dash-foreground font-semibold tabular-nums">{formatTsh(job.offerTsh)}</span> ·{" "}
            {job.priceMode === "negotiable" ? "Negotiable" : "Fixed price"}
          </p>
          {unread > 0 ? (
            <p className="text-dash-foreground mt-2 flex items-center gap-1.5 text-xs font-semibold">
              <IconChat size={14} /> {unread} new message{unread > 1 ? "s" : ""}
            </p>
          ) : null}
        </div>
        <div className="flex w-full shrink-0 flex-wrap items-start gap-2 sm:w-auto">
          <Link href={`/portal/jobs/${job.publicId}`} className={`${PRIMARY} !px-4 !py-2`}>
            Open <CountBadge n={unread} inverted />
          </Link>
          {canEdit ? (
            <button type="button" onClick={() => setEditing((v) => !v)} aria-expanded={editing} className={`${SOFT} !py-2`}>
              <IconEdit size={15} /> {editing ? "Close" : "Edit"}
            </button>
          ) : null}
          {canManage ? <DeleteJobButton jobPublicId={job.publicId} redirectTo="/portal/jobs/mine" /> : null}
        </div>
      </div>
      {editing && canEdit ? (
        <div className="border-dash-border mt-4 border-t pt-4">
          <EditJobForm job={job} onDone={() => setEditing(false)} />
        </div>
      ) : null}
    </article>
  );
}

function PriceModeChoice({ value, onChange }: { value: "fixed" | "negotiable"; onChange: (v: "fixed" | "negotiable") => void }) {
  const options = [
    { id: "fixed" as const, label: "Fixed", body: "The amount you listed", icon: <IconWallet size={18} /> },
    { id: "negotiable" as const, label: "Negotiable", body: "Talk about it in chat", icon: <IconChat size={18} /> },
  ];
    return (
    <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Price">
      {options.map((o) => (
          <button
          key={o.id}
            type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`flex items-start gap-3 rounded-xl border p-3 text-left transition ${
            value === o.id ? "border-dash-accent bg-dash-accent/5 ring-dash-accent/20 ring-2" : "border-dash-border hover:bg-dash-muted"
          }`}
        >
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${value === o.id ? "bg-dash-accent text-white" : "bg-dash-muted text-dash-muted-foreground"}`}>
            {o.icon}
          </span>
          <span>
            <span className="text-dash-foreground block text-sm font-semibold">{o.label}</span>
            <span className="text-dash-muted-foreground block text-xs">{o.body}</span>
          </span>
          </button>
      ))}
    </div>
  );
}

function EditJobForm({ job, onDone }: { job: PortalJob; onDone?: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<PortalResult | null>(null);
  const [priceMode, setPriceMode] = useState<"fixed" | "negotiable">(job.priceMode);

  return (
    <form
      className="border-dash-border bg-dash-canvas grid gap-3 rounded-2xl border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setStatus(null);
        startTransition(async () => {
          const res = await portalUpdateJobAction({
            jobPublicId: job.publicId,
            category: String(fd.get("category") ?? ""),
            title: String(fd.get("title") ?? ""),
            description: String(fd.get("description") ?? ""),
            offerTsh: Number(fd.get("offerTsh")),
            priceMode,
          });
          setStatus(res);
          if (res.ok) {
            onDone?.();
            router.refresh();
          }
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <select name="category" className={INPUT} defaultValue={job.category} required>
          {JOB_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <input name="offerTsh" type="number" min={500} step={100} required className={INPUT} defaultValue={job.offerTsh} />
      </div>
        <input name="title" required minLength={8} maxLength={160} className={INPUT} defaultValue={job.title} />
      <textarea name="description" required minLength={20} maxLength={4000} rows={4} className={INPUT} defaultValue={job.description} />
      <PriceModeChoice value={priceMode} onChange={setPriceMode} />
      <button type="submit" className={PRIMARY} disabled={pending}>
        {pending ? "Saving…" : "Save changes"}
      </button>
      {status ? <p className={`text-xs ${status.ok ? "text-emerald-700" : "text-red-600"}`}>{status.ok ? status.message : toUserError(status.message ?? "")}</p> : null}
    </form>
  );
}

function DeleteJobButton({ jobPublicId, redirectTo }: { jobPublicId: string; redirectTo?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<PortalResult | null>(null);

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-full bg-red-500/10 px-3.5 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-500/15 disabled:opacity-50 dark:text-red-300"
        onClick={() => {
          if (!window.confirm("Delete this help request? Offers and messages will be removed.")) return;
          setStatus(null);
          startTransition(async () => {
            const res = await portalDeleteJobAction(jobPublicId);
            setStatus(res);
            if (res.ok) {
              if (redirectTo) router.push(redirectTo);
              router.refresh();
            }
          });
        }}
      >
        <IconTrash size={14} /> {pending ? "Deleting…" : "Delete"}
      </button>
      {status && !status.ok ? <span className="text-xs text-red-600 dark:text-red-300">{toUserError(status.message ?? "")}</span> : null}
    </span>
  );
}

function FieldLabel({ htmlFor, children, hint }: { htmlFor: string; children: ReactNode; hint?: string }) {
  return (
    <label htmlFor={htmlFor} className="text-dash-foreground flex items-baseline justify-between gap-2 text-xs font-semibold">
      {children}
      {hint ? <span className="text-dash-muted-foreground font-normal">{hint}</span> : null}
    </label>
  );
}

function PostJobForm({ onPosted, onCancel }: { onPosted?: (message: string) => void; onCancel?: () => void } = {}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<PortalResult | null>(null);
  const [priceMode, setPriceMode] = useState<"fixed" | "negotiable">("fixed");
  const formRef = useRef<HTMLFormElement>(null);
  const uid = onCancel ? "dlg" : "side";

  return (
    <section className={`${CARD} p-5 sm:p-6`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-dash-foreground text-base font-bold">Request help</h2>
          <p className="text-dash-muted-foreground mt-0.5 flex items-center gap-1 text-xs">
            <IconShield size={12} /> Posted anonymously · peer help, not ghostwriting
          </p>
        </div>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close"
            className="text-dash-muted-foreground hover:bg-dash-muted hover:text-dash-foreground -mt-1 -mr-1 rounded-full px-2.5 py-1 text-lg leading-none"
          >
            ×
          </button>
        ) : null}
      </div>
      <form
        ref={formRef}
        className="mt-5 grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          setStatus(null);
          startTransition(async () => {
            const res = await portalPostJobAction({
              category: String(fd.get("category") ?? ""),
              title: String(fd.get("title") ?? ""),
              description: String(fd.get("description") ?? ""),
              offerTsh: Number(fd.get("offerTsh")),
              priceMode,
            });
            setStatus(res);
            if (res.ok) {
              formRef.current?.reset();
              setPriceMode("fixed");
              router.refresh();
              onPosted?.(res.message ?? "Request posted.");
            }
          });
        }}
      >
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={`${uid}-category`}>What kind of help?</FieldLabel>
          <select id={`${uid}-category`} name="category" className={INPUT} defaultValue={JOB_CATEGORIES[0].id} required>
            {JOB_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={`${uid}-title`} hint="8+ characters">
            Short title
          </FieldLabel>
          <input
            id={`${uid}-title`}
            name="title"
            required
            minLength={8}
            maxLength={160}
            className={INPUT}
            placeholder="e.g. Block diagram for an IoT water monitor"
          />
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={`${uid}-description`} hint="20+ characters">
            Details
          </FieldLabel>
          <textarea
            id={`${uid}-description`}
            name="description"
            required
            minLength={20}
            maxLength={4000}
            rows={4}
            className={INPUT}
            placeholder="What you need, your deadline, tools, and what you'll provide. Not a full report or chapter."
          />
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={`${uid}-offer`} hint="minimum TSh 500">
            Your offer
          </FieldLabel>
          <div className="relative">
            <span className="text-dash-muted-foreground pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold">
              TSh
            </span>
            <input
              id={`${uid}-offer`}
              name="offerTsh"
              type="number"
              inputMode="numeric"
              min={500}
              step={100}
              required
              className={`${INPUT} pl-12`}
              placeholder="5000"
            />
          </div>
        </div>
        <PriceModeChoice value={priceMode} onChange={setPriceMode} />
        <button type="submit" className={`${PRIMARY} w-full`} disabled={pending}>
          {pending ? "Posting…" : "Post request"}
        </button>
        {status ? (
          <p role="status" className={`text-xs ${status.ok ? "text-dash-foreground" : "text-red-600"}`}>
            {status.ok ? status.message : toUserError(status.message ?? "")}
          </p>
        ) : null}
      </form>
    </section>
  );
}

/** "Request help" from the browse page opens the form in a native modal dialog (focus trap + Esc for free). */
function PostJobDialog({
  open,
  onClose,
  onPosted,
}: {
  open: boolean;
  onClose: () => void;
  onPosted: (message: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label="Request help"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[min(34rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl bg-transparent p-0 backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      {open ? <PostJobForm onPosted={onPosted} onCancel={onClose} /> : null}
    </dialog>
  );
}

/* ---------------------------------------------------------------- Detail */

const NO_DELIVERABLES: PortalJobDeliverableMeta[] = [];
const NO_EVENTS: PortalJobEscrowEvent[] = [];
const NO_THREADS: PortalChatThread[] = [];

/**
 * State seeded from a prop that also resets when the prop changes (React's
 * "adjust state while rendering" pattern, instead of a syncing effect).
 */
function useSyncedState<T>(value: T) {
  const [state, setState] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setState(value);
  }
  return [state, setState] as const;
}

/** One request: details, offers (for the requester), and the anonymous chat. */
export function JobDetailPanel({
  job,
  applications: initialApplications,
  myApplication: initialMyApplication,
  messagesByApplicationPublicId: initialMessages,
  canUseJobs,
  needsPolicy = false,
  escrow: initialEscrow = null,
  deliverables: initialDeliverables = NO_DELIVERABLES,
  events: initialEvents = NO_EVENTS,
  peerPayoutSaved = false,
  savedPayout = null,
  isStaff = false,
  threads: initialThreads = NO_THREADS,
  initialChat = null,
  guest = false,
}: {
  job: PortalJob;
  applications: PortalJobApplication[];
  myApplication: PortalJobApplication | null;
  messagesByApplicationPublicId: Record<string, PortalJobMessage[]>;
  canUseJobs: boolean;
  needsPolicy?: boolean;
  escrow?: PortalJobEscrow | null;
  deliverables?: PortalJobDeliverableMeta[];
  events?: PortalJobEscrowEvent[];
  peerPayoutSaved?: boolean;
  savedPayout?: { network: string; phoneTail: string } | null;
  isStaff?: boolean;
  threads?: PortalChatThread[];
  initialChat?: string | null;
  /** Signed-out preview: show one sign-up prompt and guest-friendly gates. */
  guest?: boolean;
}) {
  // Server props seed local state; live polling updates it, and a fresh server render resets it.
  const [applications, setApplications] = useSyncedState(initialApplications);
  const [myApplication, setMyApplication] = useSyncedState(initialMyApplication);
  const [messagesByApplicationPublicId] = useSyncedState(initialMessages);
  const [escrow, setEscrow] = useSyncedState(initialEscrow);
  const [deliverables, setDeliverables] = useSyncedState(initialDeliverables);
  const [events, setEvents] = useSyncedState(initialEvents);
  const [jobStatus, setJobStatus] = useSyncedState(job.status);


  const posterInbox = job.isMine && !isStaff;
  const { threads: liveThreads, setThreads } = useChatThreads(job.publicId, initialThreads, posterInbox);
  const threads = useMemo(
    () =>
      [...liveThreads].sort(
        (a, b) => Date.parse(b.lastMessage?.createdAt ?? b.createdAt) - Date.parse(a.lastMessage?.createdAt ?? a.createdAt),
      ),
    [liveThreads],
  );

  const [pickedAppId, setActiveAppId] = useState<string | null>(() => {
    if (!job.isMine) return myApplication?.publicId ?? null;
    if (initialChat && initialThreads.some((t) => t.applicationPublicId === initialChat)) return initialChat;
    return initialThreads[0]?.applicationPublicId ?? null;
  });
  // Fall back to the newest chat if the picked one closes (e.g. offer rejected).
  const activeAppId =
    posterInbox && !threads.some((t) => t.applicationPublicId === pickedAppId)
      ? (threads[0]?.applicationPublicId ?? null)
      : pickedAppId;
  // Mobile shows one pane at a time, like WhatsApp: the list, or the open chat.
  const [mobilePane, setMobilePane] = useState<"list" | "chat">(initialChat ? "chat" : "list");
  const [offerOpen, setOfferOpen] = useState(
    () => (initialThreads.find((t) => t.applicationPublicId === pickedAppId)?.messageCount ?? 1) === 0,
  );

  const activeThread = posterInbox ? (threads.find((t) => t.applicationPublicId === activeAppId) ?? null) : null;
  const activeOfferApp = posterInbox ? (applications.find((a) => a.publicId === activeAppId) ?? null) : null;
  const helperApp =
    !job.isMine && myApplication && (myApplication.status === "pending" || myApplication.status === "accepted")
      ? myApplication
      : null;
  const closedOffers = posterInbox ? applications.filter((a) => a.status === "rejected" || a.status === "withdrawn") : [];

  // Lock money once, then one tap picks a helper from their chat.
  const router = useRouter();
  const showLockCard =
    posterInbox &&
    jobStatus === "open" &&
    (!escrow || ["awaiting_funds", "cancelled", "refunded"].includes(escrow.status));
  const moneyLocked = escrow?.status === "funded";
  // After money lock the request is marked taken (assigned) but picking is still allowed.
  const canPick =
    posterInbox &&
    (jobStatus === "open" || jobStatus === "assigned") &&
    activeOfferApp?.status === "pending";
  const lockRef = useRef<HTMLDivElement>(null);
  const [pickNote, setPickNote] = useState<PortalResult | null>(null);
  const [picking, startPick] = useTransition();

  function pickActive() {
    if (!activeOfferApp || !activeThread) return;
    if (!moneyLocked) {
      setPickNote({
        ok: false,
        message:
          escrow?.status === "awaiting_funds"
            ? "Your payment is still confirming. Approve the prompt on your phone, then tap Pick again."
            : "Lock your money first (above), then tap Pick.",
      });
      lockRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const locked = escrow ? formatTsh(escrow.amountTsh) : "";
    const asked =
      activeOfferApp.proposedTsh != null && escrow && Math.round(activeOfferApp.proposedTsh) !== escrow.amountTsh
        ? `\n\nThey asked ${formatTsh(activeOfferApp.proposedTsh)}. They will be paid the ${locked} you locked, so agree on it in chat first.`
        : "";
    if (!window.confirm(`Pick ${activeThread.counterpartLabel} for this request?${asked}\n\nOther offers will close.`)) return;
    setPickNote(null);
    startPick(async () => {
      const res = await portalPickHelperAction(activeOfferApp.publicId);
      setPickNote(res);
      if (res.ok) {
        const at = new Date().toISOString();
        setJobStatus("assigned");
        setApplications((prev) =>
          prev.map((a) =>
            a.publicId === activeOfferApp.publicId
              ? { ...a, status: "accepted" as const }
              : a.status === "pending"
                ? { ...a, status: "rejected" as const }
                : a,
          ),
        );
        setThreads((prev) =>
          prev.map((t) =>
            t.applicationPublicId === activeOfferApp.publicId
              ? { ...t, status: "accepted" as const }
              : t,
          ),
        );
        if (escrow) {
          setEscrow({
            ...escrow,
            status: "locked",
            applicationId: activeOfferApp.id,
            deliveryDeadlineAt: new Date(Date.now() + ESCROW_DELIVERY_HOURS * 3600 * 1000).toISOString(),
            lockedAt: at,
          });
        }
        window.setTimeout(() => void router.refresh(), 0);
      }
    });
  }

  function selectThread(id: string) {
    setActiveAppId(id);
    setPickNote(null);
    setMobilePane("chat");
    setOfferOpen((threads.find((t) => t.applicationPublicId === id)?.messageCount ?? 1) === 0);
    window.history.replaceState(null, "", `?chat=${id}`);
  }

  // Reflect the open chat's newest message in the list right away (the list poll confirms it).
  const handleActivity = useCallback(
    (appId: string, msgs: PortalJobMessage[]) => {
      const newest = msgs.at(-1);
      if (!newest) return;
      setThreads((prev) =>
        prev.map((t) => {
          if (t.applicationPublicId !== appId) return t;
          if (t.lastMessage && Date.parse(t.lastMessage.createdAt) >= Date.parse(newest.createdAt)) return t;
          return { ...t, lastMessage: { body: newest.body, createdAt: newest.createdAt, isMine: newest.isMine } };
        }),
      );
    },
    [setThreads],
  );

  // Live offers + escrow / activity (chat has its own /api poll — do not drive chat via this).
  useEffect(() => {
    let stopped = false;
    async function sync() {
      const res = await portalJobDetailSyncAction({
        jobPublicId: job.publicId,
        applicationPublicId: activeAppId,
        messagesSinceIso: new Date(0).toISOString(),
      });
      if (stopped || !res.ok) return;
      if (job.isMine) setApplications(res.applications);
      else setMyApplication(res.myApplication);
      if (res.jobStatus) setJobStatus(res.jobStatus);
      setEscrow(res.escrow);
      setDeliverables(res.deliverables);
      setEvents(res.events);
    }
    void sync();
    const pollMs = escrow?.status === "awaiting_funds" ? 2000 : 6000;
    const timer = window.setInterval(() => void sync(), pollMs);
    function onFocus() {
      void sync();
    }
    window.addEventListener("focus", onFocus);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [
    job.publicId,
    job.isMine,
    activeAppId,
    escrow?.status,
    setApplications,
    setMyApplication,
    setJobStatus,
    setEscrow,
    setDeliverables,
    setEvents,
  ]);

  const showApplySlot = !job.isMine && jobStatus === "open" && !myApplication;
  const showAside = !posterInbox && (showApplySlot || Boolean(helperApp));
  const liveJob = jobStatus === job.status ? job : { ...job, status: jobStatus };

  const chatsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (initialChat) chatsRef.current?.scrollIntoView({ block: "start" });
  }, [initialChat]);

  // Phone action bar: the one thing this person should do now (same wording as My requests).
  const now = useNow();
  const escrowRef = useRef<HTMLDivElement>(null);
  const applyRef = useRef<HTMLDivElement>(null);
  const [starting, startStart] = useTransition();
  const [barNote, setBarNote] = useState<string | null>(null);
  const started = events.some((e) => e.eventType === "helper_started");
  const stageInfo: PeerStageInfo = {
    escrowStatus: escrow?.status ?? null,
    pendingOffers: applications.filter((a) => a.status === "pending").length,
    deliveryDeadlineAt: escrow?.deliveryDeadlineAt ?? null,
    reviewDeadlineAt: escrow?.reviewDeadlineAt ?? null,
    revisionNote: escrow?.revisionNote ?? null,
    started,
    payoutStatus: escrow?.payoutStatus ?? null,
  };
  type BarAction = "escrow" | "pick" | "lock" | "start" | "chat" | "apply";
  function runBarAction(action: BarAction) {
    const go = (el: HTMLElement | null) => el?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (action === "escrow") go(escrowRef.current);
    else if (action === "lock") go(lockRef.current);
    else if (action === "apply") go(applyRef.current);
    else if (action === "chat") go(document.getElementById("peer-chat"));
    else if (action === "pick") {
      setMobilePane("list");
      go(chatsRef.current);
    } else if (action === "start" && escrow) {
      startStart(async () => {
        const res = await portalEscrowStartAction(escrow.publicId);
        setBarNote(res.ok ? (res.message ?? null) : toUserError(res.message ?? ""));
        if (res.ok) router.refresh();
      });
    }
  }
  let bar: { stage: PeerStage | null; text?: string; label?: string; action?: BarAction } | null = null;
  if (posterInbox) {
    const stage = posterStage(jobStatus, stageInfo, now);
    const st = escrow?.status;
    if (st === "delivered") bar = { stage, label: "Check & pay", action: "escrow" };
    else if (st === "funded" && stageInfo.pendingOffers > 0) bar = { stage, label: "Pick a helper", action: "pick" };
    else if (showLockCard && stageInfo.pendingOffers > 0 && st !== "awaiting_funds") bar = { stage, label: "Lock money", action: "lock" };
    else bar = { stage };
  } else if (escrow?.isHelper && myApplication) {
    const stage = helperStage(myApplication.status, stageInfo, now);
    if (escrow.status === "locked" && !started) bar = { stage, label: starting ? "Starting…" : "Start job", action: "start" };
    else if (escrow.status === "locked") bar = { stage, label: "Upload files", action: "escrow" };
    else bar = { stage };
  } else if (helperApp) {
    bar = { stage: helperStage(helperApp.status, stageInfo, now), label: "Open chat", action: "chat" };
  } else if (showApplySlot && canUseJobs) {
    bar = {
      stage: null,
      text: `${formatTsh(job.offerTsh)} · ${job.priceMode === "negotiable" ? "negotiable" : "fixed price"}`,
      label: "Send offer",
      action: "apply",
    };
  }
  if (posterInbox && mobilePane === "chat") bar = null;

  // Hide the bar while the section it points to is already on screen (no double buttons).
  const barAction = bar?.action;
  const [visibleTarget, setVisibleTarget] = useState<BarAction | null>(null);
  useEffect(() => {
    if (!barAction || barAction === "start" || typeof IntersectionObserver === "undefined") return;
    const el =
      barAction === "escrow"
        ? escrowRef.current
        : barAction === "lock"
          ? lockRef.current
          : barAction === "apply"
            ? applyRef.current
            : barAction === "pick"
              ? chatsRef.current
              : document.getElementById("peer-chat");
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => setVisibleTarget(entry.isIntersecting ? barAction : null),
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [barAction]);
  const reserveBar = Boolean(bar);
  if (bar?.action && visibleTarget === bar.action) bar = null;

  return (
    <PolicyWall needed={needsPolicy}>
      <div className={`mx-auto max-w-6xl space-y-5 ${reserveBar ? "pb-28 lg:pb-12" : "pb-12"}`}>
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <ol className="text-dash-muted-foreground flex min-w-0 items-center gap-1.5">
            <li>
              <Link href="/portal/jobs" className="hover:text-dash-foreground inline-flex items-center gap-1 font-semibold">
                <IconBack size={14} /> Peer help
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="text-dash-foreground truncate font-semibold">
              {jobRefLabel(job.publicId)}
            </li>
          </ol>
          {!guest ? (
            <Link href="/portal/jobs/mine" className={`${SOFT} !py-1.5 !text-xs`}>
              <IconInbox size={14} /> My requests &amp; offers
            </Link>
          ) : null}
        </nav>

        {guest ? <GuestJoinStrip next={`/portal/jobs/${job.publicId}`} /> : null}

        <div className={`grid gap-6 ${showAside ? "lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)] lg:items-start" : ""}`}>
          <div className="min-w-0 space-y-6">
            <section className={`${CARD} p-5 sm:p-6`}>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <StatusChip status={jobStatus} />
                <span className="bg-dash-muted text-dash-foreground inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold">
                  <IconTag size={11} /> {job.categoryLabel}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
                <h1 className="text-dash-foreground min-w-0 flex-1 basis-72 text-2xl font-bold tracking-tight break-words sm:text-3xl">
                  {job.title}
                </h1>
                <div className="border-dash-border shrink-0 rounded-xl border px-4 py-3 sm:text-right">
                  <p className="text-dash-foreground text-2xl leading-none font-bold tabular-nums">{formatTsh(job.offerTsh)}</p>
                  <p className="text-dash-muted-foreground mt-1 text-xs">{job.priceMode === "negotiable" ? "Negotiable" : "Fixed offer"}</p>
                </div>
              </div>
              <div className="mt-4 flex items-center gap-2.5">
                <Avatar name={job.posterLabel || "Student"} size={36} />
                <div className="min-w-0">
                  <p className="text-dash-foreground truncate text-sm font-semibold">
                    {job.posterLabel}
                    {job.isMine ? <span className="text-dash-muted-foreground font-normal"> (you)</span> : null}
                  </p>
                  <p className="text-dash-muted-foreground flex items-center gap-1 text-xs">
                    <IconClock size={12} /> Posted {formatDate(job.createdAt)}
                  </p>
                </div>
              </div>
              <div className="border-dash-border mt-5 border-t pt-5">
                <h2 className="text-dash-muted-foreground text-[11px] font-semibold tracking-[0.16em] uppercase">Details</h2>
                <p className="text-dash-foreground mt-2 leading-relaxed break-words whitespace-pre-wrap">{job.description}</p>
              </div>
              {job.isMine ? <OwnerTools job={liveJob} canManage={canUseJobs} /> : null}
            </section>

            {showLockCard ? (
              <div ref={lockRef} className="scroll-mt-24">
                <LockMoneyCard
                  job={job}
                  awaiting={escrow?.status === "awaiting_funds"}
                  hasOffers={threads.length > 0}
                  onEscrowChange={(next, jobSt) => {
                    if (next) setEscrow(next);
                    if (jobSt) setJobStatus(jobSt);
                  }}
                />
              </div>
            ) : escrow ? (
              <div ref={escrowRef} className="scroll-mt-24">
                <JobEscrowPanel
                  escrow={escrow}
                  deliverables={deliverables}
                  events={events}
                  peerPayoutSaved={peerPayoutSaved}
                  savedPayout={savedPayout}
                  isStaff={isStaff}
                />
              </div>
            ) : null}

          {myApplication && !escrow?.isHelper ? (
            <section className={`${CARD} p-5`} aria-label="Your offer">
              {(() => {
                const stage = helperStage(myApplication.status, stageInfo, now);
                return (
                  <>
                    <p className="text-dash-muted-foreground text-[11px] font-semibold tracking-[0.16em] uppercase">Your offer</p>
                    <p className="text-dash-foreground mt-1 text-base font-bold">{stage.label}</p>
                    <p className="text-dash-muted-foreground mt-0.5 text-sm">{stage.next}</p>
                  </>
                );
              })()}
              <blockquote className="border-dash-border text-dash-foreground mt-4 border-l-2 pl-3 text-sm leading-relaxed whitespace-pre-wrap">
                {myApplication.message}
              </blockquote>
              <p className="text-dash-muted-foreground mt-3 text-xs">
                Sent {formatDate(myApplication.createdAt)}
                {myApplication.proposedTsh != null ? (
                  <>
                    {" "}
                    · your price <span className="text-dash-foreground font-semibold">{formatTsh(myApplication.proposedTsh)}</span>
                  </>
                ) : null}
              </p>
            </section>
          ) : null}

            {posterInbox ? (
              <section ref={chatsRef} id="peer-chat" className="scroll-mt-24 space-y-2">
                <p className="text-dash-muted-foreground text-xs">
                  {moneyLocked ? (
                    <>
                      Money locked. Open the chat of the helper you want and tap{" "}
                      <span className="text-dash-foreground font-semibold">Pick</span>. Other offers close automatically.
                    </>
                  ) : (
                    <>
                      Chat with any helper. Lock your money once, then tap{" "}
                      <span className="text-dash-foreground font-semibold">Pick</span> in the chat of the helper you want.
                    </>
                  )}
                </p>
                <div className={`${CARD} grid h-[min(40rem,calc(100dvh-7rem))] grid-rows-[minmax(0,1fr)] overflow-hidden lg:grid-cols-[20rem_minmax(0,1fr)] ${mobilePane === "list" ? "max-lg:h-auto max-lg:max-h-[min(40rem,calc(100dvh-7rem))]" : ""}`}>
                  <div className={`border-dash-border min-h-0 flex-col lg:flex lg:border-r ${mobilePane === "chat" ? "hidden" : "flex"}`}>
                    <ChatThreadList
                      threads={threads}
                      activeId={activeAppId}
                      onSelect={selectThread}
                      title={`Helpers (${threads.length})`}
                      />
                    </div>
                  <div className={`min-h-0 flex-col lg:flex ${mobilePane === "list" ? "hidden" : "flex"}`}>
                    {activeThread ? (
                      <>
                        <div className="border-dash-border flex items-center gap-3 border-b px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => setMobilePane("list")}
                            aria-label="Back to chats"
                            className="text-dash-muted-foreground hover:text-dash-foreground -ml-1 rounded-full p-1 lg:hidden"
                          >
                            <IconBack size={18} />
                          </button>
                          <Avatar name={activeThread.counterpartLabel} size={36} />
                          <div className="min-w-0 flex-1">
                            <p className="text-dash-foreground truncate text-sm font-bold">{activeThread.counterpartLabel}</p>
                            <p className="text-dash-muted-foreground truncate text-[11px]">
                              {activeThread.status === "accepted" ? "Hired" : "Offer pending"}
                              {activeThread.proposedTsh != null ? ` · proposed ${formatTsh(activeThread.proposedTsh)}` : ""}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setOfferOpen((v) => !v)}
                            aria-pressed={offerOpen}
                            className={`${SOFT} !px-3 !py-1.5 !text-xs`}
                          >
                            {offerOpen ? "Hide offer" : "Offer"}
                          </button>
                          {canPick ? (
                            <button
                              type="button"
                              onClick={pickActive}
                              disabled={picking}
                              className={`${moneyLocked ? PRIMARY : SOFT} !px-3 !py-1.5 !text-xs`}
                            >
                              <IconCheck size={13} /> {picking ? "Picking…" : "Pick"}
                            </button>
                          ) : null}
                        </div>
                        {pickNote ? (
                          <p
                            role="status"
                            className={`border-dash-border border-b px-3 py-2 text-xs ${pickNote.ok ? "text-emerald-700" : "text-red-600"}`}
                          >
                            {pickNote.ok ? pickNote.message : toUserError(pickNote.message ?? "")}
                          </p>
                        ) : null}
                        {offerOpen && activeOfferApp ? (
                          <div className="border-dash-border bg-dash-muted/20 max-h-[45%] shrink-0 overflow-y-auto border-b p-3">
                            <ApplicationRow app={activeOfferApp} />
                          </div>
                        ) : null}
                        <MessageThread
                          key={activeThread.applicationPublicId}
                          embedded
                          paneOpen={mobilePane === "chat"}
                          applicationPublicId={activeThread.applicationPublicId}
                          initialMessages={messagesByApplicationPublicId[activeThread.applicationPublicId] ?? []}
                          canSend={canUseJobs}
                          onActivity={(msgs) => handleActivity(activeThread.applicationPublicId, msgs)}
                        />
                      </>
                    ) : (
                      <div className="text-dash-muted-foreground flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-sm">
                        <IconChat size={26} />
                        {threads.length ? "Pick a helper to open the chat." : "No offers yet. Helpers who offer will show up here."}
                      </div>
                    )}
                  </div>
                </div>
                {closedOffers.length ? (
                  <details className="group">
                    <summary className="text-dash-muted-foreground hover:text-dash-foreground cursor-pointer text-xs font-semibold">
                      Closed offers ({closedOffers.length})
                    </summary>
                    <div className="mt-3 space-y-3">
                      {closedOffers.map((app) => (
                        <ApplicationRow key={app.id} app={app} />
                      ))}
                    </div>
                  </details>
                ) : null}
            </section>
          ) : null}

          {showApplySlot ? (
              <div ref={applyRef} className="scroll-mt-24 lg:hidden">{canUseJobs ? <ApplyForm job={job} /> : <JobsPlanGate action="apply" guest={guest} />}</div>
          ) : null}
        </div>

        <aside className="lg:sticky lg:top-24">
          {showApplySlot ? (
              <div className="hidden lg:block">{canUseJobs ? <ApplyForm job={job} /> : <JobsPlanGate action="apply" guest={guest} />}</div>
          ) : null}
            {helperApp ? (
              <div id="peer-chat" className="scroll-mt-24">
                <MessageThread
                  key={helperApp.publicId}
                  applicationPublicId={helperApp.publicId}
                  initialMessages={messagesByApplicationPublicId[helperApp.publicId] ?? []}
                  threadFor={job.posterLabel}
                  canSend={false}
                  unlockOnReply={canUseJobs}
                />
              </div>
            ) : null}
        </aside>
      </div>
      </div>

      {bar ? (
        <div className="border-dash-border bg-dash-card/95 supports-[backdrop-filter]:bg-dash-card/85 fixed inset-x-0 bottom-0 z-30 border-t px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-16px_rgba(15,23,42,0.45)] backdrop-blur-md lg:hidden">
          <div className="mx-auto flex max-w-xl items-center gap-3">
            <div className="min-w-0 flex-1" role="status">
              {bar.stage ? (
                <>
                  <p className="text-dash-foreground truncate text-sm font-bold">{bar.stage.label}</p>
                  <p className="text-dash-muted-foreground line-clamp-2 text-xs leading-snug">{barNote ?? bar.stage.next}</p>
                </>
              ) : (
                <p className="text-dash-foreground text-sm font-bold tabular-nums">{bar.text}</p>
              )}
            </div>
            {bar.label && bar.action ? (
              <button type="button" onClick={() => runBarAction(bar.action!)} disabled={starting} className={`${PRIMARY} shrink-0 !px-4 !py-2.5`}>
                {bar.label}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </PolicyWall>
  );
}

/** Poster's request tools, shown as a footer row inside the request card. */
function OwnerTools({ job, canManage }: { job: PortalJob; canManage: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<PortalResult | null>(null);
  const canEdit = canManage && job.status === "open";
  const isOpen = job.status === "open";

  return (
    <div className="border-dash-border mt-5 space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center gap-2">
        {canEdit ? (
          <button type="button" onClick={() => setEditing((v) => !v)} aria-expanded={editing} className={`${SOFT} !px-3.5 !py-1.5 !text-xs`}>
            <IconEdit size={14} /> {editing ? "Close edit" : "Edit"}
          </button>
        ) : null}
        {isOpen ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (!window.confirm("Close this request without picking a helper? It will leave the open list.")) return;
              setStatus(null);
              startTransition(async () => {
                const res = await portalMarkJobTakenAction(job.publicId);
                setStatus(res);
                if (res.ok) router.refresh();
              });
            }}
            className={`${SOFT} !px-3.5 !py-1.5 !text-xs`}
          >
            <IconCheck size={14} /> {pending ? "Saving…" : "Close request"}
          </button>
        ) : null}
        {canManage ? (
          <span className="ml-auto">
            <DeleteJobButton jobPublicId={job.publicId} redirectTo="/portal/jobs/mine" />
          </span>
        ) : null}
      </div>
      {status && !status.ok ? <p className="text-xs text-red-600">{toUserError(status.message ?? "")}</p> : null}
      {!canManage ? <p className="text-dash-muted-foreground text-xs">Editing and deleting need an active Nexis Desk plan.</p> : null}
      {editing && canEdit ? <EditJobForm job={job} onDone={() => setEditing(false)} /> : null}
    </div>
  );
}

/** Offer form with labels and a short "what happens next". */
function ApplyForm({ job }: { job: PortalJob }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<PortalResult | null>(null);

  return (
    <form
      className={`${CARD} grid gap-4 p-5`}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setStatus(null);
        startTransition(async () => {
          const proposed = fd.get("proposedTsh");
          const res = await portalApplyJobAction({
            jobPublicId: job.publicId,
            message: String(fd.get("message") ?? ""),
            proposedTsh: proposed ? Number(proposed) : null,
          });
          setStatus(res);
          if (res.ok) router.refresh();
        });
      }}
    >
      <div>
        <h2 className="text-dash-foreground text-base font-bold">Offer to help</h2>
        <p className="text-dash-muted-foreground mt-0.5 text-xs">Anonymous · the poster sees your helper name only</p>
      </div>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="offer-message" hint="10+ characters">
          How you can help
        </FieldLabel>
        <textarea
          id="offer-message"
          name="message"
          required
          minLength={10}
          rows={4}
          className={INPUT}
          placeholder="Your experience with this kind of task, how long you need, and what you'll deliver."
        />
      </div>
      {job.priceMode === "negotiable" ? (
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="offer-price" hint="optional">
            Your price
          </FieldLabel>
          <div className="relative">
            <span className="text-dash-muted-foreground pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold">
              TSh
            </span>
            <input
              id="offer-price"
              name="proposedTsh"
              type="number"
              inputMode="numeric"
              min={500}
              step={100}
              className={`${INPUT} pl-12`}
              placeholder={String(job.offerTsh)}
            />
          </div>
        </div>
      ) : (
        <p className="text-dash-muted-foreground text-xs">
          Fixed price: <span className="text-dash-foreground font-semibold">{formatTsh(job.offerTsh)}</span>
        </p>
      )}
      <button type="submit" className={PRIMARY} disabled={pending}>
        <IconSend size={15} /> {pending ? "Sending…" : "Send offer"}
      </button>
      {status ? (
        <p role="status" className={`text-xs ${status.ok ? "text-dash-foreground" : "text-red-600"}`}>
          {status.ok ? status.message : toUserError(status.message ?? "")}
        </p>
      ) : null}
      <ol className="border-dash-border text-dash-muted-foreground grid gap-1.5 border-t pt-3 text-xs">
        <li>1. The poster chats with you about the task.</li>
        <li>2. If they pick you, their money is locked first.</li>
        <li>3. You do the work and get paid when they approve.</li>
      </ol>
    </form>
  );
}

function ApplicationRow({ app }: { app: PortalJobApplication }) {
  return (
    <article className={`${CARD} p-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Avatar name={app.applicantLabel || "Helper"} size={32} />
          <div>
            <p className="text-dash-foreground text-sm font-semibold">{app.applicantLabel}</p>
            <p className="text-dash-muted-foreground text-[11px]">{formatDateTime(app.createdAt)}</p>
          </div>
        </div>
        <StatusChip status={app.status} />
      </div>
      <p className="text-dash-muted-foreground mt-3 text-sm leading-relaxed">{app.message}</p>
      {app.proposedTsh != null ? <p className="text-dash-foreground mt-2 text-xs font-semibold">Proposed {formatTsh(app.proposedTsh)}</p> : null}
    </article>
  );
}

/** Poster: lock the request's money once. After that, any chat has a one-tap Pick. */
function LockMoneyCard({
  job,
  awaiting,
  hasOffers,
  onEscrowChange,
}: {
  job: PortalJob;
  awaiting: boolean;
  hasOffers: boolean;
  onEscrowChange?: (escrow: PortalJobEscrow | null, jobStatus?: JobStatus) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<(PortalResult & { awaitingPayment?: boolean }) | null>(null);
  const [network, setNetwork] = useState<string>(PAYMENT_NETWORKS[0]);
  const [phone, setPhone] = useState("");
  const waiting = awaiting || Boolean(status?.ok && status.awaitingPayment);

  // Light poll while PIN confirms — no full page reload each tick.
  useEffect(() => {
    if (!waiting) return;
    let stopped = false;
    async function poll() {
      const res = await portalJobDetailSyncAction({ jobPublicId: job.publicId });
      if (stopped || !res.ok) return;
      onEscrowChange?.(res.escrow, res.jobStatus);
      if (res.escrow?.status === "funded") {
        setStatus({ ok: true, message: "Money locked. Pick a helper in Chats." });
        void router.refresh();
      }
    }
    void poll();
    const tick = window.setInterval(() => void poll(), 2000);
    return () => {
      stopped = true;
      window.clearInterval(tick);
    };
  }, [waiting, job.publicId, onEscrowChange, router]);

  return (
    <section className={`${CARD} p-5`}>
      <div className="flex items-start gap-3">
        <span className="bg-dash-muted text-dash-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
          <IconLock size={18} />
        </span>
        <div className="min-w-0">
          <h2 className="text-dash-foreground text-base font-bold">
            {waiting ? "Waiting for your payment…" : `Lock ${formatTsh(job.offerTsh)} to pick a helper`}
          </h2>
          <p className="text-dash-muted-foreground mt-1 text-sm leading-relaxed">
            {waiting
              ? "Enter your PIN on the phone prompt. This page updates by itself once the money is locked."
              : `Your money goes into Honic escrow, not to anyone yet. Then pick ${hasOffers ? "any helper" : "a helper"} with one tap in their chat. The helper is paid only after you approve the work.`}
          </p>
      </div>
      </div>
      <form
        className="mt-3"
        onSubmit={(e) => {
          e.preventDefault();
            setStatus(null);
            startTransition(async () => {
            const res = await portalLockJobMoneyAction(job.publicId, network, phone);
              setStatus(res);
            if (res.ok && !res.awaitingPayment) void router.refresh();
            });
          }}
        >
        <div className="grid gap-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto] sm:items-end">
          <select className={INPUT} value={network} onChange={(e) => setNetwork(e.target.value)} aria-label="Mobile money">
            {PAYMENT_NETWORKS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <input
            className={INPUT}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="07XXXXXXXX"
            inputMode="tel"
            aria-label="Phone number"
            required
          />
          <button type="submit" className={PRIMARY} disabled={pending}>
            <IconWallet size={15} /> {pending ? "Sending prompt…" : waiting ? "Send prompt again" : `Lock ${formatTsh(job.offerTsh)}`}
        </button>
        </div>
      </form>
      {status ? (
        <p role="status" className={`mt-2 text-xs ${status.ok ? "text-emerald-700" : "text-red-600"}`}>
          {status.ok ? status.message : toUserError(status.message ?? "")}
        </p>
      ) : null}
    </section>
  );
}

function mergeJobMessages(prev: PortalJobMessage[], incoming: PortalJobMessage[]): PortalJobMessage[] {
  if (!incoming.length) return prev;
  const byId = new Map(prev.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function MessageThread({
  applicationPublicId,
  initialMessages,
  threadFor,
  canSend: canSendNow,
  unlockOnReply = false,
  embedded = false,
  paneOpen = true,
  onActivity,
}: {
  applicationPublicId: string;
  initialMessages: PortalJobMessage[];
  threadFor?: string;
  canSend: boolean;
  /** Helper side: sending opens as soon as the poster's first reply arrives. */
  unlockOnReply?: boolean;
  /** Rendered inside the inbox pane (parent draws the card and header). */
  embedded?: boolean;
  /** Changes when a mobile pane is shown, so read-marking re-checks visibility. */
  paneOpen?: boolean;
  onActivity?: (messages: PortalJobMessage[]) => void;
}) {
  const [status, setStatus] = useState<PortalResult | null>(null);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState(initialMessages);
  const listRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const lastRef = useRef(initialMessages.at(-1)?.createdAt ?? new Date(0).toISOString());
  const appBootRef = useRef(applicationPublicId);
  const onActivityRef = useRef(onActivity);
  useEffect(() => {
    onActivityRef.current = onActivity;
  });

  const otherSideReplied = messages.some((m) => !m.isMine);
  const canSend = canSendNow || (unlockOnReply && otherSideReplied);
  const waitingForPoster = unlockOnReply && !otherSideReplied;

  // Drop any leftover Realtime channels from older peer-help builds (shared Supabase singleton).
  useEffect(() => {
    const client = getSupabaseBrowserClient();
    if (!client) return;
    for (const ch of client.getChannels()) {
      if (ch.topic.includes("peer-help-chat")) {
        void client.removeChannel(ch);
      }
    }
  }, [applicationPublicId]);

  // Only reset when switching threads — never clobber optimistic bubbles from parent polls.
  useEffect(() => {
    if (appBootRef.current === applicationPublicId) return;
    appBootRef.current = applicationPublicId;
    setMessages(initialMessages);
    lastRef.current = initialMessages.at(-1)?.createdAt ?? new Date(0).toISOString();
    setDraft("");
    setStatus(null);
    // intentionally only when the thread id changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applicationPublicId]);

  const applyIncoming = useCallback((incoming: PortalJobMessage[]) => {
    if (!incoming.length) return;
    const newest = incoming[incoming.length - 1].createdAt;
    if (newest > lastRef.current) lastRef.current = newest;
    setMessages((prev) => {
      const withoutDupTemps = prev.filter((m) => {
        if (!String(m.id).startsWith("temp-")) return true;
        return !incoming.some((n) => n.isMine && n.body === m.body);
      });
      return mergeJobMessages(withoutDupTemps, incoming);
    });
  }, []);

  // Cursor = newest message we hold, so nothing sent between page load and the first poll is missed.
  const sync = useCallback(async () => {
    try {
      const url = new URL("/api/portal/jobs/messages", window.location.origin);
      url.searchParams.set("applicationPublicId", applicationPublicId);
      url.searchParams.set("sinceIso", lastRef.current);
      const res = await fetch(url.toString(), { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; messages?: PortalJobMessage[] };
      if (data.ok && data.messages?.length) applyIncoming(data.messages);
    } catch {
      /* transient — next tick retries */
    }
  }, [applicationPublicId, applyIncoming]);

  useEffect(() => {
    function tick() {
      if (!document.hidden) void sync();
    }
    tick();
    const timer = window.setInterval(tick, 1000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [sync]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, applicationPublicId]);

  useEffect(() => {
    onActivityRef.current?.(messages);
  }, [messages]);

  // Mark read only while this chat is actually on screen (hidden mobile panes have no offsetParent).
  useEffect(() => {
    function markIfVisible() {
      const newest = [...messages].reverse().find((m) => !String(m.id).startsWith("temp-"));
      if (!newest || document.hidden || !listRef.current?.offsetParent) return;
      markThreadRead(applicationPublicId, newest.createdAt);
    }
    markIfVisible();
    window.addEventListener("focus", markIfVisible);
    document.addEventListener("visibilitychange", markIfVisible);
    window.addEventListener("resize", markIfVisible);
    return () => {
      window.removeEventListener("focus", markIfVisible);
      document.removeEventListener("visibilitychange", markIfVisible);
      window.removeEventListener("resize", markIfVisible);
    };
  }, [messages, applicationPublicId, paneOpen]);

  function send() {
    if (!canSend) return;
    const body = draft.trim();
    if (!body) return;
    setStatus(null);

    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const optimistic: PortalJobMessage = {
      id: tempId,
      senderPublicId: "me",
      senderLabel: "You",
      body,
      createdAt: new Date().toISOString(),
      isMine: true,
    };

    // Bubble shows and the box clears at once; the keyboard stays up for the next message.
        setDraft("");
    setMessages((prev) => [...prev, optimistic]);

    draftRef.current?.focus();

    // Send in background - no UI blocking
    void (async () => {
      try {
        const res = await fetch("/api/portal/jobs/messages", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ applicationPublicId, body }),
        });
        const data = (await res.json().catch(() => null)) as
          | { ok?: boolean; message?: string; chat?: PortalJobMessage }
          | null;
        if (res.ok && data?.ok && data.chat) {
          // Don't move the poll cursor here: an incoming message older than ours may not be fetched yet.
          setMessages((prev) => mergeJobMessages(prev.filter((m) => m.id !== tempId), [data.chat!]));
        } else {
          // Network error: remove temp message and show error
          setMessages((prev) => prev.filter((m) => m.id !== tempId));
          setDraft(body);
          setStatus({ ok: false, message: data?.message || "Could not send. Try again." });
          // Refocus on error so user can retry
          draftRef.current?.focus();
        }
      } catch {
        // Network error: remove temp message and show error
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setDraft(body);
        setStatus({ ok: false, message: "Could not send. Try again." });
        // Refocus on error so user can retry
        draftRef.current?.focus();
      }
    })();
  }

  return (
    <section
      data-peer-help-chat="poll-v4"
      className={
        embedded
          ? "flex min-h-0 flex-1 flex-col"
          : `${CARD} flex h-[min(34rem,75vh)] flex-col overflow-hidden lg:h-[min(36rem,calc(100vh-8rem))]`
      }
    >
      <header className={`border-dash-border items-center justify-between gap-2 border-b px-4 py-3 ${embedded ? "hidden" : "flex"}`}>
        <div className="flex items-center gap-2">
          <span className="bg-dash-accent/10 text-dash-accent flex h-9 w-9 items-center justify-center rounded-full">
            <IconChat size={17} />
          </span>
        <div>
            <p className="text-dash-foreground text-sm font-bold">{threadFor ? `Chat · ${threadFor}` : "Chat"}</p>
          <p className="text-dash-muted-foreground text-[11px]">
              {canSend ? "Anonymous · instant send" : "View only on the free plan"}
          </p>
        </div>
        </div>
      </header>

      <div ref={listRef} className="bg-dash-muted/30 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {!messages.length ? (
          <p className="text-dash-muted-foreground py-10 text-center text-sm">
            {canSend ? "No messages yet. Say hello below." : "No messages yet."}
            </p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`flex items-end gap-2 ${m.isMine ? "justify-end" : "justify-start"}`}>
              {!m.isMine ? <Avatar name={m.senderLabel || "?"} size={26} /> : null}
              <div
                className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${
                  m.isMine ? "bg-dash-accent rounded-br-md text-white" : "border-dash-border bg-dash-card text-dash-foreground rounded-bl-md border"
                }`}
              >
                <p className={`text-[10px] font-semibold ${m.isMine ? "text-white/75" : "text-dash-muted-foreground"}`}>
                  {m.isMine ? "You" : m.senderLabel}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap leading-relaxed">{m.body}</p>
                <p className={`mt-1 text-right text-[10px] tabular-nums ${m.isMine ? "text-white/70" : "text-dash-muted-foreground"}`}>
                  {formatDateTime(m.createdAt)}
                </p>
              </div>
            </div>
          ))
        )}
      </div>

      <form
        className="border-dash-border border-t px-3 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        {!canSend && waitingForPoster ? (
          <div className="flex items-center gap-2 rounded-xl bg-sky-500/10 px-3 py-2.5 text-xs text-sky-900 dark:text-sky-200">
            <IconClock size={14} /> Waiting for the poster to reply. You can chat once they answer.
            </div>
        ) : !canSend ? (
          <div className="border-dash-border bg-dash-muted/40 flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5">
            <p className="text-dash-muted-foreground flex items-center gap-2 text-xs">
              <IconLock size={14} className="shrink-0" /> Messaging is part of the paid plan.
            </p>
            <Link href="/portal/packs#plans" className="text-dash-accent text-xs font-semibold">
              See plans
            </Link>
          </div>
        ) : (
          <>
            <div className="border-dash-border bg-dash-canvas flex items-end gap-2 rounded-2xl border px-2 py-1.5">
              <textarea
                ref={draftRef}
                name="body"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={1}
                maxLength={2000}
                placeholder="Message…"
                className="text-dash-foreground placeholder:text-dash-muted-foreground max-h-28 min-h-[2.25rem] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                aria-label="Send message"
                className="bg-dash-accent flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white transition disabled:opacity-40"
              >
                <IconSend size={16} />
              </button>
            </div>
            {status && !status.ok ? <p className="mt-2 text-xs text-red-600">{toUserError(status.message ?? "")}</p> : null}
          </>
        )}
      </form>
    </section>
  );
}
