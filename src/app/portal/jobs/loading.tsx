/** Peer help skeleton: same shape as the page (sidebar, header, steps bar, card grid) so nothing jumps. */
export default function PeerHelpLoading() {
  return (
    <div className="bg-dash-canvas min-h-screen" aria-busy="true" aria-label="Loading peer help">
      <div className="bg-dash-sidebar fixed inset-y-0 left-0 hidden w-[17rem] lg:block" />
      <div className="lg:pl-[17rem]">
        <div className="border-dash-border bg-dash-card/80 h-[3.6rem] border-b sm:h-[4.25rem]" />
        <div className="mx-auto max-w-6xl space-y-5 px-3 py-5 sm:px-6 lg:px-8">
          <div className="space-y-2.5">
            <div className="bg-dash-muted/50 h-3 w-24 animate-pulse rounded" />
            <div className="bg-dash-muted/60 h-8 w-64 max-w-full animate-pulse rounded-md" />
            <div className="bg-dash-muted/40 h-4 w-[32rem] max-w-full animate-pulse rounded" />
          </div>
          <div className="border-dash-border bg-dash-card h-12 animate-pulse rounded-2xl border" />
          <div className="bg-dash-muted/40 h-11 animate-pulse rounded-xl" />
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="border-dash-border bg-dash-card space-y-3 rounded-2xl border p-5">
                <div className="bg-dash-muted/60 h-5 w-28 animate-pulse rounded-full" />
                <div className="bg-dash-muted/60 h-5 w-4/5 animate-pulse rounded" />
                <div className="bg-dash-muted/40 h-3.5 w-full animate-pulse rounded" />
                <div className="bg-dash-muted/40 h-3.5 w-2/3 animate-pulse rounded" />
                <div className="border-dash-border flex items-center justify-between border-t pt-4">
                  <div className="bg-dash-muted/60 h-6 w-24 animate-pulse rounded" />
                  <div className="bg-dash-muted/50 h-7 w-24 animate-pulse rounded-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
