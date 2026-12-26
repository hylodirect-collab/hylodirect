'use client';

import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';

export type AdminPageSize = 10 | 20 | 50;

const PAGE_SIZES: AdminPageSize[] = [10, 20, 50];

interface AdminListPaginatorProps {
  totalFiltered: number;
  pageSize: AdminPageSize;
  onPageSizeChange: (size: AdminPageSize) => void;
  currentPage: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
  hasMoreServer?: boolean;
  loadingMore?: boolean;
  onLoadMoreServer?: () => void;
  totalServerCount?: number;
}

export function AdminListPaginator({
  totalFiltered,
  pageSize,
  onPageSizeChange,
  currentPage,
  onPageChange,
  itemLabel = 'items',
  hasMoreServer = false,
  loadingMore = false,
  onLoadMoreServer,
  totalServerCount,
}: AdminListPaginatorProps) {
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalFiltered);
  const canGoNext = safePage < totalPages || (hasMoreServer && Boolean(onLoadMoreServer));

  const handleNext = () => {
    if (safePage < totalPages) {
      onPageChange(safePage + 1);
    } else if (hasMoreServer && onLoadMoreServer && !loadingMore) {
      onLoadMoreServer();
    }
  };

  return (
    <>
      <div aria-hidden="true" className="h-[52px] shrink-0 lg:hidden" />
      <div
        role="navigation"
        aria-label={`Pagination for ${itemLabel}`}
        className="fixed inset-x-3 bottom-[calc(54px+env(safe-area-inset-bottom)+8px)] z-40 mx-auto flex max-w-6xl flex-nowrap items-center justify-between gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs shadow-[0_-6px_20px_-10px_rgba(15,23,42,0.2)] lg:sticky lg:inset-x-auto lg:bottom-3 lg:z-20 lg:mx-0 lg:px-3 lg:py-2 lg:shadow-xs"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <div
            role="group"
            aria-label="Items per page"
            className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-0.5"
          >
            {PAGE_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => onPageSizeChange(size)}
                className={`min-w-[26px] rounded-full px-1.5 py-1 text-[11px] font-bold tabular-nums transition lg:min-w-[28px] lg:px-2 ${
                  pageSize === size
                    ? 'bg-[#1E3A8A] text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {size}
              </button>
            ))}
          </div>
          <span className="hidden truncate text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums sm:inline">
            {totalFiltered === 0 ? `0 ${itemLabel}` : `${startIndex + 1}–${endIndex} of ${totalFiltered}`}
            {totalServerCount && totalServerCount > totalFiltered ? ` (${totalServerCount} total)` : ''}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 text-[11px] font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 lg:px-2.5"
          >
            <ChevronLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Prev</span>
          </button>
          <span className="min-w-[32px] text-center text-[11px] font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums lg:min-w-[36px]">
            {safePage}/{totalPages}
            {hasMoreServer ? '+' : ''}
          </span>
          <button
            type="button"
            disabled={!canGoNext || loadingMore}
            onClick={handleNext}
            className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 text-[11px] font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45 disabled:opacity-40 lg:px-2.5"
          >
            {loadingMore ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <>
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>
    </>
  );
}
