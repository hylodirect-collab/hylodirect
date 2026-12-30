export default function OrdersLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading orders"
      className="min-h-screen bg-canvas pb-24 sm:pb-20"
    >
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-2 px-3.5 sm:px-4">
          <div className="h-5 w-16 animate-pulse rounded-md bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
          <div className="h-5 w-24 animate-pulse rounded-md bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-3.5 p-3.5 pb-24 sm:p-6">
        {/* 2-tab underline switcher matching Active | Past */}
        <div className="grid grid-cols-2 border-b border-line">
          <div className="flex min-h-[44px] items-center justify-center border-b-2 border-slate-300 dark:border-slate-600">
            <div className="h-4 w-20 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
          </div>
          <div className="flex min-h-[44px] items-center justify-center">
            <div className="h-4 w-16 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
          </div>
        </div>

        {/* Compact order cards */}
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <article
              key={i}
              className="overflow-hidden rounded-2xl border border-line bg-surface"
            >
              <div className="flex items-center justify-between gap-3 border-b border-line bg-surface-subtle px-4 py-3">
                <div className="flex items-center gap-2">
                  <div className="h-5 w-16 animate-pulse rounded-md bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
                  <div className="h-4 w-24 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
                </div>
                <div className="h-6 w-20 animate-pulse rounded-full bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
              </div>

              <div className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="h-4 w-40 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
                    <div className="h-3 w-28 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
                  </div>
                  <div className="h-5 w-16 shrink-0 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
                </div>

                <div className="space-y-1.5">
                  <div className="h-3 w-3/4 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
                  <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                  <div className="h-3 w-24 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
                  <div className="h-10 w-28 animate-pulse rounded-xl bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
                </div>
              </div>
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
