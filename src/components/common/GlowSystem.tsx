'use client';

import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';

export type GlowVariant = 'subtle' | 'prominent' | 'interactive' | 'focus';
export type GlowTone = 'brand' | 'amber' | 'emerald';

function resolveGlowClasses(
  variant: GlowVariant,
  tone: GlowTone,
  focalPulse = false,
  disabled = false
): string {
  const variantClass =
    variant === 'prominent'
      ? 'hd-glow-shell--prominent'
      : variant === 'interactive'
        ? 'hd-glow-shell--interactive'
        : variant === 'focus'
          ? 'hd-glow-shell--focus'
          : '';
  const toneClass =
    tone === 'amber'
      ? 'hd-glow-shell--amber'
      : tone === 'emerald'
        ? 'hd-glow-shell--emerald'
        : '';
  const pulseClass = focalPulse ? 'hd-glow-focal-pulse' : '';
  const disabledClass = disabled ? 'opacity-60 pointer-events-none' : '';
  return `hd-glow-shell ${variantClass} ${toneClass} ${pulseClass} ${disabledClass}`.trim();
}

export interface GlowBoxProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  variant?: GlowVariant;
  tone?: GlowTone;
  focalPulse?: boolean;
  disabled?: boolean;
}

export function GlowCard({
  children,
  variant = 'subtle',
  tone = 'brand',
  focalPulse = false,
  disabled = false,
  className = '',
  ...props
}: GlowBoxProps) {
  return (
    <div
      aria-disabled={disabled || undefined}
      className={`rounded-2xl bg-[var(--hd-surface)] text-[var(--hd-ink)] ${resolveGlowClasses(
        variant,
        tone,
        focalPulse,
        disabled
      )} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export interface GlowSectionProps extends HTMLAttributes<HTMLElement> {
  children: ReactNode;
  variant?: GlowVariant;
  tone?: GlowTone;
  focalPulse?: boolean;
}

export function GlowSection({
  children,
  variant = 'subtle',
  tone = 'brand',
  focalPulse = false,
  className = '',
  ...props
}: GlowSectionProps) {
  return (
    <section
      className={`rounded-3xl bg-[var(--hd-surface)] ${resolveGlowClasses(
        variant,
        tone,
        focalPulse,
        false
      )} ${className}`}
      {...props}
    >
      {children}
    </section>
  );
}

export function GlowBorder({
  children,
  variant = 'prominent',
  tone = 'brand',
  focalPulse = false,
  disabled = false,
  className = '',
  ...props
}: GlowBoxProps) {
  return (
    <div
      aria-disabled={disabled || undefined}
      className={`${resolveGlowClasses(variant, tone, focalPulse, disabled)} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export interface GlowButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GlowVariant;
  tone?: GlowTone;
}

export function GlowButton({
  children,
  variant = 'interactive',
  tone = 'amber',
  disabled = false,
  className = '',
  type = 'button',
  ...props
}: GlowButtonProps) {
  const fillClass =
    tone === 'brand'
      ? 'bg-[#1E3A8A] text-[#F59E0B] hover:bg-[#14295F]'
      : tone === 'emerald'
        ? 'bg-[#10B981] text-white hover:bg-emerald-600'
        : 'bg-[#F59E0B] text-[#14295F] hover:bg-amber-400';

  return (
    <button
      type={type}
      disabled={disabled}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold ${fillClass} ${resolveGlowClasses(
        variant,
        tone,
        false,
        disabled
      )} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export interface GlowBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  children: ReactNode;
  tone?: GlowTone;
  prominent?: boolean;
}

export function GlowBadge({
  children,
  tone = 'brand',
  prominent = false,
  className = '',
  ...props
}: GlowBadgeProps) {
  const toneStyles =
    tone === 'amber'
      ? 'border-[var(--glow-border-amber)] bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200'
      : tone === 'emerald'
        ? 'border-[var(--glow-border-emerald)] bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
        : 'border-[var(--glow-border-color)] bg-blue-50 text-[#1E3A8A] dark:bg-blue-950/50 dark:text-blue-200';

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border-[1.5px] px-2.5 py-0.5 text-[11px] font-extrabold ${toneStyles} ${
        prominent ? 'shadow-[var(--glow-shadow-sm)]' : ''
      } ${className}`}
      {...props}
    >
      {children}
    </span>
  );
}
