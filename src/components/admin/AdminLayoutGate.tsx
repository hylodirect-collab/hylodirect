'use client';

import { useEffect, type ReactNode } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { normalizeUserRoles } from '@/lib/auth/rbac';
import { createSignInHref } from '@/lib/auth/return-to';

export function AdminLayoutGate({ children }: { children: ReactNode }) {
  const { user, ready } = useAuthSession();
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const locale = ((params?.locale as string) || 'en') as 'en' | 'kn';

  const hasAdminAccess = Boolean(
    user &&
      (user.experiences?.admin ??
        normalizeUserRoles({
          role: user.role,
          roles: user.roles,
          adminRole: user.adminRole,
          hasStore: user.hasStore,
        }).includes('admin'))
  );

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace(createSignInHref(locale, pathname || `/${locale}/admin`));
      return;
    }
    if (!hasAdminAccess) {
      router.replace(user.experiences?.storeOwner ? `/${locale}/seller` : `/${locale}`);
    }
  }, [hasAdminAccess, ready, user, locale, pathname, router]);

  if (!ready || !user || !hasAdminAccess) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--hd-canvas)] text-xs font-medium text-slate-600">
        {!ready ? 'Restoring session...' : 'Verifying admin session...'}
      </div>
    );
  }

  return <>{children}</>;
}
