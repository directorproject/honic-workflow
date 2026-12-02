"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import type { ReviewItem } from "@/lib/portal/title-choices";
import { titleDetailHref } from "@/lib/portal/title-list-filters";
import { portalTitleSectionScrollMt } from "@/lib/portal/fixed-header";
import type { TitleListFilters } from "@/lib/portal/title-list-filters";

type Tab = "department" | "institution" | "year";

export function TitleRelated({
  item,
  related,
  listFilters,
  className = "",
}: {
  item: ReviewItem;
  related: { department: ReviewItem[]; institution: ReviewItem[]; year: ReviewItem[] };
  listFilters?: TitleListFilters;
  className?: string;
}) {
  const filters = listFilters;
  const tabs = useMemo(() => {
    const list: { id: Tab; label: string; items: ReviewItem[]; href: string | null; empty: string }[] = [
      {
        id: "department",
        label: "Same department",
        items: related.department,
        href: item.courseCode ? `/portal/titles?department=${encodeURIComponent(item.courseCode)}` : null,
        empty: "No other title in this department.",
      },
      {
        id: "institution",
        label: "Same institution",
        items: related.institution,
        href: item.institution ? `/portal/titles?institution=${encodeURIComponent(item.institution)}` : null,
        empty: "No other title at this institution.",
      },
      {
        id: "year",
        label: "Same year",
        items: related.year,
        href: `/portal/titles?year=${encodeURIComponent(item.yearLabel)}`,
        empty: "No other title in this year.",
      },
    ];
    return list;
  }, [item, related]);

  const firstWithItems = tabs.find((tab) => tab.items.length)?.id ?? "department";
  const [active, setActive] = useState<Tab>(firstWithItems);
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0];

  return (
    <section id="more" className={`${portalTitleSectionScrollMt} ${className ?? "mt-10"}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-dash-foreground flex items-center gap-2 text-base font-semibold">
            <span aria-hidden className="bg-dash-accent h-4 w-1 rounded-full" />
            Related titles
          </h2>
          <p className="text-dash-muted-foreground mt-1 text-xs">Continue from nearby final year titles.</p>
        </div>
        {current.href ? (
          <Link href={current.href} className="text-dash-accent text-xs font-semibold">
            Open full list
          </Link>
        ) : null}
      </div>

      <div className="-mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((tab) => {
          const on = tab.id === active;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActive(tab.id)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                on ? "border-dash-accent bg-dash-accent/15 text-dash-foreground" : "border-dash-border text-dash-muted-foreground"
              }`}
            >
              {tab.label}
              <span className="ml-1.5 tabular-nums opacity-70">{tab.items.length}</span>
            </button>
          );
        })}
      </div>

      {current.items.length ? (
        <ul className="mt-3 grid gap-2">
          {current.items.map((entry) => (
            <li key={entry.id}>
              <Link
                href={filters ? titleDetailHref(entry.id, filters) : `/portal/titles/${encodeURIComponent(entry.id)}`}
                className="border-dash-border hover:bg-dash-muted active:bg-dash-muted flex items-center gap-3 rounded-xl border px-3.5 py-3"
              >
                <span className="min-w-0 flex-1">
                  <span className="text-dash-foreground line-clamp-2 text-sm leading-snug font-medium">{entry.title}</span>
                  <span className="text-dash-muted-foreground mt-1 block text-xs">
                    {entry.yearLabel}
                    {entry.courseCode ? ` · ${entry.courseCode}` : ""}
                  </span>
                </span>
                <span aria-hidden className="text-dash-accent shrink-0">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-dash-muted-foreground mt-4 text-sm">{current.empty}</p>
      )}
    </section>
  );
}
