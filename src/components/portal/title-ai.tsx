"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";

import { EXTRA_TITLE_HIDE_FEE_TSH, HIDE_PACK_COUNT, HIDE_PACK_TSH, PAID_PLAN_FREE_HIDES } from "@/lib/portal/config";
import {
  titleDetailHref,
  type TitleListFilters,
} from "@/lib/portal/title-list-filters";

type Pick = {
  id: string;
  title: string;
  why: string;
  courseCode: string | null;
  yearLabel: string;
};
type AiResponse = {
  ok: boolean;
  message?: string;
  intro?: string;
  picks?: Pick[];
  answer?: string;
  left?: number;
  limit?: number;
  guest?: boolean;
  needAccount?: boolean;
  upgrade?: boolean;
};

const DISCLAIMER = "AI suggestion. Check it with your supervisor.";

async function askAi(body: Record<string, string>): Promise<AiResponse> {
  try {
    const res = await fetch("/api/portal/title-ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as AiResponse | null;
    return data ?? { ok: false, message: "AI help failed. Try again." };
  } catch {
    return {
      ok: false,
      message: "No connection. Check your internet and try again.",
    };
  }
}

export function SparkIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 3.5l1.7 4.6a2 2 0 001.2 1.2l4.6 1.7-4.6 1.7a2 2 0 00-1.2 1.2L12 18.5l-1.7-4.6a2 2 0 00-1.2-1.2L4.5 11l4.6-1.7a2 2 0 001.2-1.2L12 3.5zM19 17l.6 1.4 1.4.6-1.4.6L19 21l-.6-1.4L17 19l1.4-.6L19 17z"
      />
    </svg>
  );
}

function Dots() {
  return (
    <span className="inline-flex items-center gap-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="bg-dash-muted-foreground h-1.5 w-1.5 animate-bounce rounded-full motion-reduce:animate-none"
          style={{ animationDelay: `${i * 120}ms` }}
        />
      ))}
    </span>
  );
}

/** Renders the AI's plain text: "- " and "1." lines become lists, **x** becomes bold. */
export function AiText({ text }: { text: string }) {
  const bold = (line: string): ReactNode[] =>
    line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? (
        <strong key={i} className="text-dash-foreground font-semibold">
          {part.slice(2, -2)}
        </strong>
      ) : (
        <span key={i}>{part}</span>
      ),
    );
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    blocks.push(
      <Tag
        key={blocks.length}
        className={`${list.ordered ? "list-decimal" : "list-disc"} space-y-1.5 pl-5`}
      >
        {list.items.map((item, i) => (
          <li key={i}>{bold(item)}</li>
        ))}
      </Tag>,
    );
    list = null;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      const ordered = Boolean(numbered);
      if (list && list.ordered !== ordered) flush();
      list ??= { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]);
      continue;
    }
    flush();
    blocks.push(<p key={blocks.length}>{bold(line)}</p>);
  }
  flush();
  return (
    <div className="text-dash-foreground space-y-2.5 text-sm leading-relaxed break-words">
      {blocks}
    </div>
  );
}

function LeftNote({ data }: { data: AiResponse | null }) {
  if (!data?.ok || data.left == null || data.guest) return null;
  return (
    <span className="text-dash-muted-foreground text-xs tabular-nums">
      {data.left} of {data.limit} AI answers left today
    </span>
  );
}

function AccountAsk({ next }: { next: string }) {
  return (
    <div className="border-dash-border bg-dash-muted/60 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3">
      <p className="text-dash-foreground text-sm">
        Create a free account to keep asking: 5 AI answers a day.
      </p>
      <Link
        href={`/portal?auth=signup&next=${encodeURIComponent(next)}`}
        className="bg-dash-accent text-white dark:text-slate-950 inline-flex items-center rounded-lg px-3.5 py-2 text-xs font-semibold"
      >
        Create free account
      </Link>
    </div>
  );
}

function ErrorLine({ data, next }: { data: AiResponse; next: string }) {
  return (
    <>
      <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-300">
        {data.message ?? "AI help failed. Try again."}
        {data.upgrade ? (
          <>
            {" "}
            <Link
              href="/portal/packs#plans"
              className="text-dash-foreground font-semibold underline"
            >
              See plans
            </Link>
          </>
        ) : null}
      </p>
      {data.needAccount ? <AccountAsk next={next} /> : null}
    </>
  );
}

const EXAMPLES = [
  "Solar and IoT, cheap parts",
  "Naomba title ya energy ya bei rahisi",
  "Health app for clinics",
  "How do I choose a good title?",
];

/** Titles list: describe what you like, AI picks titles from the catalogue. */
export function TitleAiSearch({
  guest,
  listFilters,
  openIds,
}: {
  guest: boolean;
  listFilters: TitleListFilters;
  /** Guests can only open the preview titles; other picks lead to sign-up. */
  openIds?: ReadonlySet<string> | null;
}) {
  const [wish, setWish] = useState("");
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<AiResponse | null>(null);
  const [asked, setAsked] = useState("");

  async function run(value: string) {
    const text = value.trim();
    if (text.length < 3 || busy) return;
    setBusy(true);
    setAsked(text);
    setData(await askAi({ mode: "match", text }));
    setBusy(false);
  }

  return (
    <section
      aria-label="Find titles with AI"
      className="border-dash-border bg-dash-card mb-3 rounded-2xl border p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-dash-foreground flex items-center gap-2 text-sm font-semibold">
          <span className="bg-dash-accent/15 text-dash-accent ring-dash-accent/25 inline-flex h-8 w-8 items-center justify-center rounded-lg ring-1">
            <SparkIcon />
          </span>
          Find titles with AI
        </h2>
        {guest ? (
          <span className="text-dash-muted-foreground text-xs">1 free try</span>
        ) : (
          <LeftNote data={data} />
        )}
      </div>
      <form
        className="mt-3 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          void run(wish);
        }}
      >
        <input
          value={wish}
          onChange={(e) => setWish(e.target.value)}
          maxLength={300}
          placeholder="Ask in English or Swahili, e.g. naomba title ya energy ya bei rahisi"
          aria-label="Ask AI about titles"
          className="border-dash-border bg-dash-canvas text-dash-foreground placeholder:text-dash-muted-foreground focus:border-dash-accent min-w-0 flex-1 rounded-xl border px-3.5 py-2.5 text-sm outline-none"
        />
        <button
          type="submit"
          disabled={busy || wish.trim().length < 3}
          className="bg-dash-accent text-white dark:text-slate-950 inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm transition hover:opacity-90 disabled:opacity-50"
        >
          <SparkIcon /> {busy ? "Finding…" : "Ask AI"}
        </button>
      </form>
      {!data && !busy ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => {
                setWish(example);
                void run(example);
              }}
              className="border-dash-border text-dash-muted-foreground hover:text-dash-foreground hover:bg-dash-muted rounded-full border px-2.5 py-1 text-xs"
            >
              {example}
            </button>
          ))}
        </div>
      ) : null}

      {busy ? (
        <p
          className="text-dash-muted-foreground mt-4 flex items-center gap-2 text-sm"
          role="status"
        >
          <Dots /> Reading the catalogue for “{asked}”…
        </p>
      ) : data && !data.ok ? (
        <ErrorLine data={data} next="/portal/titles" />
      ) : data?.ok ? (
        <div className="mt-4">
          <AiText text={data.intro ?? ""} />
          {data.picks?.length ? (
            <ol className="mt-3 grid gap-2">
              {data.picks.map((pick, i) => {
                const locked = guest && !openIds?.has(pick.id);
                const href = titleDetailHref(pick.id, listFilters);
                return (
                  <li key={pick.id}>
                    <Link
                      href={
                        locked
                          ? `/portal?auth=signup&next=${encodeURIComponent(href)}`
                          : href
                      }
                      className="border-dash-border hover:border-dash-accent/60 hover:bg-dash-muted/50 group flex gap-3 rounded-xl border px-3.5 py-3 transition-colors"
                    >
                      <span className="bg-dash-accent/15 text-dash-accent inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums">
                        {i + 1}
                      </span>
                      <span className="min-w-0">
                        <span className="text-dash-foreground block text-sm leading-snug font-semibold group-hover:underline">
                          {pick.title}
                        </span>
                        {pick.why ? (
                          <span className="text-dash-muted-foreground mt-0.5 block text-xs leading-relaxed">
                            {pick.why}
                          </span>
                        ) : null}
                        {locked ? (
                          <span className="text-dash-foreground mt-1 block text-xs font-semibold">
                            Create a free account to open →
                          </span>
                        ) : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-dash-muted-foreground text-xs">{DISCLAIMER}</p>
            <button
              type="button"
              onClick={() => {
                setData(null);
                setWish("");
              }}
              className="text-dash-muted-foreground hover:text-dash-foreground text-xs font-semibold"
            >
              Clear
            </button>
          </div>
          {data.guest ? <AccountAsk next="/portal/titles" /> : null}
        </div>
      ) : null}
    </section>
  );
}

const QUICK: { mode: "explain" | "mine" | "parts" | "panel"; label: string }[] =
  [
    { mode: "explain", label: "Explain simply" },
    { mode: "mine", label: "How do I make it mine?" },
    { mode: "parts", label: "Parts and difficulty" },
    { mode: "panel", label: "What will the panel ask?" },
  ];

/** Title page: quick AI help about this one title. */
export function TitleAiHelp({
  titleId,
  guest,
  next,
  isMine = false,
  isHidden = false,
  canChoose = true,
}: {
  titleId: string;
  guest: boolean;
  next: string;
  isMine?: boolean;
  isHidden?: boolean;
  canChoose?: boolean;
}) {
  const [showMine, setShowMine] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [data, setData] = useState<AiResponse | null>(null);
  const [heading, setHeading] = useState("");
  const [question, setQuestion] = useState("");

  async function run(mode: string, label: string, text = "") {
    if (busy) return;
    setShowMine(false);
    setBusy(mode);
    setHeading(label);
    setData(await askAi({ mode, titleId, text }));
    setBusy(null);
  }

  return (
    <section
      id="ai"
      aria-label="Ask AI about this title"
      className="border-dash-border bg-dash-card mt-8 scroll-mt-28 rounded-2xl border p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-dash-foreground flex items-center gap-2 text-sm font-semibold">
          <span className="bg-dash-accent/15 text-dash-accent ring-dash-accent/25 inline-flex h-8 w-8 items-center justify-center rounded-lg ring-1">
            <SparkIcon />
          </span>
          Ask AI about this title
        </h2>
        {guest ? (
          <span className="text-dash-muted-foreground text-xs">1 free try</span>
        ) : (
          <LeftNote data={data} />
        )}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {QUICK.map((q) => (
          <button
            key={q.mode}
            type="button"
            disabled={Boolean(busy)}
            onClick={() => {
              // "Make it mine" is about owning the title on Honic: no AI call, instant answer.
              if (q.mode === "mine") {
                setData(null);
                setHeading(q.label);
                setShowMine(true);
                return;
              }
              void run(q.mode, q.label);
            }}
            aria-pressed={heading === q.label && (Boolean(data?.ok) || (q.mode === "mine" && showMine))}
            className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors disabled:opacity-60 sm:text-sm ${
              heading === q.label && (data?.ok || (q.mode === "mine" && showMine))
                ? "border-dash-accent bg-dash-accent/15 text-dash-foreground"
                : "border-dash-border text-dash-foreground hover:bg-dash-muted"
            }`}
          >
            {busy === q.mode ? "Thinking…" : q.label}
          </button>
        ))}
      </div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const text = question.trim();
          if (text.length < 3) return;
          void run("ask", text, text);
        }}
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
          placeholder="Or ask your own question about this title…"
          aria-label="Your question about this title"
          className="border-dash-border bg-dash-canvas text-dash-foreground placeholder:text-dash-muted-foreground focus:border-dash-accent min-w-0 flex-1 rounded-xl border px-3.5 py-2.5 text-sm outline-none"
        />
        <button
          type="submit"
          disabled={Boolean(busy) || question.trim().length < 3}
          className="bg-dash-accent text-white dark:text-slate-950 inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold shadow-sm transition hover:opacity-90 disabled:opacity-50"
        >
          {busy === "ask" ? "…" : "Ask"}
        </button>
      </form>

      {showMine ? (
        <MakeItYours
          guest={guest}
          next={next}
          isMine={isMine}
          isHidden={isHidden}
          canChoose={canChoose}
          onIdeas={() => void run("mine", "Ideas to change it so it is your own work")}
        />
      ) : busy ? (
        <p
          className="text-dash-muted-foreground mt-4 flex items-center gap-2 text-sm"
          role="status"
        >
          <Dots /> Thinking about this title. This can take up to 30 seconds.
        </p>
      ) : data && !data.ok ? (
        <ErrorLine data={data} next={next} />
      ) : data?.ok && data.answer ? (
        <div
          className="border-dash-border mt-4 border-t pt-4"
          aria-live="polite"
        >
          <p className="text-dash-muted-foreground mb-2 text-[11px] font-semibold tracking-[0.14em] uppercase">
            {heading}
          </p>
          <AiText text={data.answer} />
          <p className="text-dash-muted-foreground mt-3 text-xs">
            {DISCLAIMER}
          </p>
          {data.guest ? <AccountAsk next={next} /> : null}
        </div>
      ) : null}
    </section>
  );
}

const tsh = (n: number) => `TSh ${n.toLocaleString("en-TZ")}`;

/** Scrolls to the visible Select / pay panel on the title page. */
function goToMakeYours() {
  const panels = Array.from(document.querySelectorAll<HTMLElement>("[data-make-yours]"));
  const visible = panels.find((el) => el.offsetParent !== null) ?? panels[0];
  visible?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** "How do I make it mine?" — owning a title on Honic means paying to hide it from classmates. */
function MakeItYours({
  guest,
  next,
  isMine,
  isHidden,
  canChoose,
  onIdeas,
}: {
  guest: boolean;
  next: string;
  isMine: boolean;
  isHidden: boolean;
  canChoose: boolean;
  onIdeas: () => void;
}) {
  if (isHidden) {
    return (
      <div className="border-dash-accent/40 bg-dash-accent/10 mt-4 rounded-xl border p-4" aria-live="polite">
        <p className="text-dash-foreground text-sm font-semibold">This title is already yours.</p>
        <p className="text-dash-muted-foreground mt-1 text-sm">It is hidden from classmates at your institution, course and level.</p>
        <button type="button" onClick={onIdeas} className="text-dash-accent mt-3 text-sm font-semibold">
          Get AI ideas to change it so it is your own work →
        </button>
      </div>
    );
  }
  const steps = [
    {
      t: isMine ? "Selected ✓" : "Select it (free)",
      d: "It goes on your shortlist. Classmates can still see it and take it.",
    },
    {
      t: `Pay ${tsh(EXTRA_TITLE_HIDE_FEE_TSH)} to make it yours`,
      d: `It is hidden from classmates at your institution, course and level, so nobody else takes it. Save with ${HIDE_PACK_COUNT} titles for ${tsh(HIDE_PACK_TSH)}. Semester and Monthly plans include ${PAID_PLAN_FREE_HIDES} free; Yearly is unlimited.`,
    },
    {
      t: "Change it a little",
      d: "Add your own feature or local context so the panel sees your work, not a copy.",
    },
  ];
  return (
    <div className="border-dash-border mt-4 border-t pt-4" aria-live="polite">
      <p className="text-dash-foreground text-base font-semibold">Make this title yours</p>
      <ol className="mt-3 space-y-3">
        {steps.map((step, i) => (
          <li key={step.t} className="flex gap-3">
            <span className="bg-dash-accent/15 text-dash-accent inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold">
              {i + 1}
            </span>
            <div className="min-w-0">
              <p className="text-dash-foreground text-sm font-semibold">{step.t}</p>
              <p className="text-dash-muted-foreground mt-0.5 text-sm leading-relaxed">{step.d}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {guest ? (
          <Link
            href={`/portal?auth=signup&next=${encodeURIComponent(next)}`}
            className="bg-dash-accent inline-flex items-center rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 dark:text-slate-950"
          >
            Create free account to make it yours
          </Link>
        ) : canChoose ? (
          <button
            type="button"
            onClick={goToMakeYours}
            className="bg-dash-accent inline-flex items-center rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 dark:text-slate-950"
          >
            Make it yours · {tsh(EXTRA_TITLE_HIDE_FEE_TSH)}
          </button>
        ) : (
          <p className="text-dash-muted-foreground text-sm">This title cannot be taken for your group.</p>
        )}
        <button
          type="button"
          onClick={onIdeas}
          className="border-dash-border text-dash-foreground hover:bg-dash-muted inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-sm font-semibold"
        >
          <SparkIcon className="text-dash-accent h-4 w-4" /> Ideas to change it
        </button>
      </div>
    </div>
  );
}
