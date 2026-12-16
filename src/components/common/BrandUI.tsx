import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  leadingIcon?: ReactNode;
}

const buttonStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-[#1E3A8A] text-white shadow-sm hover:bg-[#14295F] focus-visible:outline-[#F59E0B]',
  secondary:
    'border border-[#1E3A8A]/15 bg-[#1E3A8A]/5 text-[#1E3A8A] hover:bg-[#1E3A8A]/10 focus-visible:outline-[#F59E0B]',
  quiet:
    'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-[#F59E0B]',
  danger:
    'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 focus-visible:outline-rose-500',
};

export function BrandButton({
  variant = 'primary',
  leadingIcon,
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-55 ${buttonStyles[variant]} ${className}`}
      {...props}
    >
      {leadingIcon}
      {children}
    </button>
  );
}

export function Surface({
  className = '',
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return <div className={`hd-surface ${className}`} {...props} />;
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
        <h2 className="mt-1 text-xl font-extrabold tracking-tight text-slate-950 sm:text-2xl">
          {title}
        </h2>
        {description && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600">{description}</p>}
      </div>
      {action}
    </div>
  );
}

type StatusTone = 'success' | 'warning' | 'danger' | 'neutral' | 'brand';

const statusStyles: Record<StatusTone, string> = {
  success: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  warning: 'bg-amber-50 text-amber-900 ring-amber-200',
  danger: 'bg-rose-50 text-rose-800 ring-rose-200',
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200',
  brand: 'bg-blue-50 text-[#1E3A8A] ring-blue-200',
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
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ${statusStyles[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
