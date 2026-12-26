export default function LocaleSegmentLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading page"
      className="min-h-[100svh] bg-[#F8FAFC] dark:bg-slate-950 pb-[calc(5.5rem+env(safe-area-inset-bottom))]"
    >
      <div className="border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="h-6 w-28 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-700" />
          <div className="h-8 w-20 animate-pulse rounded-full bg-slate-100 dark:bg-slate-800" />
        </div>
      </div>

      <main className="mx-auto max-w-5xl space-y-4 px-4 py-4 sm:px-6">
        <div className="h-24 animate-pulse rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3"
            />
          ))}
        </div>
      </main>
    </div>
  );
}
