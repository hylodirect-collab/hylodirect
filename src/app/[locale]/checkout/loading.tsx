export default function CheckoutLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading checkout"
      className="min-h-screen w-full max-w-full overflow-x-hidden bg-canvas pb-24 lg:pb-12"
    >
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-3.5 sm:px-6">
          <div className="h-5 w-16 animate-pulse rounded-md bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
          <div className="h-5 w-24 animate-pulse rounded-md bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
          <div className="h-6 w-14 animate-pulse rounded-full bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
        </div>
        <div className="mx-auto max-w-md px-4 pb-2.5">
          <div className="grid grid-cols-[auto_1fr_auto_1fr_auto] items-center gap-1.5">
            <div className="h-5 w-5 animate-pulse rounded-full bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
            <div className="h-0.5 bg-slate-200 dark:bg-slate-700" />
            <div className="h-5 w-5 animate-pulse rounded-full bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
            <div className="h-0.5 bg-slate-200 dark:bg-slate-700" />
            <div className="h-5 w-5 animate-pulse rounded-full bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
          </div>
        </div>
      </header>

      <main className="mx-auto box-border w-full max-w-5xl px-4 py-4 pb-28 sm:p-6 lg:pb-12">
        <div className="grid w-full min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
          {/* Left column: fulfillment, address, and payment blocks */}
          <div className="min-w-0 space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <div className="h-12 animate-pulse rounded-2xl border border-line bg-surface motion-reduce:animate-none" />
              <div className="h-12 animate-pulse rounded-2xl border border-line bg-surface motion-reduce:animate-none" />
            </div>

            <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
              <div className="h-4 w-36 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
              <div className="h-11 w-full animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
              <div className="h-11 w-full animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
              <div className="grid grid-cols-2 gap-2.5">
                <div className="h-11 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
                <div className="h-11 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
              </div>
            </section>

            <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
              <div className="h-4 w-32 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
              <div className="h-14 w-full animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
              <div className="h-14 w-full animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
            </section>
          </div>

          {/* Right column: order summary & CTA */}
          <aside className="space-y-3 rounded-2xl border border-line bg-surface p-4 lg:sticky lg:top-24 lg:self-start">
            <div className="h-4 w-28 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
            <div className="space-y-2.5 border-y border-line py-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex items-center justify-between gap-2">
                  <div className="h-3 w-32 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
                  <div className="h-3 w-14 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between">
              <div className="h-4 w-20 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
              <div className="h-5 w-16 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
            </div>
            <div className="hidden h-12 w-full animate-pulse rounded-xl bg-slate-200 motion-reduce:animate-none dark:bg-slate-700 lg:block" />
          </aside>
        </div>
      </main>

      {/* Mobile sticky bottom CTA */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="h-3 w-14 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
            <div className="h-5 w-20 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
          </div>
          <div className="h-11 w-40 animate-pulse rounded-xl bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
        </div>
      </div>
    </div>
  );
}
