"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";

import { MAKE_YOURS_EVENT } from "@/components/portal/title-select-panel";

/** Long text: shows the first lines with "Read more" (by length, so no layout measuring). */
export function ExpandableText({ long, children }: { long: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!long) return <div className="text-dash-foreground text-[15px] leading-7 break-words whitespace-pre-wrap sm:text-sm sm:leading-relaxed">{children}</div>;
  return (
    <div>
      <div
        className={`text-dash-foreground relative text-[15px] leading-7 break-words whitespace-pre-wrap sm:text-sm sm:leading-relaxed ${
          open ? "" : "max-h-[11.5rem] overflow-hidden"
        }`}
      >
        {children}
        {open ? null : (
          <span aria-hidden className="from-dash-card pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t to-transparent" />
        )}
      </div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="text-dash-accent mt-2 inline-flex items-center gap-1 text-sm font-semibold"
      >
        {open ? "Show less" : "Read more"}
        <span aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`}>
          ↓
        </span>
      </button>
    </div>
  );
}

/**
 * Phone-only bar fixed to the bottom: the two things people come for — make it yours, ask AI.
 * Desktop keeps the side panel instead.
 */
export function TitleMobileBar({
  titleId,
  guest,
  signupHref,
  owned,
  canChoose,
  freeHides,
  feeLabel,
}: {
  titleId: string;
  guest: boolean;
  signupHref: string;
  owned: boolean;
  canChoose: boolean;
  freeHides: number;
  feeLabel: string;
}) {
  const primary = "bg-dash-accent text-white shadow-sm dark:text-slate-950";
  return (
    <div className="border-dash-border bg-dash-card/95 supports-[backdrop-filter]:bg-dash-card/85 fixed inset-x-0 bottom-0 z-40 border-t px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur-md xl:hidden">
      <div className="mx-auto flex max-w-xl items-center gap-2">
        <a
          href="#ai"
          className="border-dash-border text-dash-foreground inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-4 text-sm font-semibold"
        >
          <span aria-hidden className="text-dash-accent">✦</span> Ask AI
        </a>
        {guest ? (
          <Link href={signupHref} className={`${primary} inline-flex h-11 flex-1 items-center justify-center rounded-xl px-4 text-sm font-semibold`}>
            Create free account
          </Link>
        ) : owned ? (
          <span className="bg-dash-accent/15 text-dash-foreground inline-flex h-11 flex-1 items-center justify-center rounded-xl px-4 text-sm font-semibold">
            ✓ Yours · hidden from classmates
          </span>
        ) : canChoose ? (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent(MAKE_YOURS_EVENT, { detail: { titleId } }))}
            className={`${primary} inline-flex h-11 flex-1 items-center justify-center rounded-xl px-4 text-sm font-semibold`}
          >
            {freeHides > 0 ? "Make it yours · free" : `Make it yours · ${feeLabel}`}
          </button>
        ) : (
          <span className="text-dash-muted-foreground inline-flex h-11 flex-1 items-center justify-center text-center text-xs">
            Not available for your group
          </span>
        )}
      </div>
    </div>
  );
}
