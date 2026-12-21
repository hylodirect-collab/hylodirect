import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  leadingIcon?: ReactNode;
}

const buttonStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-[#1E3A8A] text-white hd-shadow-brand hover:bg-[#14295F] focus-visible:outline-[#F59E0B]',
  secondary:
    'border border-[#1E3A8A]/15 bg-[#1E3A8A]/5 text-[#1E3A8A] hover:bg-[#1E3A8A]/10 focus-visible:outline-[#1E3A8A]',
  quiet:
    'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-[#1E3A8A]',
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
      className={`inline-flex min-h-11 min-w-0 max-w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-55 ${buttonStyles[variant]} ${className}`}
      {...props}
    >
      {leadingIcon}
      <span className="min-w-0 max-w-full">{children}</span>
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

type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'brand';

const statusStyles: Record<StatusTone, string> = {
  success: 'hd-status-pill--success',
  warning: 'hd-status-pill--warning',
  danger: 'hd-status-pill--error',
  info: 'hd-status-pill--info',
  neutral: 'hd-status-pill--neutral',
  brand: 'hd-status-pill--brand',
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
      className={`hd-status-pill whitespace-nowrap ${statusStyles[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
