'use client';

import Link from 'next/link';
import { LayoutDashboard, ShoppingBag, Store, User as UserIcon } from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { useWorkspaceNavigation } from '@/components/navigation/BackNavigationProvider';
import { normalizeUserRoles, resolveExperienceAccess } from '@/lib/auth/rbac';

interface RoleExperienceSwitcherProps {
  currentExperience: 'customer' | 'storeOwner' | 'admin';
  locale: 'en' | 'kn';
  variant?: 'pills' | 'menu';
  onNavigate?: () => void;
  className?: string;
}

export function RoleExperienceSwitcher({
  currentExperience,
  locale,
  variant = 'pills',
  onNavigate,
  className = '',
}: RoleExperienceSwitcherProps) {
  const isKn = locale === 'kn';
  const { user } = useAuthSession();
  const wsNav = useWorkspaceNavigation();

  if (!user) return null;

  const roles = normalizeUserRoles({
    role: user.role,
    roles: user.roles,
    adminRole: user.adminRole,
    hasStore: user.hasStore,
  });
  const experiences = user.experiences ?? resolveExperienceAccess(roles);

  const items: Array<{
    key: string;
    ws: 'customer' | 'seller' | 'admin';
    href: string;
    label: string;
    icon: typeof ShoppingBag;
    cls: string;
  }> = [];

  if (experiences.customer && currentExperience !== 'customer') {
    items.push({
      key: 'shop',
      ws: 'customer',
      href: `/${locale}`,
      label: isKn ? 'ಶಾಪಿಂಗ್' : 'Switch to Shopping',
      icon: ShoppingBag,
      cls: 'border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 text-[#1E3A8A] dark:text-blue-300 hover:bg-amber-100',
    });
    items.push({
      key: 'account',
      ws: 'customer',
      href: `/${locale}/account`,
      label: isKn ? 'ಗ್ರಾಹಕ ಖಾತೆ' : 'Customer Account',
      icon: UserIcon,
      cls: 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800',
    });
  }

  if (experiences.storeOwner && currentExperience !== 'storeOwner') {
    items.push({
      key: 'store',
      ws: 'seller',
      href: `/${locale}/vendor/dashboard`,
      label: isKn ? 'ಅಂಗಡಿ ಕನ್ಸೋಲ್' : 'Store Console',
      icon: Store,
      cls: 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100',
    });
  }

  if (experiences.admin && currentExperience !== 'admin') {
    items.push({
      key: 'admin',
      ws: 'admin',
      href: `/${locale}/admin`,
      label: isKn ? 'ಅಡ್ಮಿನ್' : 'Admin Dashboard',
      icon: LayoutDashboard,
      cls: 'border-[#1E3A8A]/25 dark:border-blue-700/55 bg-[#1E3A8A] text-white hover:bg-[#14295F]',
    });
  }

  if (items.length === 0) return null;

  if (variant === 'menu') {
    return (
      <div
        aria-label={isKn ? 'ಅನುಭವ ಬದಲಿಸಿ' : 'Switch experience'}
        className={`flex flex-col divide-y divide-slate-100 dark:divide-slate-800 ${className}`}
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.key}
              href={item.href}
              onClick={() => {
                wsNav?.setActiveWorkspace(item.ws);
                onNavigate?.();
              }}
              className="flex min-h-[42px] items-center gap-2.5 px-3 py-2 text-xs font-bold text-slate-800 dark:text-slate-200 transition hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-[#1E3A8A] dark:hover:text-blue-300"
            >
              <Icon className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </div>
    );
  }

  return (
    <div
      aria-label={isKn ? 'ಅನುಭವ ಬದಲಿಸಿ' : 'Switch experience'}
      className={`flex flex-wrap items-center gap-1.5 ${className}`}
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <Link
            key={item.key}
            href={item.href}
            onClick={() => {
              wsNav?.setActiveWorkspace(item.ws);
              onNavigate?.();
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold shadow-2xs transition ${item.cls}`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </div>
  );
}
