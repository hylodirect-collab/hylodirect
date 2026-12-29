import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { SmartBackButton } from '@/components/navigation/SmartBackButton';

type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leadingIcon?: ReactNode;
}

const buttonStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-[#1E3A8A] text-white hd-shadow-brand hover:bg-[#14295F] focus-visible:outline-[#F59E0B]',
  secondary:
    'border border-[#1E3A8A]/15 dark:border-blue-800/50 bg-[#1E3A8A]/5 dark:bg-blue-500/10 text-[#1E3A8A] dark:text-blue-300 hover:bg-[#1E3A8A]/10 dark:hover:bg-blue-500/20 focus-visible:outline-[#1E3A8A]',
  quiet:
    'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-[#1E3A8A]',
  danger:
    'border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 focus-visible:outline-rose-500',
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] px-3 py-1 text-xs',
  md: 'min-h-[44px] px-4 py-2 text-sm',
  lg: 'min-h-[48px] px-5 py-2.5 text-sm',
};

export function BrandButton({
  variant = 'primary',
  size = 'md',
  leadingIcon,
  className = '',
  children,
  ...props
}: ButtonProps) {
  if (size === 'sm') {
    return (
      <button
        className={`group inline-flex min-h-[44px] min-w-0 max-w-full items-center justify-center whitespace-nowrap focus-visible:outline-2 ${className}`}
        {...props}
      >
        <span
          className={`inline-flex h-9 min-w-0 max-w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold transition group-disabled:cursor-not-allowed group-disabled:opacity-55 ${buttonStyles[variant]}`}
        >
          {leadingIcon}
          <span className="min-w-0 max-w-full truncate">{children}</span>
        </span>
      </button>
    );
  }

  return (
    <button
      className={`inline-flex min-w-0 max-w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl font-bold transition disabled:cursor-not-allowed disabled:opacity-55 ${buttonSizes[size]} ${buttonStyles[variant]} ${className}`}
      {...props}
    >
      {leadingIcon}
      <span className="min-w-0 max-w-full truncate">{children}</span>
    </button>
  );
}

export function Surface({
  className = '',
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return <div className={`hd-surface ${className}`} {...props} />;
}

export function SurfaceCard({
  className = '',
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`rounded-2xl border border-slate-200/85 bg-white dark:bg-slate-900 p-3 shadow-2xs sm:p-3.5 ${className}`}
      {...props}
    />
  );
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  onBack?: () => void;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  subtitle,
  backHref,
  backLabel = 'Back',
  onBack,
  actions,
  className = '',
}: PageHeaderProps) {
  return (
    <div className={`flex min-w-0 flex-wrap items-center justify-between gap-2 ${className}`}>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {(backHref || onBack) && (
          <SmartBackButton
            fallbackHref={backHref || '/'}
            label={backLabel}
            onClickOverride={onBack}
            className="shrink-0"
          />
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-extrabold tracking-tight text-slate-950 dark:text-slate-50 sm:text-xl">
            {title}
          </h1>
          {subtitle && (
            <p className="truncate text-xs font-medium text-slate-600 dark:text-slate-300">{subtitle}</p>
          )}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
    </div>
  );
}

interface StatTileProps {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: ReactNode;
  tone?: 'default' | 'amber' | 'emerald' | 'rose';
  onClick?: () => void;
  className?: string;
}

export function StatTile({
  label,
  value,
  subtext,
  icon,
  tone = 'default',
  onClick,
  className = '',
}: StatTileProps) {
  const toneBorder =
    tone === 'amber'
      ? 'border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/30'
      : tone === 'emerald'
        ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/35 dark:bg-emerald-950/45'
        : tone === 'rose'
          ? 'border-rose-200 dark:border-rose-800/60 bg-rose-50/40 dark:bg-rose-950/45'
          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900';

  const body = (
    <>
      <div className="flex w-full items-center justify-between gap-1.5">
        <span className="truncate text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          {label}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {icon}
          {onClick && <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />}
        </span>
      </div>
      <div className="mt-1.5">
        <p className="text-xl font-extrabold leading-none text-slate-950 dark:text-slate-50 tabular-nums">
          {value}
        </p>
        {subtext && (
          <p className="mt-1 truncate text-xs font-medium text-slate-600 dark:text-slate-300">{subtext}</p>
        )}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`flex min-h-[92px] w-full min-w-0 flex-col justify-between rounded-2xl border p-3 text-left shadow-2xs transition hover:border-[#1E3A8A]/45 active:scale-[0.98] ${toneBorder} ${className}`}
      >
        {body}
      </button>
    );
  }

  return (
    <div
      className={`flex min-h-[92px] min-w-0 flex-col justify-between rounded-2xl border p-3 shadow-2xs ${toneBorder} ${className}`}
    >
      {body}
    </div>
  );
}

export function FilterToolbar({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`space-y-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-2.5 shadow-2xs backdrop-blur-sm sm:p-3 ${className}`}
    >
      {children}
    </div>
  );
}

interface SectionHeadingProps {
  title: string;
  description?: string;
  eyebrow?: string;
  action?: ReactNode;
}

export function SectionHeading({
  title,
  description,
  eyebrow,
  action,
}: SectionHeadingProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <p className="hd-eyebrow">{eyebrow}</p>}
        <h2 className="mt-1 text-xl font-extrabold tracking-tight text-slate-950 dark:text-slate-50 sm:text-2xl">
          {title}
        </h2>
        {description && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export type StatusTone = 'brand' | 'accent' | 'success' | 'danger' | 'info' | 'neutral';

const statusStyles: Record<StatusTone, string> = {
  brand: 'hd-status-pill--brand',
  accent: 'hd-status-pill--accent',
  success: 'hd-status-pill--success',
  danger: 'hd-status-pill--danger',
  info: 'hd-status-pill--info',
  neutral: 'hd-status-pill--neutral',
};

export function StatusPill({
  tone = 'neutral',
  children,
  className = '',
}: {
  tone?: StatusTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`hd-status-pill inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusStyles[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
