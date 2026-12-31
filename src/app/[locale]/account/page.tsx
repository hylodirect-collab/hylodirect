'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ChevronRight,
  Clock3,
  Compass,
  Dumbbell,
  Globe,
  Heart,
  HelpCircle,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  MapPin,
  Megaphone,
  MessageCircle,
  Moon,
  Pencil,
  ReceiptText,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Store,
  Ticket,
  User as UserIcon,
} from 'lucide-react';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { MyStampCardsStrip } from '@/components/account/MyStampCardsStrip';
import { MyHallBookingsStrip } from '@/components/account/MyHallBookingsStrip';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { StatusPill } from '@/components/common/BrandUI';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { TicketPassCard } from '@/components/common/TicketPassCard';
import { ThemeModeSwitch } from '@/components/ui/glass-controls/ThemeModeSwitch';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { useCart } from '@/components/customer/CartProvider';
import { useWishlist } from '@/components/customer/WishlistProvider';
import { useWorkspaceNavigation } from '@/components/navigation/BackNavigationProvider';
import { SmartBackButton } from '@/components/navigation/SmartBackButton';
import { apiFetch } from '@/lib/api/client';
import { normalizeUserRoles, resolveExperienceAccess } from '@/lib/auth/rbac';
import { createSignInHref } from '@/lib/auth/return-to';
import { formatItemCount } from '@/lib/format/currency';
import { formatYmdDisplay } from '@/lib/fitness/validation';
import type { ActivePassSummary } from '@/lib/fitness/types';
import type {
  AccountHubSummaryResponse,
  AccountMembershipItem,
} from '@/app/api/v1/account/hub-summary/route';

function getInitials(name?: string | null, email?: string | null): string {
  const src = (name || email?.split('@')[0] || 'U').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

function computeMembershipProgress(startDate: string, expiryDate: string): number {
  const start = Date.parse(`${startDate}T00:00:00+05:30`);
  const end = Date.parse(`${expiryDate}T23:59:59+05:30`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  const elapsed = Math.max(0, Date.now() - start);
  return Math.min(100, Math.round((elapsed / (end - start)) * 100));
}

function formatPassSlot(raw: string | undefined, locale: 'en' | 'kn'): string {
  if (!raw) return '';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleString(locale === 'kn' ? 'kn-IN' : 'en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  });
}

function AccountPageSkeleton() {
  return (
    <div className="min-h-[100svh] bg-canvas pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 px-3.5 sm:px-6">
          <div className="h-5 w-16 animate-pulse rounded-md bg-surface-subtle" />
          <div className="h-5 w-20 animate-pulse rounded-md bg-surface-subtle" />
          <div className="h-9 w-9 animate-pulse rounded-full bg-surface-subtle" />
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-4 px-3.5 py-4 sm:px-6 sm:py-5">
        <div className="h-[104px] animate-pulse rounded-3xl bg-brand/90" />
        <div className="h-28 animate-pulse rounded-2xl border border-line bg-surface" />
        <div className="h-36 animate-pulse rounded-2xl border border-line bg-surface" />
      </main>
    </div>
  );
}

function CustomerAccountContent() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const t = useTranslations('accountHub');
  const tTown = useTranslations('townHub');
  const router = useRouter();
  const searchParams = useSearchParams();
  const deniedWorkspace = searchParams.get('denied');
  const { user, ready: authReady, logout } = useAuthSession();
  const { totalCount: cartCount } = useCart();
  const { itemIds: wishlistIds } = useWishlist();
  const wsNav = useWorkspaceNavigation();

  const [addressCount, setAddressCount] = useState<number | null>(null);
  const [hub, setHub] = useState<AccountHubSummaryResponse | null>(null);
  const [selectedMembership, setSelectedMembership] = useState<AccountMembershipItem | null>(null);
  const [selectedPass, setSelectedPass] = useState<ActivePassSummary | null>(null);
  const [passesSheetOpen, setPassesSheetOpen] = useState(false);
  const [postsSheetOpen, setPostsSheetOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const roles = user
    ? normalizeUserRoles({
        role: user.role,
        roles: user.roles,
        adminRole: user.adminRole,
        hasStore: user.hasStore,
      })
    : [];
  const experiences = user?.experiences ?? resolveExperienceAccess(roles);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      router.replace(createSignInHref(locale, `/${locale}/account`));
      return;
    }

    let active = true;
    // Bounded one-shot reads only (zero onSnapshot listeners)
    if (experiences.customer) {
      void apiFetch('/api/v1/customer/addresses')
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { addresses?: unknown[] } | null) => {
          if (active && Array.isArray(data?.addresses)) {
            setAddressCount(data.addresses.length);
          }
        })
        .catch(() => undefined);
    }

    void apiFetch(`/api/v1/account/hub-summary?locale=${locale}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AccountHubSummaryResponse | null) => {
        if (active && data) setHub(data);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [authReady, experiences.customer, locale, router, user]);

  if (!authReady || !user) {
    return <AccountPageSkeleton />;
  }

  const displayName = user.displayName || user.email?.split('@')[0] || 'User';
  const initials = getInitials(user.displayName, user.email);

  const memberships = hub?.memberships ?? [];
  const passes = hub?.passes ?? [];
  const posts = hub?.posts ?? [];
  const hasFitnessBusiness = Boolean(hub?.hasFitnessBusiness);

  const activeMemberships = memberships.filter(
    (m) => m.status === 'active' && m.daysLeft >= 0
  );
  const hasActiveRightNow = activeMemberships.length > 0 || passes.length > 0;
  const hasAnyTownOrGymItems =
    memberships.length > 0 || passes.length > 0 || posts.length > 0;

  const partnerRows = [
    ...(experiences.storeOwner
      ? [
          {
            key: 'store',
            ws: 'seller' as const,
            href: `/${locale}/vendor/dashboard`,
            label: t('storeConsole'),
            sub: t('storeConsoleSub'),
            icon: Store,
            tone: 'bg-success-surface text-success',
          },
        ]
      : []),
    ...(hasFitnessBusiness || experiences.admin
      ? [
          {
            key: 'fitness',
            ws: 'seller' as const,
            href: `/${locale}/partner/fitness`,
            label: t('gymDashboard'),
            sub: t('gymDashboardSub'),
            icon: Dumbbell,
            tone: 'bg-info-surface text-brand dark:text-info',
          },
        ]
      : []),
    ...(experiences.admin
      ? [
          {
            key: 'admin',
            ws: 'admin' as const,
            href: `/${locale}/admin`,
            label: t('adminDashboard'),
            sub: t('adminDashboardSub'),
            icon: LayoutGrid,
            tone: 'bg-accent-surface text-accent-ink',
          },
        ]
      : []),
  ];

  const sectionLabelCls =
    'px-0.5 text-xs font-bold uppercase tracking-wider text-muted';
  const groupCardCls =
    'overflow-hidden rounded-2xl border border-line bg-surface shadow-2xs';
  const rowCls =
    'flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition hover:bg-surface-subtle';

  return (
    <div className="min-h-[100svh] bg-canvas pb-[calc(5.75rem+env(safe-area-inset-bottom))] text-ink">
      {/* Calm Navy Shopping Header */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 px-3.5 sm:px-6">
          <SmartBackButton
            fallbackHref={
              experiences.customer
                ? `/${locale}`
                : experiences.admin
                  ? `/${locale}/admin`
                  : `/${locale}/vendor/dashboard`
            }
            label={
              experiences.customer
                ? isKn
                  ? 'ಮಾರುಕಟ್ಟೆ'
                  : 'Market'
                : experiences.admin
                  ? t('adminDashboard')
                  : t('storeConsole')
            }
          />
          <span className="truncate text-sm font-bold text-ink">
            {t('accountTitle')}
          </span>
          <Link
            href={`/${locale}/account/settings`}
            aria-label={t('settingsMore')}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink-secondary transition hover:bg-surface-subtle"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-3.5 py-4 sm:px-6 sm:py-5">
        {deniedWorkspace && (
          <div
            role="alert"
            className="flex items-center gap-2.5 rounded-2xl border border-danger/30 bg-danger-surface p-3 text-xs font-semibold text-danger"
          >
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {isKn
                ? 'ಆ ಕಾರ್ಯಕ್ಷೇತ್ರವನ್ನು ತೆರೆಯಲು ನಿಮಗೆ ಅನುಮತಿ ಇಲ್ಲ.'
                : 'You do not have permission to open that workspace.'}
            </span>
          </div>
        )}

        {/* Calm Navy Brand Profile Card */}
        <section
          id="profile"
          className="scroll-mt-24 overflow-hidden rounded-3xl bg-brand p-4 text-white shadow-sm sm:p-5"
        >
          <div className="flex items-center gap-3.5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/12 text-lg font-bold text-white ring-2 ring-accent">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <h1
                className={`font-store-display truncate text-base font-bold sm:text-lg ${
                  isKn ? 'leading-[1.4]' : 'leading-tight'
                }`}
              >
                {displayName}
              </h1>
              <p className="mt-0.5 truncate text-xs text-white/85 tabular-nums">
                {[user.email, user.phone ? `+91 ${user.phone}` : null]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {experiences.admin && (
                  <span className="whitespace-nowrap rounded-full bg-accent/20 px-2 py-0.5 text-xs font-semibold text-accent-surface ring-1 ring-accent/45">
                    {isKn ? 'ಅಡ್ಮಿನ್' : 'Admin'}
                  </span>
                )}
                {experiences.storeOwner && (
                  <span className="whitespace-nowrap rounded-full bg-success/30 px-2 py-0.5 text-xs font-semibold text-white ring-1 ring-white/25">
                    {isKn ? 'ಅಂಗಡಿ ಮಾಲೀಕ' : 'Store Owner'}
                  </span>
                )}
                {experiences.customer && (
                  <span className="whitespace-nowrap rounded-full bg-white/15 px-2 py-0.5 text-xs font-semibold text-white ring-1 ring-white/25">
                    {isKn ? 'ಗ್ರಾಹಕ' : 'Customer'}
                  </span>
                )}
              </div>
            </div>
            <Link
              href={`/${locale}/account/profile`}
              aria-label={t('editProfile')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white ring-1 ring-white/25 transition hover:bg-white/25"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>

        {error && (
          <p role="alert" className="rounded-xl border border-danger/30 bg-danger-surface p-3 text-xs font-semibold text-danger">
            {error}
          </p>
        )}

        {/* 1. Active Right Now (conditional — completely hidden when zero active items) */}
        {hasActiveRightNow && (
          <section className="space-y-2">
            <h2 className={sectionLabelCls}>{t('sectionActiveNow')}</h2>
            <div className="space-y-2">
              {activeMemberships.slice(0, 2).map((m) => {
                const gymLabel = (isKn && m.gymNameKn ? m.gymNameKn : m.gymName) || m.gymName;
                const progressPct = computeMembershipProgress(m.startDate, m.expiryDate);
                const expiringSoon = m.daysLeft <= 7;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMembership(m)}
                    className="block w-full rounded-2xl border border-line bg-surface p-3.5 text-left shadow-2xs transition hover:border-line-strong"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <Dumbbell className="h-4 w-4 shrink-0 text-brand dark:text-info" strokeWidth={1.75} aria-hidden="true" />
                          <p
                            className={`truncate text-sm font-bold text-ink ${
                              isKn ? 'leading-[1.4]' : 'leading-snug'
                            }`}
                          >
                            {gymLabel}
                          </p>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-ink-secondary tabular-nums">
                          {m.planLabel} · {t('gymValidUntil', { date: formatYmdDisplay(m.expiryDate, locale) })}
                        </p>
                      </div>
                      <StatusPill tone={expiringSoon ? 'accent' : 'success'} className="shrink-0 whitespace-nowrap tabular-nums">
                        {t('gymDaysLeft', { days: m.daysLeft })}
                      </StatusPill>
                    </div>
                    <div
                      role="progressbar"
                      aria-valuenow={progressPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle"
                    >
                      <div
                        className={`h-full rounded-full ${expiringSoon ? 'bg-accent' : 'bg-brand dark:bg-info'}`}
                        style={{ width: `${Math.max(8, progressPct)}%` }}
                      />
                    </div>
                  </button>
                );
              })}

              {passes.slice(0, 2).map((pass) => (
                <button
                  key={pass.id}
                  type="button"
                  onClick={() => setSelectedPass(pass)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-3.5 text-left shadow-2xs transition hover:border-line-strong"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-surface text-accent-ink">
                    <Ticket className="h-4.5 w-4.5" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`truncate text-sm font-bold text-ink ${
                        isKn ? 'leading-[1.4]' : 'leading-snug'
                      }`}
                    >
                      {pass.title}
                    </p>
                    <p className="truncate text-xs text-ink-secondary tabular-nums">
                      {pass.kind === 'gym_trial' ? t('passGymTrial') : t('passEvent')}
                      {pass.slotLabel ? ` · ${formatPassSlot(pass.slotLabel, locale)}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg border border-line bg-surface-subtle px-2 py-1 font-code-id text-xs font-bold text-ink tabular-nums">
                    {pass.passCode}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 1b. Active Store Stamp Cards (progressive disclosure — hidden when empty) */}
        {experiences.customer && <MyStampCardsStrip authenticated={Boolean(user)} />}
        {experiences.customer && <MyHallBookingsStrip authenticated={Boolean(user)} />}

        {/* 2. Orders & Shopping (always visible) */}
        {experiences.customer && (
          <section className="space-y-2">
            <h2 className={sectionLabelCls}>{t('sectionOrdersShopping')}</h2>
            <div className={groupCardCls}>
              <div className="divide-y divide-line">
                <Link href={`/${locale}/orders`} className={rowCls}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-success-surface text-success">
                    <ReceiptText className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">{t('yourOrders')}</p>
                    <p className="truncate text-xs text-muted">{t('yourOrdersSub')}</p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                </Link>

                <Link href={`/${locale}/account/addresses`} className={rowCls}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-info-surface text-brand dark:text-info">
                    <MapPin className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <p className="min-w-0 flex-1 truncate text-sm font-bold text-ink">
                    {t('savedAddresses')}
                  </p>
                  {addressCount !== null && (
                    <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-muted tabular-nums">
                      {t('savedCount', { count: addressCount })}
                    </span>
                  )}
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                </Link>

                <div className="grid grid-cols-3 divide-x divide-line">
                  <Link
                    href={`/${locale}/cart`}
                    className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-2 py-2 text-center transition hover:bg-surface-subtle"
                  >
                    <ShoppingBag className="h-4 w-4 text-accent-ink" strokeWidth={1.75} aria-hidden="true" />
                    <span className="truncate text-xs font-semibold text-ink">{t('myCart')}</span>
                    {cartCount > 0 && (
                      <span className="text-[11px] font-medium text-muted tabular-nums">
                        {formatItemCount(cartCount, locale)}
                      </span>
                    )}
                  </Link>
                  <Link
                    href={`/${locale}/wishlist?from=account`}
                    className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-2 py-2 text-center transition hover:bg-surface-subtle"
                  >
                    <Heart className="h-4 w-4 text-danger" strokeWidth={1.75} aria-hidden="true" />
                    <span className="truncate text-xs font-semibold text-ink">{t('wishlist')}</span>
                    {wishlistIds.length > 0 && (
                      <span className="text-[11px] font-medium text-muted tabular-nums">
                        {t('savedCount', { count: wishlistIds.length })}
                      </span>
                    )}
                  </Link>
                  <Link
                    href={`/${locale}/account/recently-viewed`}
                    className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-2 py-2 text-center transition hover:bg-surface-subtle"
                  >
                    <Clock3 className="h-4 w-4 text-brand dark:text-info" strokeWidth={1.75} aria-hidden="true" />
                    <span className="truncate text-xs font-semibold text-ink">{t('recentlyViewed')}</span>
                  </Link>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* 3. Town Hub & Passes (Progressive Disclosure) */}
        <section className="space-y-2">
          <h2 className={sectionLabelCls}>{t('sectionTownPasses')}</h2>
          <div className={groupCardCls}>
            {!hasAnyTownOrGymItems ? (
              <Link href={`/${locale}/town-hub`} className={rowCls}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-info-surface text-brand dark:text-info">
                  <Compass className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-ink">{t('exploreTownHub')}</p>
                  <p className="truncate text-xs text-muted">{t('exploreTownHubSub')}</p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
              </Link>
            ) : (
              <div className="divide-y divide-line">
                {memberships.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedMembership(memberships[0])}
                    className={rowCls}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-success-surface text-success">
                      <Dumbbell className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink">{t('gymMembership')}</p>
                      <p className="truncate text-xs text-muted tabular-nums">
                        {(isKn && memberships[0].gymNameKn ? memberships[0].gymNameKn : memberships[0].gymName)} ·{' '}
                        {t('gymValidUntil', { date: formatYmdDisplay(memberships[0].expiryDate, locale) })}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                  </button>
                )}

                {passes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPassesSheetOpen(true)}
                    className={rowCls}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-surface text-accent-ink">
                      <Ticket className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink">{t('eventPassesTitle')}</p>
                      <p className="truncate text-xs text-muted tabular-nums">
                        {t('eventPassesCount', { count: passes.length })}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                  </button>
                )}

                {posts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPostsSheetOpen(true)}
                    className={rowCls}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-info-surface text-brand dark:text-info">
                      <Megaphone className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink">{t('myPostsTitle')}</p>
                      <p className="truncate text-xs text-muted tabular-nums">
                        {t('myPostsCount', { count: posts.length })}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                  </button>
                )}

                <Link href={`/${locale}/town-hub`} className={rowCls}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-ink-secondary">
                    <Compass className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                    {t('exploreTownHub')}
                  </p>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                </Link>
              </div>
            )}
          </div>
        </section>

        {/* 4. Preferences & Support (always visible) */}
        <section className="space-y-2">
          <h2 className={sectionLabelCls}>{t('sectionPreferences')}</h2>
          <div className={groupCardCls}>
            <div className="divide-y divide-line">
              <div className="flex min-h-[52px] items-center justify-between gap-3 px-3.5 py-2">
                <div className="flex min-w-0 items-center gap-3">
                  <Globe className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-ink">{t('language')}</p>
                    <p className="truncate text-xs text-muted">{t('languageSub')}</p>
                  </div>
                </div>
                <LanguageSwitcher compact />
              </div>

              <div className="flex min-h-[52px] items-center justify-between gap-3 px-3.5 py-2">
                <div className="flex min-w-0 items-center gap-3">
                  <Moon className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-ink">{t('theme')}</p>
                    <p className="truncate text-xs text-muted">{t('themeSub')}</p>
                  </div>
                </div>
                <ThemeModeSwitch locale={locale} compact variant="icon" />
              </div>

              <Link href={`/${locale}/account/profile`} className={rowCls}>
                <UserIcon className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink">
                  {t('editProfile')}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
              </Link>

              <Link href={`/${locale}/account/settings`} className={rowCls}>
                <Settings className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink">
                  {t('settingsMore')}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
              </Link>

              <Link href={`/${locale}/account/tickets`} className={rowCls}>
                <LifeBuoy className="h-4 w-4 shrink-0 text-brand dark:text-info" strokeWidth={1.75} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink">
                  {t('myTickets')}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
              </Link>

              <Link href={`/${locale}/account/help`} className={rowCls}>
                <HelpCircle className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-ink">{t('helpSupport')}</p>
                  <p className="truncate text-xs text-muted">{t('helpSupportSub')}</p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* 5. Manage & Partner Tools (role-gated bottom section) */}
        {partnerRows.length > 0 && (
          <section className="space-y-2">
            <h2 className={sectionLabelCls}>{t('sectionManageTools')}</h2>
            <div className={groupCardCls}>
              <div className="divide-y divide-line">
                {partnerRows.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.key}
                      href={item.href}
                      onClick={() => wsNav?.setActiveWorkspace(item.ws)}
                      className={rowCls}
                    >
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${item.tone}`}>
                        <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-ink">{item.label}</p>
                        <p className="truncate text-xs text-muted">{item.sub}</p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* Calm Danger-Tinted Sign Out */}
        <button
          type="button"
          onClick={() => setLogoutConfirmOpen(true)}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-danger/30 bg-danger-surface px-4 text-sm font-bold text-danger transition hover:opacity-90 active:scale-[0.99]"
        >
          <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span>{t('signOut')}</span>
        </button>

        <HyloTrustFooter locale={locale} variant="customer" compact />
      </main>

      {experiences.customer && (
        <CustomerBottomDock
          locale={locale}
          activeTab="account"
          user={user}
          userRole={user.role || 'customer'}
        />
      )}

      {/* Scoped Fitness Membership Detail Sheet */}
      <ActionBottomSheet
        open={Boolean(selectedMembership)}
        onClose={() => setSelectedMembership(null)}
        title={
          selectedMembership
            ? (isKn && selectedMembership.gymNameKn ? selectedMembership.gymNameKn : selectedMembership.gymName)
            : ''
        }
        subtitle={selectedMembership?.landmark}
        footer={
          selectedMembership ? (
            <div data-surface="fitness" className="grid grid-cols-2 gap-2">
              <a
                href={selectedMembership.mapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface text-xs font-semibold text-ink hover:bg-surface-subtle"
              >
                <MapPin className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('gymOpenDirections')}</span>
              </a>
              {(isKn ? selectedMembership.renewWhatsappHrefKn : selectedMembership.renewWhatsappHrefEn) ? (
                <a
                  href={isKn ? selectedMembership.renewWhatsappHrefKn : selectedMembership.renewWhatsappHrefEn}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-sf-cta text-xs font-semibold text-white hover:bg-sf-cta-hover"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t('gymRenewWhatsapp')}</span>
                </a>
              ) : (
                <Link
                  href={`/${locale}/town-hub?tab=gyms`}
                  onClick={() => setSelectedMembership(null)}
                  className="flex min-h-[44px] items-center justify-center rounded-xl bg-sf-cta text-xs font-semibold text-white hover:bg-sf-cta-hover"
                >
                  {t('openInTownHub')}
                </Link>
              )}
            </div>
          ) : null
        }
      >
        {selectedMembership && (
          <div data-surface="fitness" data-module="gyms" className="space-y-3">
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-sf-accent-border bg-sf-accent-soft p-3.5">
              <div className="min-w-0">
                <p className="text-xs font-medium text-ink-secondary">{selectedMembership.planLabel} · {selectedMembership.batchLabel}</p>
                <p className="mt-0.5 text-sm font-bold text-ink tabular-nums">
                  {t('gymValidUntil', { date: formatYmdDisplay(selectedMembership.expiryDate, locale) })}
                </p>
              </div>
              <StatusPill
                tone={
                  selectedMembership.status === 'paused'
                    ? 'neutral'
                    : selectedMembership.daysLeft < 0
                      ? 'danger'
                      : selectedMembership.daysLeft <= 7
                        ? 'accent'
                        : 'success'
                }
                className="shrink-0 tabular-nums"
              >
                {selectedMembership.status === 'paused'
                  ? t('gymPaused')
                  : selectedMembership.daysLeft < 0
                    ? t('gymExpired')
                    : t('gymDaysLeft', { days: selectedMembership.daysLeft })}
              </StatusPill>
            </div>
            <div
              role="progressbar"
              aria-valuenow={computeMembershipProgress(selectedMembership.startDate, selectedMembership.expiryDate)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle"
            >
              <div
                className="h-full rounded-full bg-sf-cta"
                style={{
                  width: `${Math.max(
                    6,
                    computeMembershipProgress(selectedMembership.startDate, selectedMembership.expiryDate)
                  )}%`,
                }}
              />
            </div>
          </div>
        )}
      </ActionBottomSheet>

      {/* Single Ticket Pass Sheet */}
      <ActionBottomSheet
        open={Boolean(selectedPass)}
        onClose={() => setSelectedPass(null)}
        title={selectedPass?.title || ''}
        subtitle={selectedPass?.venueLabel || selectedPass?.subtitle}
      >
        {selectedPass && (
          <div data-surface={selectedPass.kind === 'gym_trial' ? 'fitness' : 'town'}>
            <TicketPassCard
              tone={selectedPass.kind === 'gym_trial' ? 'fitness' : 'events'}
              passBadge={selectedPass.kind === 'gym_trial' ? t('passGymTrial') : t('passEvent')}
              statusLabel={tTown('passActiveBadge')}
              title={selectedPass.title}
              subtitle={selectedPass.subtitle}
              slotLabel={formatPassSlot(selectedPass.slotLabel, locale)}
              venueLabel={selectedPass.venueLabel}
              passCode={selectedPass.passCode}
              codeLabel={tTown('rsvpPassCodeLabel')}
              codeHint={tTown('rsvpPassHint')}
              copyLabel={tTown('passCopyBtn')}
              copiedLabel={tTown('passCopiedBtn')}
            />
          </div>
        )}
      </ActionBottomSheet>

      {/* All Active Passes Sheet */}
      <ActionBottomSheet
        open={passesSheetOpen}
        onClose={() => setPassesSheetOpen(false)}
        title={t('eventPassesTitle')}
      >
        <div data-surface="town" className="space-y-2">
          {passes.map((pass) => (
            <button
              key={pass.id}
              type="button"
              onClick={() => {
                setPassesSheetOpen(false);
                setSelectedPass(pass);
              }}
              className="flex w-full items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-3 text-left hover:bg-surface-subtle"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink">{pass.title}</p>
                <p className="truncate text-xs text-muted tabular-nums">
                  {pass.kind === 'gym_trial' ? t('passGymTrial') : t('passEvent')}
                  {pass.slotLabel ? ` · ${formatPassSlot(pass.slotLabel, locale)}` : ''}
                </p>
              </div>
              <span className="shrink-0 rounded-lg border border-line bg-surface-subtle px-2 py-1 font-code-id text-xs font-bold text-ink tabular-nums">
                {pass.passCode}
              </span>
            </button>
          ))}
        </div>
      </ActionBottomSheet>

      {/* User's Town Hub Posts Sheet */}
      <ActionBottomSheet
        open={postsSheetOpen}
        onClose={() => setPostsSheetOpen(false)}
        title={t('myPostsTitle')}
      >
        <div data-surface="town" className="space-y-2">
          {posts.map((post) => (
            <Link
              key={post.id}
              href={`/${locale}/town-hub/${encodeURIComponent(post.type)}/${encodeURIComponent(post.id)}`}
              onClick={() => setPostsSheetOpen(false)}
              className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-3 hover:bg-surface-subtle"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-ink">{post.title}</p>
                <p className="truncate text-xs text-muted capitalize">{post.type.replace('_', ' ')}</p>
              </div>
              <StatusPill tone={post.status === 'active' ? 'success' : 'neutral'} className="shrink-0 capitalize">
                {post.status.replace('_', ' ')}
              </StatusPill>
            </Link>
          ))}
        </div>
      </ActionBottomSheet>

      <ConfirmModal
        open={logoutConfirmOpen}
        onClose={() => setLogoutConfirmOpen(false)}
        busy={signingOut}
        severity="warning"
        title={isKn ? 'HyloDirect ನಿಂದ ಸೈನ್ ಔಟ್ ಮಾಡುವಿರಾ?' : 'Sign out of HyloDirect?'}
        entityName={user.displayName || user.email || undefined}
        description={
          isKn
            ? 'ಈ ಸಾಧನದಲ್ಲಿ ನಿಮ್ಮ ಸುರಕ್ಷಿತ ಸೆಷನ್ ಕೊನೆಗೊಳ್ಳುತ್ತದೆ.'
            : 'Your secure session will end on this device.'
        }
        confirmLabel={t('signOut')}
        cancelLabel={isKn ? 'ರದ್ದುಮಾಡಿ' : 'Cancel'}
        onConfirm={async () => {
          setSigningOut(true);
          try {
            await logout();
            if (typeof window !== 'undefined') {
              window.sessionStorage.setItem('hylodirect_logout_notice', '1');
            }
            setLogoutConfirmOpen(false);
            router.replace(`/${locale}`);
          } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Unable to sign out.');
          } finally {
            setSigningOut(false);
          }
        }}
      />
    </div>
  );
}

export default function CustomerAccountPage() {
  return (
    <Suspense fallback={<AccountPageSkeleton />}>
      <CustomerAccountContent />
    </Suspense>
  );
}
