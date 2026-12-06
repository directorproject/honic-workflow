import Link from "next/link";

export type StaffTab = { key: string; label: string; href: string; count?: number | null };

/** Link tabs for staff pages that hold more than one view (server component, no client state). */
export function StaffTabs({ tabs, active }: { tabs: StaffTab[]; active: string }) {
  return (
    <nav
      aria-label="Page views"
      className="border-dash-border mb-6 flex gap-1 overflow-x-auto border-b [scrollbar-width:none]"
    >
      {tabs.map((t) => {
        const on = t.key === active;
        return (
          <Link
            key={t.key}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={`-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors ${
              on
                ? "border-dash-accent text-dash-foreground"
                : "text-dash-muted-foreground hover:text-dash-foreground border-transparent"
            }`}
          >
            {t.label}
            {t.count != null && t.count > 0 ? (
              <span className="bg-dash-muted text-dash-foreground rounded-full px-2 py-0.5 text-[11px] tabular-nums">
                {t.count}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
