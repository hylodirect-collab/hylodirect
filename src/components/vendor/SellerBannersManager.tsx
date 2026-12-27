'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Eye,
  Megaphone,
  PauseCircle,
  PlayCircle,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { ProductImageUploader } from '@/components/common/ProductImageUploader';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { apiFetch } from '@/lib/api/client';
import type { SellerBannerPlacement, SellerOfferBanner } from '@/types/phase4';

interface Props {
  storeId: string;
  requireBannerApproval?: boolean;
}

function toIstLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  // Convert UTC timestamp to IST (+05:30) for datetime-local input display
  const ist = new Date(d.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 16);
}

function fromIstLocalInput(localStr: string): string | null {
  const clean = localStr.trim();
  if (!clean) return null;
  const parsed = new Date(`${clean}:00+05:30`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function deriveStatusBadge(banner: SellerOfferBanner): { label: string; cls: string } {
  const now = Date.now();
  if (banner.status === 'ARCHIVED') {
    return { label: 'ARCHIVED', cls: 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300' };
  }
  if (banner.status === 'REJECTED') {
    return { label: 'REJECTED', cls: 'bg-rose-100 dark:bg-rose-900/45 text-rose-800 dark:text-rose-300' };
  }
  if (banner.status === 'CHANGES_REQUESTED') {
    return { label: 'CHANGES REQUESTED', cls: 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200' };
  }
  if (banner.status === 'PENDING_REVIEW') {
    return { label: 'PENDING REVIEW', cls: 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200' };
  }
  if (banner.status === 'DRAFT') {
    return { label: 'DRAFT', cls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300' };
  }
  if (banner.isPaused) {
    return { label: 'PAUSED', cls: 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200' };
  }
  if (banner.endAt && Date.parse(banner.endAt) < now) {
    return { label: 'EXPIRED', cls: 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300' };
  }
  if (banner.startAt && Date.parse(banner.startAt) > now) {
    return { label: 'SCHEDULED', cls: 'bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200' };
  }
  return { label: 'LIVE', cls: 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-800 dark:text-emerald-300' };
}

export function SellerBannersManager({ storeId, requireBannerApproval = true }: Props) {
  const [banners, setBanners] = useState<SellerOfferBanner[]>([]);
  const [loading, setLoading] = useState(true);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showEditor, setShowEditor] = useState(false);

  const [title, setTitle] = useState('');
  const [offerCopy, setOfferCopy] = useState('');
  const [badgeText, setBadgeText] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [placements, setPlacements] = useState<SellerBannerPlacement[]>(['store_hero']);
  const [destKind, setDestKind] = useState<'store' | 'category' | 'product' | 'bundle'>('store');
  const [destTargetId, setDestTargetId] = useState('');
  const [startIst, setStartIst] = useState('');
  const [endIst, setEndIst] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadBanners = useCallback(async (cursor?: string | null) => {
    if (!cursor) setLoading(true);
    try {
      const url = cursor
        ? `/api/v1/vendor/banners?limit=15&cursor=${encodeURIComponent(cursor)}`
        : '/api/v1/vendor/banners?limit=15';
      const res = await apiFetch(url);
      if (!res.ok) throw new Error('Could not load offer banners.');
      const data = (await res.json()) as {
        banners: SellerOfferBanner[];
        nextCursor: string | null;
        hasMore: boolean;
      };
      setBanners((prev) => (cursor ? [...prev, ...(data.banners || [])] : data.banners || []));
      setNextCursor(data.nextCursor || null);
      setHasMore(Boolean(data.hasMore));
    } catch (e) {
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'Failed to load banners.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadBanners();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadBanners, storeId]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setOfferCopy('');
    setBadgeText('');
    setPromoCode('');
    setImages([]);
    setPlacements(['store_hero']);
    setDestKind('store');
    setDestTargetId('');
    setStartIst('');
    setEndIst('');
  };

  const openEdit = (banner: SellerOfferBanner) => {
    setEditingId(banner.id);
    setTitle(banner.title);
    setOfferCopy(banner.offerCopy);
    setBadgeText(banner.badgeText || '');
    setPromoCode(banner.promoCode || '');
    setImages(banner.imageUrl ? [banner.imageUrl] : []);
    setPlacements(banner.placements?.length ? banner.placements : ['store_hero']);
    setDestKind(banner.destination?.kind || 'store');
    setDestTargetId(banner.destination?.targetId || '');
    setStartIst(toIstLocalInput(banner.startAt));
    setEndIst(toIstLocalInput(banner.endAt));
    setShowEditor(true);
    setFeedback(null);
  };

  const togglePlacement = (p: SellerBannerPlacement) => {
    setPlacements((prev) => {
      if (prev.includes(p)) {
        return prev.length > 1 ? prev.filter((item) => item !== p) : prev;
      }
      return [...prev, p];
    });
  };

  const handleSave = async (intent: 'draft' | 'submit') => {
    setFeedback(null);
    if (title.trim().length < 3) {
      setFeedback({ kind: 'err', text: 'Headline must be at least 3 characters.' });
      return;
    }
    if (offerCopy.trim().length < 5) {
      setFeedback({ kind: 'err', text: 'Short offer copy must be at least 5 characters.' });
      return;
    }
    if (!images[0]) {
      setFeedback({ kind: 'err', text: 'Upload a banner image first.' });
      return;
    }
    const startAt = fromIstLocalInput(startIst);
    const endAt = fromIstLocalInput(endIst);
    if (startAt && endAt && Date.parse(endAt) <= Date.parse(startAt)) {
      setFeedback({ kind: 'err', text: 'End time (IST) must be after start time.' });
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch('/api/v1/vendor/banners', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingId || undefined,
          title: title.trim(),
          offerCopy: offerCopy.trim(),
          badgeText: badgeText.trim() || undefined,
          promoCode: promoCode.trim() || undefined,
          imageUrl: images[0],
          galleryImages: images,
          placements,
          destination: {
            kind: destKind,
            ...(destTargetId.trim() ? { targetId: destTargetId.trim() } : {}),
          },
          startAt,
          endAt,
          intent,
        }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) throw new Error(data.error || 'Could not save banner.');
      setFeedback({ kind: 'ok', text: data.message || 'Offer banner saved.' });
      resetForm();
      setShowEditor(false);
      await loadBanners();
    } catch (e) {
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'Save failed.' });
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (bannerId: string, action: 'SUBMIT' | 'PAUSE' | 'RESUME' | 'ARCHIVE') => {
    setFeedback(null);
    try {
      const res = await apiFetch('/api/v1/vendor/banners', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bannerId, action }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Action failed.');
      await loadBanners();
    } catch (e) {
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'Could not update banner.' });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">Offer Banners & Campaigns</h3>
          </div>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            Schedule widescreen store offers (IST).{' '}
            {requireBannerApproval
              ? 'Submitted banners go through Admin review before appearing to shoppers.'
              : 'Submitted banners go live automatically during their scheduled window.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (showEditor) {
              setShowEditor(false);
              resetForm();
            } else {
              resetForm();
              setShowEditor(true);
            }
          }}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-extrabold text-white shadow-2xs hover:bg-[#172D6E]"
        >
          <Plus className="h-4 w-4" />
          {showEditor ? 'Close Editor' : 'Create Banner'}
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {showEditor && (
        <div className="space-y-4 rounded-2xl border border-[#1E3A8A]/20 dark:border-blue-700/50 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
              {editingId ? 'Edit Offer Banner' : 'New Promotional Banner'}
            </h4>
            <span className="rounded-full bg-blue-50 dark:bg-blue-950/45 px-2.5 py-0.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300">
              1280×512 WebP Auto-Optimized
            </span>
          </div>

          <ProductImageUploader
            images={images}
            onChange={setImages}
            maxImages={1}
            compactSingle
            uploadPreset="banner"
            aspectClassName="aspect-[5/2]"
            label="Banner Artwork"
            helperText="Recommended wide 5:2 image (min 100px). Auto-resized & compressed cleanly to WebP."
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Headline *</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={70}
                placeholder="e.g., Weekend Fresh Grocery Carnival"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Highlight Badge (optional)</label>
              <input
                value={badgeText}
                onChange={(e) => setBadgeText(e.target.value)}
                maxLength={24}
                placeholder="e.g., FLAT 15% OFF"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Offer Copy *</label>
              <input
                value={offerCopy}
                onChange={(e) => setOfferCopy(e.target.value)}
                maxLength={140}
                placeholder="e.g., Save on Sona Masoori rice, cooking oils & daily dairy combos"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Promo / Coupon Code (optional)</label>
              <input
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                maxLength={24}
                placeholder="e.g., SAVE50"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-sm font-mono uppercase text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Click Destination</label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <BrandedSelectField
                  value={destKind}
                  onChange={(kind) =>
                    setDestKind(kind as 'store' | 'category' | 'product' | 'bundle')
                  }
                  title="Click destination"
                  options={[
                    { value: 'store', label: 'Store Home' },
                    { value: 'category', label: 'Category Anchor' },
                    { value: 'bundle', label: 'Combo / Bundle' },
                    { value: 'product', label: 'Product ID' },
                  ]}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-200"
                />
                {destKind !== 'store' && (
                  <input
                    value={destTargetId}
                    onChange={(e) => setDestTargetId(e.target.value)}
                    placeholder="Target ID / Category slug"
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 dark:border-slate-800 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                )}
              </div>
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                <CalendarClock className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                Start Date & Time (IST, optional)
              </label>
              <input
                type="datetime-local"
                value={startIst}
                onChange={(e) => setStartIst(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                <CalendarClock className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                End Date & Time (IST, optional)
              </label>
              <input
                type="datetime-local"
                value={endIst}
                onChange={(e) => setEndIst(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">Placement Preferences</p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'store_hero', label: 'Store Page Hero Carousel' },
                  { id: 'store_card_badge', label: 'Shop by Stores Promo Pill' },
                  { id: 'homepage_highlight', label: 'Homepage Highlight Strip' },
                ] as const
              ).map((p) => {
                const active = placements.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => togglePlacement(p.id)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? 'border-[#1E3A8A] dark:border-blue-400 bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('draft')}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('submit')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#172D6E] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : requireBannerApproval ? 'Submit for Review' : 'Publish Live'}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div key={n} className="h-28 animate-pulse rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
      ) : banners.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 p-8 text-center">
          <Sparkles className="mx-auto h-7 w-7 text-slate-400" />
          <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-300">No offer banners yet</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Create your first festive deal, combo spotlight, or weekend offer banner.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {banners.map((banner) => {
            const badge = deriveStatusBadge(banner);
            return (
              <div
                key={banner.id}
                className="flex flex-col gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs sm:flex-row sm:items-center"
              >
                <div className="w-full shrink-0 sm:w-44">
                  <HyloShimmerImage
                    src={banner.imageUrl}
                    alt={banner.title}
                    className="aspect-[5/2] w-full rounded-xl bg-slate-100 dark:bg-slate-800"
                    imgClassName="object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${badge.cls}`}>
                      {badge.label}
                    </span>
                    {banner.promoCode && (
                      <span className="rounded-md bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 font-mono text-xs font-bold text-amber-900 dark:text-amber-200">
                        CODE: {banner.promoCode}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                      <Eye className="h-3 w-3" /> {banner.impressions || 0} views · {banner.clicks || 0} clicks
                    </span>
                  </div>
                  <p className="truncate text-sm font-extrabold text-slate-900 dark:text-slate-100">{banner.title}</p>
                  <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{banner.offerCopy}</p>
                  {banner.moderationNote && (
                    <p className="rounded-lg bg-amber-50 dark:bg-amber-950/40 px-2 py-1 text-xs font-semibold text-amber-900 dark:text-amber-200">
                      Admin Note: {banner.moderationNote}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 sm:flex-col sm:items-end">
                  <button
                    type="button"
                    onClick={() => openEdit(banner)}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Edit
                  </button>
                  {(banner.status === 'DRAFT' || banner.status === 'CHANGES_REQUESTED') && (
                    <button
                      type="button"
                      onClick={() => void runAction(banner.id, 'SUBMIT')}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#1E3A8A] px-2.5 py-1.5 text-xs font-bold text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Submit
                    </button>
                  )}
                  {banner.status === 'APPROVED' && (
                    <button
                      type="button"
                      onClick={() => void runAction(banner.id, banner.isPaused ? 'RESUME' : 'PAUSE')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300"
                    >
                      {banner.isPaused ? (
                        <>
                          <PlayCircle className="h-3.5 w-3.5 text-emerald-600" /> Resume
                        </>
                      ) : (
                        <>
                          <PauseCircle className="h-3.5 w-3.5 text-amber-600" /> Pause
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void runAction(banner.id, 'ARCHIVE')}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-800/60 px-2.5 py-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/35"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Archive
                  </button>
                </div>
              </div>
            );
          })}
          {hasMore && nextCursor && (
            <button
              type="button"
              onClick={() => void loadBanners(nextCursor)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-2.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Load More Banners
            </button>
          )}
        </div>
      )}
    </div>
  );
}
