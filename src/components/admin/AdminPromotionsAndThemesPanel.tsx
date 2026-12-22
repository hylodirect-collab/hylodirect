'use client';

import { useCallback, useEffect, useState } from 'react';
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

  const loadQueue = useCallback(async (
    view: 'pending' | 'processed',
    cursors: { banners?: string | null; bundles?: string | null; themes?: string | null } = {},
    append = false
  ) => {
    setLoading(true);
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
      setBanners((previous) => mergePage(previous, data.banners, 'id'));
      setBundles((previous) => mergePage(previous, data.bundles, 'id'));
      setThemes((previous) => mergePage(previous, data.themes, 'storeId'));
      setPageCursors({
        banners: data.nextBannerCursor || null,
        bundles: data.nextBundleCursor || null,
        themes: data.nextThemeCursor || null,
      });
      setPageHasMore({
        banners: Boolean(data.hasMoreBanners),
        bundles: Boolean(data.hasMoreBundles),
        themes: Boolean(data.hasMoreThemes),
      });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Failed to load moderation queue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue('pending', {}, false);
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

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-slate-900">
            Store Offer Banners, Combos & Theme Reviews
          </h3>
          <p className="text-xs text-slate-600">
            Audit-logged moderation for merchant banners, bundled combos, and custom storefronts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadQueue(queueView, {}, false)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {message && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-[#1E3A8A]">
          {message}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-100 pb-3">
        <button
          type="button"
          onClick={() => setTab('banners')}
          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold ${
            tab === 'banners' ? 'bg-[#1E3A8A] text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          <Megaphone className="h-3.5 w-3.5" />
          Banners ({banners.length})
          {queueView === 'pending' && pendingBanners > 0 && (
            <span className="rounded-full bg-amber-400 px-1.5 text-xs text-slate-950">
              {pendingBanners}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('bundles')}
          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold ${
            tab === 'bundles' ? 'bg-[#1E3A8A] text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          <Package className="h-3.5 w-3.5" />
          Bundles ({bundles.length})
          {queueView === 'pending' && pendingBundles > 0 && (
            <span className="rounded-full bg-amber-400 px-1.5 text-xs text-slate-950">
              {pendingBundles}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('themes')}
          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold ${
            tab === 'themes' ? 'bg-[#1E3A8A] text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          <Palette className="h-3.5 w-3.5" />
          Themes ({themes.length})
          {queueView === 'pending' && pendingThemes > 0 && (
            <span className="rounded-full bg-amber-400 px-1.5 text-xs text-slate-950">
              {pendingThemes}
            </span>
          )}
        </button>
      </div>

      <div className="flex gap-2" role="tablist" aria-label="Moderation status">
        {(['pending', 'processed'] as const).map((view) => (
          <button
            key={view}
            type="button"
            role="tab"
            aria-selected={queueView === view}
            onClick={() => {
              if (queueView === view) return;
              setQueueView(view);
              setBanners([]);
              setBundles([]);
              setThemes([]);
              setPageCursors({ banners: null, bundles: null, themes: null });
              setPageHasMore({ banners: false, bundles: false, themes: false });
              void loadQueue(view, {}, false);
            }}
            className={`min-h-[40px] rounded-xl px-3 text-xs font-extrabold ${
              queueView === view ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            {view === 'pending' ? 'Pending' : 'Approved / Processed'}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-28 animate-pulse rounded-xl bg-slate-100" />
      ) : tab === 'banners' ? (
        banners.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            {queueView === 'pending' ? 'No pending store banners.' : 'No processed store banners.'}
          </p>
        ) : (
          <div className="space-y-3">
            {banners.map((b) => {
              const key = `banner:${b.id}`;
              return (
                <div key={b.id} className="space-y-2.5 rounded-2xl border border-slate-200 p-3.5">
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <div className="w-full shrink-0 sm:w-44">
                      <HyloShimmerImage
                        src={b.imageUrl}
                        alt={b.title}
                        className="aspect-[5/2] w-full rounded-xl bg-slate-100"
                        imgClassName="object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-extrabold text-slate-800">
                          {b.status}
                        </span>
                        <span className="text-xs font-bold text-[#1E3A8A]">{b.storeNameEn || b.storeId}</span>
                        {b.promoCode && (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-xs font-bold text-amber-900">
                            {b.promoCode}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-extrabold text-slate-900">{b.title}</p>
                      <p className="text-xs text-slate-600">{b.offerCopy}</p>
                      <p className="text-xs text-slate-500">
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
                      className="min-w-[200px] flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-900"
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
                      className="rounded-xl bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-900"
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
          <p className="py-6 text-center text-xs text-slate-500">
            {queueView === 'pending' ? 'No pending store bundles.' : 'No processed store bundles.'}
          </p>
        ) : (
          <div className="space-y-3">
            {bundles.map((bundle) => {
              const key = `bundle:${bundle.id}`;
              return (
                <div key={bundle.id} className="space-y-2.5 rounded-2xl border border-slate-200 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-extrabold text-slate-800">
                        {bundle.status}
                      </span>
                      <p className="mt-1 text-sm font-extrabold text-slate-900">
                        {bundle.name.en} · ₹{bundle.bundlePrice} (MRP ₹{bundle.mrp})
                      </p>
                      <p className="text-xs text-slate-600">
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
                      className="min-w-[200px] flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-900"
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
                      className="rounded-xl bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-900"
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
        <p className="py-6 text-center text-xs text-slate-500">
          {queueView === 'pending' ? 'No pending store themes.' : 'No processed store themes.'}
        </p>
      ) : (
        <div className="space-y-3">
          {themes.map((item) => {
            const key = `theme:${item.storeId}`;
            const safeTheme = normalizeStoreThemeConfig(item.theme);
            return (
              <div key={item.storeId} className="space-y-2.5 rounded-2xl border border-slate-200 p-3.5">
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className="h-8 w-8 rounded-xl border border-slate-200 shadow-2xs"
                    style={{ backgroundColor: safeTheme.accentHex }}
                  />
                  <div>
                    <p className="text-sm font-extrabold text-slate-900">
                      {item.storeNameEn}{' '}
                      <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
                        {safeTheme.status}
                      </span>
                    </p>
                    <p className="text-xs text-slate-600">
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
                    className="min-w-[200px] flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-900"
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
                    className="rounded-xl bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-900"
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
          className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-4 text-xs font-extrabold text-[#1E3A8A] disabled:opacity-50"
        >
          {loading ? 'Loading…' : 'Load More'}
        </button>
      )}
    </div>
  );
}
