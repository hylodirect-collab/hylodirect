'use client';

import { useEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';

export interface FieldInfoTooltipProps {
  /** Plain-language 1-line explanation displayed inside the tap/hover popover. */
  text: string;
  /** Accessible label describing the field (e.g. "About Min Order Value"). */
  ariaLabel?: string;
  className?: string;
}

/**
 * Compact mobile-friendly Info icon button toggling a crisp explanation popover.
 * Supports tap on mobile, click/hover on desktop, outside-tap dismiss, and Escape close.
 */
export function FieldInfoTooltip({
  text,
  ariaLabel = 'Field info',
  className = '',
}: FieldInfoTooltipProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <span ref={wrapRef} className={`relative inline-flex shrink-0 items-center ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className="hd-hit-expand inline-flex h-5 w-5 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-subtle hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:hover:text-info dark:focus-visible:outline-accent"
      >
        <Info className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
      </button>

      {open && (
        <span
          role="tooltip"
          className="absolute bottom-[calc(100%+0.375rem)] left-1/2 z-50 w-56 max-w-[75vw] -translate-x-1/2 rounded-xl bg-surface px-3 py-2 text-left text-xs font-normal leading-[1.45] text-ink shadow-md ring-1 ring-line"
        >
          {text}
        </span>
      )}
    </span>
  );
}
