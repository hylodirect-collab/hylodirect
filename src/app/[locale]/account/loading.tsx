export default function AccountLoading() {
  return (
    <div className="min-h-[100svh] bg-[#F8FAFC] dark:bg-slate-950 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 border-b border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 px-3.5 sm:px-6">
          <div className="h-5 w-16 animate-pulse rounded-md bg-slate-200 dark:bg-slate-700" />
          <div className="h-5 w-20 animate-pulse rounded-md bg-slate-200 dark:bg-slate-700" />
          <div className="h-8 w-16 animate-pulse rounded-full bg-slate-100 dark:bg-slate-800" />
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-3.5 py-4 sm:px-6 sm:py-5">
        <div className="h-[106px] animate-pulse rounded-3xl bg-[#1E3A8A]/90 p-4 sm:p-5">
          <div className="flex items-center gap-3.5">
            <div className="h-14 w-14 shrink-0 rounded-full bg-white/15 ring-2 ring-[#F59E0B]/60" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-4 w-36 rounded bg-white/25" />
              <div className="h-3 w-48 rounded bg-white/15" />
              <div className="h-4 w-20 rounded-full bg-white/20" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-16 animate-pulse rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3"
            />
          ))}
        </div>

        <div className="min-h-[168px] animate-pulse rounded-2xl border border-[#F59E0B]/25 bg-white dark:bg-slate-900 p-4" />

        <div className="overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="flex min-h-[50px] items-center gap-3 border-b border-slate-100 dark:border-slate-800 px-3.5 py-2.5 last:border-b-0"
            >
              <div className="h-4 w-4 rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-4 w-32 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
