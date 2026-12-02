"use client";

import { useEffect, useRef, useState } from "react";

import { portalFixedHeaderTop } from "@/lib/portal/fixed-header";

/**
 * Sticky section pills. Stays under the top bar while reading; the pill for the section on
 * screen is highlighted and kept in view inside the row (the page itself is not scrolled).
 */
export function TitleJumpNav({ jumps }: { jumps: [string, string][] }) {
  const ids = jumps.map(([href]) => href.replace(/^#/, ""));
  const idsKey = ids.join("|");
  const [active, setActive] = useState(ids[0] ?? "details");
  const rowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sectionIds = idsKey.split("|").filter(Boolean);
    const fromHash = () => {
      const id = window.location.hash.replace(/^#/, "");
      if (id && sectionIds.includes(id)) setActive(id);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);

    // Active = the last section whose top has passed just below the sticky bars.
    // Works for tall sections too (an intersection ratio never gets high on a long one).
    let frame = 0;
    const pick = () => {
      frame = 0;
      const line = Math.min(window.innerHeight * 0.35, 180);
      let current: string | null = null;
      for (const id of sectionIds) {
        const el = document.getElementById(id);
        if (!el || el.offsetParent === null) continue;
        if (el.getBoundingClientRect().top <= line) current = id;
      }
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atEnd) current = sectionIds.filter((id) => document.getElementById(id)?.offsetParent).at(-1) ?? current;
      if (current) setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(pick);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    return () => {
      window.removeEventListener("hashchange", fromHash);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [idsKey]);

  // Keep the active pill visible in the horizontal row.
  useEffect(() => {
    const row = rowRef.current;
    const pill = row?.querySelector<HTMLElement>(`[data-jump="${active}"]`);
    if (!row || !pill) return;
    const left = pill.offsetLeft - row.clientWidth / 2 + pill.clientWidth / 2;
    row.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
  }, [active]);

  return (
    <nav
      aria-label="Sections on this page"
      className={`border-dash-border bg-dash-canvas/95 supports-[backdrop-filter]:bg-dash-canvas/80 sticky z-20 -mx-3 border-b backdrop-blur-md sm:mx-0 sm:rounded-xl sm:border ${portalFixedHeaderTop}`}
    >
      <div
        ref={rowRef}
        className="flex gap-1.5 overflow-x-auto scroll-px-3 px-3 py-2 [scrollbar-width:none] sm:px-2 [&::-webkit-scrollbar]:hidden"
      >
        {jumps.map(([href, label]) => {
          const id = href.replace(/^#/, "");
          const on = active === id;
          return (
            <a
              key={href}
              href={href}
              data-jump={id}
              aria-current={on ? "true" : undefined}
              onClick={() => setActive(id)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold whitespace-nowrap transition-colors sm:text-xs ${
                on
                  ? "border-dash-accent bg-dash-accent/15 text-dash-foreground"
                  : "bg-dash-card text-dash-muted-foreground hover:text-dash-foreground border-transparent"
              }`}
            >
              {label}
            </a>
          );
        })}
      </div>
    </nav>
  );
}
