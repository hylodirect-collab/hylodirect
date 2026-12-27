import { HyloProductListingSkeleton } from '@/components/common/HyloSkeletons';

export default function StorefrontLoading() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 p-4">
      <div className="mx-auto max-w-4xl space-y-4">
        <div className="h-20 animate-pulse rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
        <HyloProductListingSkeleton count={6} />
      </div>
    </div>
  );
}
