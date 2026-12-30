export default function VendorDashboardLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading seller dashboard"
      className="min-h-screen w-full max-w-full overflow-x-clip bg-canvas pb-24 text-ink lg:pb-12"
    >
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="h-8 w-8 shrink-0 animate-pulse rounded-lg bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
            <div className="space-y-1.5">
              <div className="h-3.5 w-32 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
              <div className="h-2.5 w-20 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="h-8 w-16 animate-pulse rounded-full bg-slate-200 motion-reduce:animate-none dark:bg-slate-700 sm:h-9 sm:w-20" />
            <div className="h-8 w-8 animate-pulse rounded-full bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
            <div className="h-8 w-8 animate-pulse rounded-full bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-3.5 py-4 pb-24 sm:px-6 sm:py-6 lg:pb-12">
        {/* Desktop tab navigation strip placeholder */}
        <div className="hidden items-center gap-2 rounded-2xl border border-line bg-surface p-2 md:flex">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-9 flex-1 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none dark:bg-slate-800"
            />
          ))}
        </div>

        {/* KPI summary strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="space-y-2 rounded-2xl border border-line bg-surface p-3.5"
            >
              <div className="h-3 w-20 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
              <div className="h-6 w-14 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
              <div className="h-2.5 w-24 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
            </div>
          ))}
        </div>

        {/* Dues / checklist status bar card */}
        <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="h-4 w-36 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
            <div className="h-6 w-20 animate-pulse rounded-full bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
          </div>
          <div className="h-2 w-full animate-pulse rounded-full bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
          <div className="h-3 w-2/3 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
        </div>

        {/* Queue / activity list cards */}
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="space-y-3 rounded-2xl border border-line bg-surface p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="h-4 w-28 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
                  <div className="h-3 w-40 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
                </div>
                <div className="h-6 w-16 animate-pulse rounded-full bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
                <div className="h-3.5 w-24 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
                <div className="h-10 w-24 animate-pulse rounded-xl bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
