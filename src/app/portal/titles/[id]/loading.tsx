/** Shown instantly when a title is opened, while the title page loads on the server. */
export default function TitleLoading() {
  return (
    <div className="bg-dash-canvas text-dash-foreground min-h-screen" aria-busy="true">
      <aside className="bg-dash-sidebar fixed inset-y-0 left-0 hidden w-[17rem] lg:block" aria-hidden />
      <div className="lg:pl-[17rem]">
        <div className="border-dash-border bg-dash-card/95 h-[3.6rem] border-b sm:h-[4.25rem]" aria-hidden />
        <div className="px-4 pt-6 sm:px-6 lg:px-8">
          <p role="status" className="text-dash-muted-foreground flex items-center gap-3 text-sm font-medium">
            <span className="border-dash-accent h-5 w-5 animate-spin rounded-full border-2 border-t-transparent motion-reduce:animate-none" />
            Opening title…
          </p>
          <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_22rem]" aria-hidden>
            <div className="animate-pulse space-y-4 motion-reduce:animate-none">
              <div className="flex gap-2">
                {[14, 28, 20, 10].map((w) => (
                  <div key={w} className="bg-dash-muted h-5 rounded-md" style={{ width: `${w * 4}px` }} />
                ))}
              </div>
              <div className="bg-dash-muted h-8 w-4/5 rounded-lg" />
              <div className="bg-dash-muted h-8 w-3/5 rounded-lg" />
              <div className="bg-dash-muted h-3 w-2/5 rounded" />
              <div className="border-dash-border bg-dash-card mt-6 h-48 rounded-2xl border" />
              <div className="space-y-2 pt-4">
                <div className="bg-dash-muted h-3 w-full rounded" />
                <div className="bg-dash-muted h-3 w-11/12 rounded" />
                <div className="bg-dash-muted h-3 w-4/5 rounded" />
              </div>
            </div>
            <div className="hidden animate-pulse space-y-3 motion-reduce:animate-none xl:block">
              <div className="bg-dash-muted h-11 rounded-lg" />
              <div className="bg-dash-muted h-11 rounded-lg" />
              <div className="bg-dash-muted mt-6 h-40 rounded-xl" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
