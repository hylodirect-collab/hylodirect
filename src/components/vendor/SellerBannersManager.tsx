'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Eye,
  Megaphone,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { FieldInfoTooltip } from '@/components/common/FieldInfoTooltip';
import { HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { ProductImageUploader } from '@/components/common/ProductImageUploader';
import {
  StickyBulkActionBar,
  StickyButton,
} from '@/components/common/StickyActionSystem';
import { apiFetch } from '@/lib/api/client';
import type { SellerBannerPlacement, SellerOfferBanner } from '@/types/phase4';

interface Props {
  storeId: string;
  requireBannerApproval?: boolean;
}

type FilterKey = 'all' | 'active' | 'scheduled' | 'paused_draft';

interface OfferTemplate {
  id: string;
  label: string;
  tagline: string;
  title: string;
  badgeText: string;
  offerCopy: string;
  promoCode: string;
  destKind: 'store' | 'category' | 'product' | 'bundle';
  placements: SellerBannerPlacement[];
}

const SELLER_OFFER_TEMPLATES: readonly OfferTemplate[] = [
  {
    id: 'weekend_pct',
    label: '% Off Weekend Special',
    tagline: 'Boost Fri–Sun footfall',
    title: 'Weekend Special — 15% OFF',
    badgeText: '15% OFF',
    offerCopy: 'Save 15% on everyday essentials this weekend from our store.',
    promoCode: 'WEEKEND15',
    destKind: 'store',
    placements: ['store_hero', 'homepage_highlight'],
  },
  {
    id: 'flat_off',
    label: 'Flat ₹ Off',
    tagline: 'Drive bigger baskets',
    title: 'Flat ₹50 OFF Today',
    badgeText: 'FLAT ₹50',
    offerCopy: 'Enjoy flat ₹50 off on orders above ₹299. Limited redemptions.',
    promoCode: 'SAVE50',
    destKind: 'store',
    placements: ['store_hero', 'store_card_badge'],
  },
  {
    id: 'free_delivery',
    label: 'Free Delivery Promo',
    tagline: 'Zero delivery charge',
    title: 'Free Home Delivery',
    badgeText: 'FREE DELIVERY',
    offerCopy: 'Order fresh items from our store with free doorstep delivery.',
    promoCode: 'FREEDEL',
    destKind: 'store',
    placements: ['store_hero', 'store_card_badge'],
  },
  {
    id: 'combo_deal',
    label: 'Store Combo Deal',
    tagline: 'Promote value bundles',
    title: 'Family Value Combo Pack',
    badgeText: 'COMBO DEAL',
    offerCopy: 'Bundle daily groceries together and save more on every pack.',
    promoCode: '',
    destKind: 'bundle',
    placements: ['store_hero'],
  },
];

function toIstLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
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

function deriveBannerState(banner: SellerOfferBanner): {
  bucket: Exclude<FilterKey, 'all'> | 'expired' | 'archived';
  label: string;
  cls: string;
} {
  const now = Date.now();
  if (banner.status === 'ARCHIVED') {
    return { bucket: 'archived', label: 'Archived', cls: 'bg-surface-subtle text-muted' };
  }
  if (banner.status === 'REJECTED') {
    return { bucket: 'paused_draft', label: 'Rejected', cls: 'bg-danger-surface text-danger' };
  }
  if (banner.status === 'CHANGES_REQUESTED') {
    return { bucket: 'paused_draft', label: 'Needs Edits', cls: 'bg-accent-surface text-accent-ink' };
  }
  if (banner.status === 'PENDING_REVIEW') {
    return { bucket: 'paused_draft', label: 'In Review', cls: 'bg-info-surface text-brand dark:text-info' };
  }
  if (banner.status === 'DRAFT') {
    return { bucket: 'paused_draft', label: 'Draft', cls: 'bg-surface-subtle text-ink-secondary' };
  }
  if (banner.isPaused) {
    return { bucket: 'paused_draft', label: 'Paused', cls: 'bg-accent-surface text-accent-ink' };
  }
  if (banner.endAt && Date.parse(banner.endAt) < now) {
    return { bucket: 'expired', label: 'Expired', cls: 'bg-surface-subtle text-muted' };
  }
  if (banner.startAt && Date.parse(banner.startAt) > now) {
    return { bucket: 'scheduled', label: 'Scheduled', cls: 'bg-info-surface text-info' };
  }
  return { bucket: 'active', label: 'Active', cls: 'bg-success-surface text-success' };
}

export function SellerBannersManager({ storeId, requireBannerApproval = true }: Props) {
  const [banners, setBanners] = useState<SellerOfferBanner[]>([]);
  const [loading, setLoading] = useState(true);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [previewLocale, setPreviewLocale] = useState<'en' | 'kn'>('en');
  const [previewBanner, setPreviewBanner] = useState<SellerOfferBanner | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SellerOfferBanner | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [title, setTitle] = useState('');
  const [titleKnPreview, setTitleKnPreview] = useState('');
  const [offerCopy, setOfferCopy] = useState('');
  const [offerCopyKnPreview, setOfferCopyKnPreview] = useState('');
  const [badgeText, setBadgeText] = useState('');
  const [badgeTextKnPreview, setBadgeTextKnPreview] = useState('');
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
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'Failed to load offers.' });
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

  const counts = useMemo(() => {
    let active = 0;
    let scheduled = 0;
    let pausedDraft = 0;
    for (const b of banners) {
      const st = deriveBannerState(b).bucket;
      if (st === 'active') active++;
      else if (st === 'scheduled') scheduled++;
      else if (st === 'paused_draft') pausedDraft++;
    }
    return { active, scheduled, pausedDraft };
  }, [banners]);

  const visibleBanners = useMemo(() => {
    if (filter === 'all') return banners;
    return banners.filter((b) => deriveBannerState(b).bucket === filter);
  }, [banners, filter]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setTitleKnPreview('');
    setOfferCopy('');
    setOfferCopyKnPreview('');
    setBadgeText('');
    setBadgeTextKnPreview('');
    setPromoCode('');
    setImages([]);
    setPlacements(['store_hero']);
    setDestKind('store');
    setDestTargetId('');
    setStartIst('');
    setEndIst('');
  };

  const applyTemplate = (tpl: OfferTemplate) => {
    setTitle(tpl.title);
    setTitleKnPreview('');
    setBadgeText(tpl.badgeText);
    setBadgeTextKnPreview('');
    setOfferCopy(tpl.offerCopy);
    setOfferCopyKnPreview('');
    setPromoCode(tpl.promoCode);
    setDestKind(tpl.destKind);
    setPlacements([...tpl.placements]);
    setShowEditor(true);
    setFeedback(null);
  };

  const openEdit = (banner: SellerOfferBanner) => {
    setEditingId(banner.id);
    setTitle(banner.title);
    setTitleKnPreview(banner.titleKn || '');
    setOfferCopy(banner.offerCopy);
    setOfferCopyKnPreview(banner.offerCopyKn || '');
    setBadgeText(banner.badgeText || '');
    setBadgeTextKnPreview(banner.badgeTextKn || '');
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
    setPlacements((prev) =>
      prev.includes(p)
        ? prev.length > 1
          ? prev.filter((item) => item !== p)
          : prev
        : [...prev, p]
    );
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSave = async (intent: 'draft' | 'submit') => {
    setFeedback(null);
    if (title.trim().length < 3) {
      setFeedback({ kind: 'err', text: 'Headline must be at least 3 characters.' });
      return;
    }
    if (offerCopy.trim().length < 5) {
      setFeedback({ kind: 'err', text: 'Offer copy must be at least 5 characters.' });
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
      if (!res.ok) throw new Error(data.error || 'Could not save offer.');
      setFeedback({
        kind: 'ok',
        text: data.message || 'Offer saved (Kannada auto-translated).',
      });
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
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'Could not update offer.' });
    }
  };

  const handleBulkPauseResume = async (action: 'PAUSE' | 'RESUME') => {
    if (selectedIds.length === 0) return;
    for (const id of selectedIds) {
      await runAction(id, action);
    }
    setSelectedIds([]);
  };

  const confirmDeleteSingle = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/v1/vendor/banners?id=${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not delete offer.');
      setFeedback({ kind: 'ok', text: `Deleted "${deleteTarget.title}".` });
      setDeleteTarget(null);
      setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget.id));
      await loadBanners();
    } catch (e) {
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'Delete failed.' });
    } finally {
      setDeleting(false);
    }
  };

  const confirmDeleteBulk = async () => {
    if (selectedIds.length === 0) return;
    setDeleting(true);
    setFeedback(null);
    try {
      for (const id of selectedIds) {
        const res = await apiFetch(`/api/v1/vendor/banners?id=${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || 'Could not delete selected offers.');
        }
      }
      const n = selectedIds.length;
      setFeedback({ kind: 'ok', text: `Deleted ${n} offer${n === 1 ? '' : 's'}.` });
      setSelectedIds([]);
      setBulkDeleteOpen(false);
      await loadBanners();
    } catch (e) {
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'Bulk delete failed.' });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header + Create Button */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 shrink-0 text-brand dark:text-info" strokeWidth={1.75} aria-hidden="true" />
            <h3 className="text-base font-bold leading-[1.45] text-ink">Offers &amp; Promos</h3>
          </div>
          <p className="mt-0.5 text-xs leading-[1.5] text-muted">
            English inputs auto-translate to Kannada on save.{' '}
            {requireBannerApproval
              ? 'Submitted promos go through Admin review.'
              : 'Submitted promos go live automatically.'}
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
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white hover:bg-brand-hover"
        >
          <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          <span>{showEditor ? 'Close Editor' : 'New Offer'}</span>
        </button>
      </div>

      {/* KPI Strip (Active | Scheduled | Paused / Draft) */}
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            { id: 'active', label: 'Active', value: counts.active, tone: 'text-success' },
            { id: 'scheduled', label: 'Scheduled', value: counts.scheduled, tone: 'text-brand dark:text-info' },
            { id: 'paused_draft', label: 'Paused / Draft', value: counts.pausedDraft, tone: 'text-accent-ink dark:text-accent' },
          ] as const
        ).map((kpi) => {
          const active = filter === kpi.id;
          return (
            <button
              key={kpi.id}
              type="button"
              onClick={() => setFilter((prev) => (prev === kpi.id ? 'all' : kpi.id))}
              className={`rounded-2xl border p-3 text-left transition active:scale-[0.98] ${
                active
                  ? 'border-brand bg-info-surface dark:border-accent'
                  : 'border-line bg-surface hover:border-line-strong'
              }`}
            >
              <span className="block truncate text-xs font-semibold text-muted">{kpi.label}</span>
              <span className={`mt-0.5 block text-lg font-bold tabular-nums ${kpi.tone}`}>
                {kpi.value}
              </span>
            </button>
          );
        })}
      </div>

      {/* 1-Tap Offer Templates */}
      <div className="space-y-2 rounded-2xl bg-surface-subtle p-3">
        <p className="text-xs font-bold text-brand dark:text-info">1-Tap Offer Templates</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {SELLER_OFFER_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => applyTemplate(tpl)}
              className="flex min-h-[56px] min-w-0 flex-col items-start justify-center rounded-xl bg-surface px-3 py-2 text-left shadow-2xs transition hover:bg-info-surface/60 active:scale-[0.97]"
            >
              <span className="w-full truncate text-xs font-bold leading-[1.35] text-ink">
                {tpl.label}
              </span>
              <span className="w-full truncate text-xs leading-[1.35] text-muted">
                {tpl.tagline}
              </span>
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.kind === 'err' ? 'alert' : 'status'}
          className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold ${
            feedback.kind === 'ok'
              ? 'bg-success-surface text-success'
              : 'bg-danger-surface text-danger'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {showEditor && (
        <div className="space-y-4 rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-ink">
              {editingId ? 'Edit Offer' : 'Create Store Offer'}
            </h4>
            <span className="rounded-full bg-info-surface px-2.5 py-0.5 text-xs font-semibold text-brand dark:text-info">
              Auto-translates to ಕನ್ನಡ on save
            </span>
          </div>

          <ProductImageUploader
            images={images}
            onChange={setImages}
            maxImages={1}
            compactSingle
            uploadPreset="banner"
            aspectClassName="aspect-[5/2]"
            label="Offer Banner Image"
            helperText="Wide 5:2 image recommended. Auto-compressed to WebP."
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                Headline (English) *
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={70}
                placeholder="e.g., Weekend Fresh Special"
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none dark:focus:border-accent"
              />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-ink-secondary">
                <span>Highlight Badge</span>
                <FieldInfoTooltip
                  ariaLabel="About Highlight Badge"
                  text="Short pill shown over the top corner of your promo card (e.g., 15% OFF)."
                />
              </label>
              <input
                value={badgeText}
                onChange={(e) => setBadgeText(e.target.value)}
                maxLength={24}
                placeholder="e.g., 15% OFF"
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none dark:focus:border-accent"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                Offer Copy (English) *
              </label>
              <input
                value={offerCopy}
                onChange={(e) => setOfferCopy(e.target.value)}
                maxLength={140}
                placeholder="Short line explaining what shoppers save"
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none dark:focus:border-accent"
              />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-ink-secondary">
                <span>Promo Code (Optional)</span>
                <FieldInfoTooltip
                  ariaLabel="About Promo Code"
                  text="Optional code customers can copy or enter at checkout."
                />
              </label>
              <input
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                maxLength={24}
                placeholder="SAVE50"
                className="font-code-id min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm uppercase text-ink focus:border-brand focus:outline-none dark:focus:border-accent"
              />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-ink-secondary">
                <span>Click Destination</span>
                <FieldInfoTooltip
                  ariaLabel="About Click Destination"
                  text="Page shoppers land on when tapping this promo banner."
                />
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <BrandedSelectField
                  value={destKind}
                  onChange={(kind) =>
                    setDestKind(kind as 'store' | 'category' | 'product' | 'bundle')
                  }
                  title="Click destination"
                  options={[
                    { value: 'store', label: 'Store Home' },
                    { value: 'category', label: 'Category' },
                    { value: 'bundle', label: 'Combo Deal' },
                    { value: 'product', label: 'Product' },
                  ]}
                  className="min-h-[44px] rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-ink"
                />
                {destKind !== 'store' && (
                  <input
                    value={destTargetId}
                    onChange={(e) => setDestTargetId(e.target.value)}
                    placeholder="Target ID / slug"
                    className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-line bg-surface px-2.5 text-xs text-ink"
                  />
                )}
              </div>
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-ink-secondary">
                <CalendarClock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                <span>Start (IST)</span>
                <FieldInfoTooltip
                  ariaLabel="About Schedule"
                  text="Optional schedule window in India Standard Time. Leave blank to start immediately."
                />
              </label>
              <input
                type="datetime-local"
                value={startIst}
                onChange={(e) => setStartIst(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink"
              />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-ink-secondary">
                <CalendarClock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                <span>End (IST)</span>
              </label>
              <input
                type="datetime-local"
                value={endIst}
                onChange={(e) => setEndIst(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink"
              />
            </div>
          </div>

          <div>
            <p className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-ink-secondary">
              <span>Placement</span>
              <FieldInfoTooltip
                ariaLabel="About Placement"
                text="Select where shoppers see this promo across your storefront and local discovery."
              />
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'store_hero', label: 'Store Hero' },
                  { id: 'store_card_badge', label: 'Store Card Pill' },
                  { id: 'homepage_highlight', label: 'Home Highlight' },
                ] as const
              ).map((p) => {
                const active = placements.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => togglePlacement(p.id)}
                    className={`min-h-[36px] rounded-full px-3 text-xs font-semibold transition ${
                      active
                        ? 'bg-brand text-white dark:bg-indigo-600'
                        : 'bg-surface-subtle text-ink-secondary'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Mobile Card Preview with EN | ಕನ್ನಡ Toggle */}
          <div className="space-y-2 rounded-2xl bg-surface-subtle p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-ink">Live Mobile Preview</span>
              <div className="inline-flex rounded-lg bg-surface p-0.5">
                {(['en', 'kn'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setPreviewLocale(lang)}
                    className={`min-h-[30px] rounded-md px-2.5 text-xs font-semibold transition ${
                      previewLocale === lang
                        ? 'bg-brand text-white dark:bg-indigo-600'
                        : 'text-ink-secondary'
                    }`}
                  >
                    {lang === 'en' ? 'EN' : 'ಕನ್ನಡ'}
                  </button>
                ))}
              </div>
            </div>
            <div className="mx-auto max-w-xs overflow-hidden rounded-2xl bg-brand p-3 text-white shadow-xs">
              {images[0] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={images[0]}
                  alt="Preview"
                  className="mb-2 aspect-[5/2] w-full rounded-xl object-cover"
                />
              )}
              <div className="flex flex-wrap items-center gap-1.5">
                {(badgeText || badgeTextKnPreview) && (
                  <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-brand dark:text-canvas">
                    {previewLocale === 'kn' && badgeTextKnPreview
                      ? badgeTextKnPreview
                      : badgeText || 'OFFER'}
                  </span>
                )}
                {promoCode && (
                  <span className="font-code-id rounded-md bg-white/15 px-1.5 py-0.5 text-xs font-semibold text-white">
                    {promoCode}
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-sm font-bold leading-[1.4]">
                {previewLocale === 'kn' && titleKnPreview
                  ? titleKnPreview
                  : title || 'Your offer headline'}
              </p>
              <p className="mt-0.5 line-clamp-2 text-xs leading-[1.45] text-white/85">
                {previewLocale === 'kn' && offerCopyKnPreview
                  ? offerCopyKnPreview
                  : offerCopy || 'Short offer description appears here.'}
              </p>
            </div>
            {previewLocale === 'kn' && !titleKnPreview && (
              <p className="text-center text-xs text-muted">
                Kannada copy populates automatically after saving.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('draft')}
              className="min-h-[44px] rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-ink-secondary hover:bg-surface-subtle disabled:opacity-50"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('submit')}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white hover:bg-brand-hover disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{saving ? 'Saving...' : requireBannerApproval ? 'Submit for Review' : 'Publish Live'}</span>
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div key={n} className="h-28 animate-pulse rounded-2xl bg-surface-subtle" />
          ))}
        </div>
      ) : visibleBanners.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-8 text-center">
          <Sparkles className="mx-auto h-7 w-7 text-muted" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-ink">No offers in this view</p>
          <p className="mt-1 text-xs text-muted">
            Pick a 1-tap template above to launch your next store promo.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleBanners.map((banner) => {
            const st = deriveBannerState(banner);
            const checked = selectedIds.includes(banner.id);
            return (
              <div
                key={banner.id}
                className={`rounded-2xl border bg-surface p-3.5 transition ${
                  checked ? 'border-brand dark:border-accent' : 'border-line'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={checked}
                    aria-label={`Select ${banner.title}`}
                    onChange={() => toggleSelect(banner.id)}
                    className="mt-1 h-4 w-4 shrink-0 accent-brand"
                  />
                  <div className="w-20 shrink-0 sm:w-32">
                    <HyloShimmerImage
                      src={banner.imageUrl}
                      alt={banner.title}
                      className="aspect-[5/2] w-full rounded-xl bg-surface-subtle"
                      imgClassName="object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${st.cls}`}>
                        {st.label}
                      </span>
                      {banner.promoCode && (
                        <span className="font-code-id rounded-md bg-accent-surface px-1.5 py-0.5 text-xs font-semibold text-accent-ink">
                          {banner.promoCode}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-sm font-bold text-ink">{banner.title}</p>
                    <p className="line-clamp-2 text-xs text-ink-secondary">{banner.offerCopy}</p>
                    <p className="text-xs text-muted tabular-nums">
                      {banner.impressions || 0} views · {banner.clicks || 0} clicks
                    </p>
                    {banner.moderationNote && (
                      <p className="rounded-lg bg-accent-surface px-2 py-1 text-xs font-medium text-accent-ink">
                        Note: {banner.moderationNote}
                      </p>
                    )}
                  </div>
                </div>

                {/* Single-row card actions (360px safe) */}
                <div className="mt-2.5 flex flex-nowrap items-center justify-end gap-1.5 overflow-x-auto border-t border-line pt-2.5">
                  <button
                    type="button"
                    onClick={() => openEdit(banner)}
                    className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-ink-secondary hover:bg-surface-subtle"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewBanner(banner)}
                    className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-brand hover:bg-surface-subtle dark:text-info"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Preview</span>
                  </button>
                  {(banner.status === 'DRAFT' || banner.status === 'CHANGES_REQUESTED') && (
                    <button
                      type="button"
                      onClick={() => void runAction(banner.id, 'SUBMIT')}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl bg-brand px-2.5 text-xs font-semibold text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Submit</span>
                    </button>
                  )}
                  {banner.status === 'APPROVED' && (
                    <button
                      type="button"
                      onClick={() => void runAction(banner.id, banner.isPaused ? 'RESUME' : 'PAUSE')}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-ink-secondary"
                    >
                      {banner.isPaused ? (
                        <>
                          <PlayCircle className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                          <span>Resume</span>
                        </>
                      ) : (
                        <>
                          <PauseCircle className="h-3.5 w-3.5 text-accent-ink" aria-hidden="true" />
                          <span>Pause</span>
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Delete ${banner.title}`}
                    onClick={() => setDeleteTarget(banner)}
                    className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border border-danger/30 bg-surface text-danger hover:bg-danger-surface"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}

          {hasMore && nextCursor && (
            <button
              type="button"
              onClick={() => void loadBanners(nextCursor)}
              className="min-h-[44px] w-full rounded-xl bg-surface-subtle text-xs font-semibold text-brand hover:bg-info-surface dark:text-info"
            >
              Load More Offers
            </button>
          )}
        </div>
      )}

      {/* Bulk Action Bar (360px safe) */}
      <StickyBulkActionBar
        selectedCount={selectedIds.length}
        itemLabel="selected"
        aboveDock
        onClear={() => setSelectedIds([])}
      >
        <StickyButton
          variant="accent"
          onClick={() => void handleBulkPauseResume('PAUSE')}
          className="min-h-9 px-2.5 py-1.5 text-xs"
        >
          Pause
        </StickyButton>
        <StickyButton
          variant="success"
          onClick={() => void handleBulkPauseResume('RESUME')}
          className="min-h-9 px-2.5 py-1.5 text-xs"
        >
          Resume
        </StickyButton>
        <StickyButton
          variant="danger"
          onClick={() => setBulkDeleteOpen(true)}
          className="min-h-9 px-2.5 py-1.5 text-xs"
        >
          Delete
        </StickyButton>
      </StickyBulkActionBar>

      {/* Preview Sheet */}
      <ActionBottomSheet
        open={Boolean(previewBanner)}
        onClose={() => setPreviewBanner(null)}
        title="Offer Preview"
        subtitle={previewBanner?.title}
      >
        {previewBanner && (
          <div className="space-y-3">
            <div className="inline-flex rounded-lg bg-surface-subtle p-0.5">
              {(['en', 'kn'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setPreviewLocale(lang)}
                  className={`min-h-[32px] rounded-md px-3 text-xs font-semibold ${
                    previewLocale === lang
                      ? 'bg-brand text-white dark:bg-indigo-600'
                      : 'text-ink-secondary'
                  }`}
                >
                  {lang === 'en' ? 'EN' : 'ಕನ್ನಡ'}
                </button>
              ))}
            </div>
            <div className="overflow-hidden rounded-2xl bg-brand p-3.5 text-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewBanner.imageUrl}
                alt={previewBanner.title}
                className="mb-2.5 aspect-[5/2] w-full rounded-xl object-cover"
              />
              {(previewBanner.badgeText || previewBanner.badgeTextKn) && (
                <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-brand dark:text-canvas">
                  {previewLocale === 'kn' && previewBanner.badgeTextKn
                    ? previewBanner.badgeTextKn
                    : previewBanner.badgeText}
                </span>
              )}
              <p className="mt-1.5 text-sm font-bold leading-[1.4]">
                {previewLocale === 'kn' && previewBanner.titleKn
                  ? previewBanner.titleKn
                  : previewBanner.title}
              </p>
              <p className="mt-0.5 text-xs leading-[1.45] text-white/85">
                {previewLocale === 'kn' && previewBanner.offerCopyKn
                  ? previewBanner.offerCopyKn
                  : previewBanner.offerCopy}
              </p>
            </div>
          </div>
        )}
      </ActionBottomSheet>

      {/* Single Delete Confirm Sheet */}
      <ActionBottomSheet
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        busy={deleting}
        title="Delete offer?"
        subtitle={deleteTarget?.title}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-ink-secondary disabled:opacity-50 sm:w-auto"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void confirmDeleteSingle()}
              className="min-h-[44px] w-full rounded-xl bg-danger px-4 text-xs font-bold text-white disabled:opacity-50 sm:w-auto"
            >
              {deleting ? 'Deleting...' : 'Delete Offer'}
            </button>
          </div>
        }
      >
        <p className="text-xs leading-[1.6] text-ink-secondary">
          Permanently removes <strong className="text-ink">{deleteTarget?.title}</strong> from your store and customer storefront.
        </p>
      </ActionBottomSheet>

      {/* Bulk Delete Confirm Sheet */}
      <ActionBottomSheet
        open={bulkDeleteOpen}
        onClose={() => {
          if (!deleting) setBulkDeleteOpen(false);
        }}
        busy={deleting}
        title={`Delete ${selectedIds.length} offer${selectedIds.length === 1 ? '' : 's'}?`}
        subtitle="Selected offers will be permanently removed."
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setBulkDeleteOpen(false)}
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-ink-secondary disabled:opacity-50 sm:w-auto"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void confirmDeleteBulk()}
              className="min-h-[44px] w-full rounded-xl bg-danger px-4 text-xs font-bold text-white disabled:opacity-50 sm:w-auto"
            >
              {deleting ? 'Deleting...' : `Delete (${selectedIds.length})`}
            </button>
          </div>
        }
      >
        <ul className="space-y-1 text-xs text-ink-secondary">
          {banners
            .filter((b) => selectedIds.includes(b.id))
            .map((b) => (
              <li key={b.id} className="truncate rounded-lg bg-surface-subtle px-2.5 py-1.5 font-semibold text-ink">
                {b.title}
              </li>
            ))}
        </ul>
      </ActionBottomSheet>
    </div>
  );
}
