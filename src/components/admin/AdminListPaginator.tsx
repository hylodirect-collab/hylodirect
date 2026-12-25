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
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-2xs">
      <div className="flex items-center gap-1.5">
        <div
          role="group"
          aria-label="Items per page"
          className="inline-flex items-center gap-0.5 rounded-full border border-slate-200 bg-slate-50 p-0.5"
        >
          {PAGE_SIZES.map((size) => (
            <button
              key={size}
              type="button"
              onClick={() => onPageSizeChange(size)}
              className={`min-w-[28px] rounded-full px-2 py-1 text-[11px] font-bold tabular-nums transition ${
                pageSize === size
                  ? 'bg-[#1E3A8A] text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900'
              }`}
            >
              {size}
            </button>
          ))}
        </div>
        <span className="text-[11px] font-medium text-slate-500 tabular-nums">
          {totalFiltered === 0 ? `0 ${itemLabel}` : `${startIndex + 1}–${endIndex} of ${totalFiltered}`}
          {totalServerCount && totalServerCount > totalFiltered ? ` (${totalServerCount} total)` : ''}
        </span>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Prev</span>
        </button>
        <span className="min-w-[36px] text-center text-[11px] font-extrabold text-[#1E3A8A] tabular-nums">
          {safePage}/{totalPages}
          {hasMoreServer ? '+' : ''}
        </span>
        <button
          type="button"
          disabled={!canGoNext || loadingMore}
          onClick={handleNext}
          className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-[#1E3A8A] hover:bg-blue-50 disabled:opacity-40"
        >
          {loadingMore ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <>
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </>
          )}
        </button>
      </div>
    </div>
  );
}
