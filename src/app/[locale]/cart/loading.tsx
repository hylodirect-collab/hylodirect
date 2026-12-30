export default function CartLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading cart"
      className="flex min-h-screen flex-col bg-canvas pb-24"
    >
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-12 max-w-5xl items-center justify-between gap-3 px-3.5 sm:h-14 sm:px-6">
          <div className="h-5 w-16 animate-pulse rounded-md bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
          <div className="h-5 w-24 animate-pulse rounded-md bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
          <div className="h-6 w-14 animate-pulse rounded-full bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
        </div>
        <div className="mx-auto max-w-md px-4 pb-2.5">
          <div className="grid grid-cols-[auto_1fr_auto_1fr_auto] items-center gap-1.5">
            <div className="h-5 w-5 animate-pulse rounded-full bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
            <div className="h-0.5 bg-slate-200 dark:bg-slate-700" />
            <div className="h-5 w-5 animate-pulse rounded-full bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
            <div className="h-0.5 bg-slate-200 dark:bg-slate-700" />
            <div className="h-5 w-5 animate-pulse rounded-full bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 space-y-3 px-3 py-3 pb-28">
        {/* Store card + item rows */}
        <section className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="flex items-center justify-between gap-3 border-b border-line bg-surface-subtle px-3.5 py-3">
            <div className="space-y-1.5">
              <div className="h-4 w-36 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
              <div className="h-3 w-24 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
            </div>
            <div className="h-6 w-16 animate-pulse rounded-full bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
          </div>

          <div className="divide-y divide-line">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 p-3.5">
                <div className="h-16 w-16 shrink-0 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-4 w-3/4 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
                  <div className="h-3 w-1/3 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
                  <div className="h-4 w-16 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
                </div>
                <div className="h-8 w-24 shrink-0 animate-pulse rounded-full bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
              </div>
            ))}
          </div>
        </section>

        {/* Coupon & delivery info card */}
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3.5">
          <div className="h-4 w-32 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
          <div className="h-9 w-20 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
        </div>

        {/* Bill summary card */}
        <div className="space-y-2.5 rounded-2xl border border-line bg-surface p-4">
          <div className="h-4 w-28 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between gap-2">
              <div className="h-3 w-28 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
              <div className="h-3 w-14 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
            </div>
          ))}
          <div className="flex items-center justify-between border-t border-line pt-2.5">
            <div className="h-4 w-20 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
            <div className="h-5 w-16 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
          </div>
        </div>
      </main>

      {/* Sticky bottom summary CTA bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-3 pt-2.5 pb-[calc(0.65rem+env(safe-area-inset-bottom))] backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="h-3 w-16 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
            <div className="h-5 w-20 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
          </div>
          <div className="h-11 w-40 animate-pulse rounded-xl bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
        </div>
      </div>
    </div>
  );
}
