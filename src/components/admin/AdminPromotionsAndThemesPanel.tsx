'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Megaphone, Package, Palette, RefreshCw, XCircle } from 'lucide-react';
import { HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { apiFetch } from '@/lib/api/client';
import { normalizeStoreThemeConfig } from '@/lib/store/theme-guardrails';
import type { SellerOfferBanner, StoreBundle, StoreThemeConfig } from '@/types/phase4';

interface ThemeModerationItem {
  storeId: string;
  storeNameEn: string;
  cityId: string;
  ownerUid: string;
  theme: StoreThemeConfig;
}

export function AdminPromotionsAndThemesPanel() {
  const [banners, setBanners] = useState<SellerOfferBanner[]>([]);
  const [bundles, setBundles] = useState<StoreBundle[]>([]);
  const [themes, setThemes] = useState<ThemeModerationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'banners' | 'bundles' | 'themes'>('banners');
  const [queueView, setQueueView] = useState<'pending' | 'processed'>('pending');
  const [pageCursors, setPageCursors] = useState<{
    banners: string | null;
    bundles: string | null;
    themes: string | null;
  }>({ banners: null, bundles: null, themes: null });
  const [pageHasMore, setPageHasMore] = useState({
    banners: false,
    bundles: false,
    themes: false,
  });
  const [noteByKey, setNoteByKey] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const viewCacheRef = useRef<
    Partial<
      Record<
        'pending' | 'processed',
        {
          banners: SellerOfferBanner[];
          bundles: StoreBundle[];
          themes: ThemeModerationItem[];
          cursors: { banners: string | null; bundles: string | null; themes: string | null };
          hasMore: { banners: boolean; bundles: boolean; themes: boolean };
        }
      >
    >
  >({});

  const loadQueue = useCallback(async (
    view: 'pending' | 'processed',
    cursors: { banners?: string | null; bundles?: string | null; themes?: string | null } = {},
    append = false,
    silent = false
  ) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const params = new URLSearchParams({ limit: '30', view });
      if (cursors.banners) params.set('bannerCursor', cursors.banners);
      if (cursors.bundles) params.set('bundleCursor', cursors.bundles);
      if (cursors.themes) params.set('themeCursor', cursors.themes);
      const res = await apiFetch(`/api/v1/admin/phase4?${params.toString()}`);
      if (!res.ok) throw new Error('Could not load store promotions & themes queue.');
      const data = (await res.json()) as {
        banners?: SellerOfferBanner[];
        bundles?: StoreBundle[];
        themes?: ThemeModerationItem[];
        nextBannerCursor?: string | null;
        nextBundleCursor?: string | null;
        nextThemeCursor?: string | null;
        hasMoreBanners?: boolean;
        hasMoreBundles?: boolean;
        hasMoreThemes?: boolean;
      };
      const mergePage = <T extends { id?: string; storeId?: string }>(
        previous: T[],
        incoming: T[] | undefined,
        key: 'id' | 'storeId'
      ) => {
        if (!append) return incoming || [];
        const seen = new Set(previous.map((item) => item[key]));
        return [...previous, ...(incoming || []).filter((item) => !seen.has(item[key]))];
      };
      const nextCursors = {
        banners: data.nextBannerCursor || null,
        bundles: data.nextBundleCursor || null,
        themes: data.nextThemeCursor || null,
      };
      const nextHasMore = {
        banners: Boolean(data.hasMoreBanners),
        bundles: Boolean(data.hasMoreBundles),
        themes: Boolean(data.hasMoreThemes),
      };
      const prevCached = viewCacheRef.current[view];
      const nextBanners = mergePage(append ? prevCached?.banners || [] : [], data.banners, 'id');
      const nextBundles = mergePage(append ? prevCached?.bundles || [] : [], data.bundles, 'id');
      const nextThemes = mergePage(append ? prevCached?.themes || [] : [], data.themes, 'storeId');
      viewCacheRef.current[view] = {
        banners: nextBanners,
        bundles: nextBundles,
        themes: nextThemes,
        cursors: nextCursors,
        hasMore: nextHasMore,
      };
      setBanners(nextBanners);
      setBundles(nextBundles);
      setThemes(nextThemes);
      setPageCursors(nextCursors);
      setPageHasMore(nextHasMore);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Failed to load moderation queue.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadQueue('pending', {}, false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadQueue]);

  const moderate = async (
    entityType: 'banner' | 'bundle' | 'theme',
    entityId: string,
    action: 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES'
  ) => {
    const key = `${entityType}:${entityId}`;
    const note = (noteByKey[key] || '').trim();
    if ((action === 'REJECT' || action === 'REQUEST_CHANGES') && !note) {
      setMessage('Enter a moderation note before rejecting or requesting changes.');
      return;
    }

    setBusyKey(key);
    setMessage(null);
    try {
      const res = await apiFetch('/api/v1/admin/phase4', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entityType, entityId, action, note }),
      });
      const data = (await res.json()) as { error?: string; status?: string };
      if (!res.ok) throw new Error(data.error || 'Moderation update failed.');
      setMessage(`Updated ${entityType} (${entityId}) to ${data.status}.`);
      if (queueView === 'pending') {
        if (entityType === 'banner') setBanners((items) => items.filter((item) => item.id !== entityId));
        if (entityType === 'bundle') setBundles((items) => items.filter((item) => item.id !== entityId));
        if (entityType === 'theme') setThemes((items) => items.filter((item) => item.storeId !== entityId));
        // Invalidate cached processed view so newly moderated item shows on next switch
        delete viewCacheRef.current.processed;
        if (viewCacheRef.current.pending) {
          if (entityType === 'banner') {
            viewCacheRef.current.pending.banners = viewCacheRef.current.pending.banners.filter((item) => item.id !== entityId);
          }
          if (entityType === 'bundle') {
            viewCacheRef.current.pending.bundles = viewCacheRef.current.pending.bundles.filter((item) => item.id !== entityId);
          }
          if (entityType === 'theme') {
            viewCacheRef.current.pending.themes = viewCacheRef.current.pending.themes.filter((item) => item.storeId !== entityId);
          }
        }
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Moderation failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const pendingBanners = banners.filter((b) => b.status === 'PENDING_REVIEW').length;
  const pendingBundles = bundles.filter((b) => b.status === 'PENDING_APPROVAL').length;
  const pendingThemes = themes.filter((t) => normalizeStoreThemeConfig(t.theme).status === 'PENDING_REVIEW').length;

  const switchQueueView = (view: 'pending' | 'processed') => {
    if (queueView === view) return;
    setQueueView(view);
    const cached = viewCacheRef.current[view];
    if (cached) {
      setBanners(cached.banners);
      setBundles(cached.bundles);
      setThemes(cached.themes);
      setPageCursors(cached.cursors);
      setPageHasMore(cached.hasMore);
      setLoading(false);
      void loadQueue(view, {}, false, true);
      return;
    }
    setBanners([]);
    setBundles([]);
    setThemes([]);
    setPageCursors({ banners: null, bundles: null, themes: null });
    setPageHasMore({ banners: false, bundles: false, themes: false });
    void loadQueue(view, {}, false, false);
  };

  const renderEmptyState = (
    entity: 'banners' | 'bundles' | 'themes',
    IconComp: typeof Megaphone
  ) => (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 px-4 py-7 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white dark:bg-slate-900 text-slate-400 shadow-2xs">
        <IconComp className="h-5 w-5" />
      </div>
      <p className="mt-2.5 text-sm font-extrabold text-slate-900 dark:text-slate-100">
        {queueView === 'pending'
          ? `No pending ${entity} to review`
          : `No processed ${entity} yet`}
      </p>
      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
        {queueView === 'pending'
          ? 'New merchant submissions appear here automatically.'
          : 'Previously reviewed items appear in this archive.'}
      </p>
      <button
        type="button"
        onClick={() => switchQueueView(queueView === 'pending' ? 'processed' : 'pending')}
        className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800"
      >
        {queueView === 'pending' ? 'View Approved / Processed' : 'Back to Pending Queue'}
      </button>
    </div>
  );

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs sm:p-3.5">
      {/* Row 1: Primary entity tabs (full-width scroll, zero collision) */}
      <div className="space-y-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
        <div className="flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            onClick={() => setTab('banners')}
            className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-extrabold transition ${
              tab === 'banners'
                ? 'bg-[#1E3A8A] text-white shadow-2xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70'
            }`}
          >
            <Megaphone className="h-3.5 w-3.5 shrink-0" />
            <span>Banners ({queueView === 'pending' ? pendingBanners : banners.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('bundles')}
            className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-extrabold transition ${
              tab === 'bundles'
                ? 'bg-[#1E3A8A] text-white shadow-2xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70'
            }`}
          >
            <Package className="h-3.5 w-3.5 shrink-0" />
            <span>Bundles ({queueView === 'pending' ? pendingBundles : bundles.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('themes')}
            className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-extrabold transition ${
              tab === 'themes'
                ? 'bg-[#1E3A8A] text-white shadow-2xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70'
            }`}
          >
            <Palette className="h-3.5 w-3.5 shrink-0" />
            <span>Themes ({queueView === 'pending' ? pendingThemes : themes.length})</span>
          </button>
        </div>

        {/* Row 2: Pending | Approved segmented toggle + Refresh */}
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Moderation status"
            className="inline-flex shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 p-0.5"
          >
            {(['pending', 'processed'] as const).map((view) => (
              <button
                key={view}
                type="button"
                role="tab"
                aria-selected={queueView === view}
                onClick={() => switchQueueView(view)}
                className={`min-h-[34px] whitespace-nowrap rounded-lg px-3 text-xs font-extrabold transition ${
                  queueView === view
                    ? 'bg-[#1E3A8A] text-white shadow-2xs'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-950'
                }`}
              >
                {view === 'pending' ? 'Pending' : 'Approved'}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={loading || refreshing}
            onClick={() => void loadQueue(queueView, {}, false, true)}
            aria-label="Refresh offers and themes"
            title="Refresh"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading || refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {message && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/45 px-3 py-2 text-xs font-bold text-[#1E3A8A] dark:text-blue-300">
          {message}
        </div>
      )}

      {loading ? (
        <div className="h-28 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
      ) : tab === 'banners' ? (
        banners.length === 0 ? (
          renderEmptyState('banners', Megaphone)
        ) : (
          <div className="space-y-3">
            {banners.map((b) => {
              const key = `banner:${b.id}`;
              return (
                <div key={b.id} className="space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5">
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <div className="w-full shrink-0 sm:w-44">
                      <HyloShimmerImage
                        src={b.imageUrl}
                        alt={b.title}
                        className="aspect-[5/2] w-full rounded-xl bg-slate-100 dark:bg-slate-800"
                        imgClassName="object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-extrabold text-slate-800 dark:text-slate-200">
                          {b.status}
                        </span>
                        <span className="text-xs font-bold text-[#1E3A8A] dark:text-blue-300">{b.storeNameEn || b.storeId}</span>
                        {b.promoCode && (
                          <span className="rounded bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 font-mono text-xs font-bold text-amber-900 dark:text-amber-200">
                            {b.promoCode}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-extrabold text-slate-900 dark:text-slate-100">{b.title}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{b.offerCopy}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Placements: {b.placements?.join(', ') || 'store_hero'} · Window:{' '}
                        {b.startAt ? new Date(b.startAt).toLocaleString('en-IN') : 'Immediate'} →{' '}
                        {b.endAt ? new Date(b.endAt).toLocaleString('en-IN') : 'No expiry'}
                      </p>
                    </div>
                  </div>
                  {queueView === 'pending' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={noteByKey[key] || ''}
                      onChange={(e) => setNoteByKey((prev) => ({ ...prev, [key]: e.target.value }))}
                      placeholder="Review note (required for reject / changes)"
                      className="min-w-[200px] flex-1 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      disabled={busyKey === key}
                      onClick={() => void moderate('banner', b.id, 'APPROVE')}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <Check className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === key}
                      onClick={() => void moderate('banner', b.id, 'REQUEST_CHANGES')}
                      className="rounded-xl bg-amber-100 dark:bg-amber-900/45 px-3 py-1.5 text-xs font-bold text-amber-900 dark:text-amber-200"
                    >
                      Request Changes
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === key}
                      onClick={() => void moderate('banner', b.id, 'REJECT')}
                      className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : tab === 'bundles' ? (
        bundles.length === 0 ? (
          renderEmptyState('bundles', Package)
        ) : (
          <div className="space-y-3">
            {bundles.map((bundle) => {
              const key = `bundle:${bundle.id}`;
              return (
                <div key={bundle.id} className="space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-extrabold text-slate-800 dark:text-slate-200">
                        {bundle.status}
                      </span>
                      <p className="mt-1 text-sm font-extrabold text-slate-900 dark:text-slate-100">
                        {bundle.name.en} · ₹{bundle.bundlePrice} (MRP ₹{bundle.mrp})
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {bundle.storeNameEn || bundle.storeId} · {bundle.constituents.length} items:{' '}
                        {bundle.constituents.map((c) => `${c.qtyPerBundle}× ${c.name.en}`).join(', ')}
                      </p>
                    </div>
                  </div>
                  {queueView === 'pending' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={noteByKey[key] || ''}
                      onChange={(e) => setNoteByKey((prev) => ({ ...prev, [key]: e.target.value }))}
                      placeholder="Review note"
                      className="min-w-[200px] flex-1 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      disabled={busyKey === key}
                      onClick={() => void moderate('bundle', bundle.id, 'APPROVE')}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <Check className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === key}
                      onClick={() => void moderate('bundle', bundle.id, 'REQUEST_CHANGES')}
                      className="rounded-xl bg-amber-100 dark:bg-amber-900/45 px-3 py-1.5 text-xs font-bold text-amber-900 dark:text-amber-200"
                    >
                      Request Changes
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === key}
                      onClick={() => void moderate('bundle', bundle.id, 'REJECT')}
                      className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : themes.length === 0 ? (
        renderEmptyState('themes', Palette)
      ) : (
        <div className="space-y-3">
          {themes.map((item) => {
            const key = `theme:${item.storeId}`;
            const safeTheme = normalizeStoreThemeConfig(item.theme);
            return (
              <div key={item.storeId} className="space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className="h-8 w-8 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs"
                    style={{ backgroundColor: safeTheme.accentHex }}
                  />
                  <div>
                    <p className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                      {item.storeNameEn}{' '}
                      <span className="ml-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                        {safeTheme.status}
                      </span>
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Template: {safeTheme.layoutTemplate} · Accent: {safeTheme.accentHex} · Tagline:{' '}
                      {safeTheme.tagline || '—'}
                    </p>
                  </div>
                </div>
                {queueView === 'pending' && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={noteByKey[key] || ''}
                    onChange={(e) => setNoteByKey((prev) => ({ ...prev, [key]: e.target.value }))}
                    placeholder="Theme review note"
                    className="min-w-[200px] flex-1 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={busyKey === key}
                    onClick={() => void moderate('theme', item.storeId, 'APPROVE')}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                  >
                    <Check className="h-3.5 w-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === key}
                    onClick={() => void moderate('theme', item.storeId, 'REQUEST_CHANGES')}
                    className="rounded-xl bg-amber-100 dark:bg-amber-900/45 px-3 py-1.5 text-xs font-bold text-amber-900 dark:text-amber-200"
                  >
                    Request Changes
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === key}
                    onClick={() => void moderate('theme', item.storeId, 'REJECT')}
                    className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </button>
                </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {pageHasMore[tab] && (
        <button
          type="button"
          disabled={loading}
          onClick={() =>
            void loadQueue(
              queueView,
              {
                banners: pageCursors.banners,
                bundles: pageCursors.bundles,
                themes: pageCursors.themes,
              },
              true
            )
          }
          className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 disabled:opacity-50"
        >
          {loading ? 'Loading…' : 'Load More'}
        </button>
      )}
    </div>
  );
}
