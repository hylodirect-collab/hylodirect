'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Image as ImageIcon,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  buildOfferPosterStoreUrl,
  getOfferPosterCapabilities,
  renderOfferPosterBlob,
  type PosterFormat,
} from '@/lib/vendor/offerPosterCanvas';
import type { StoreProfile } from '@/types/catalog';
import type { StoreItem } from '@/types/inventory';

interface OfferPosterModalProps {
  open: boolean;
  onClose: () => void;
  store: StoreProfile;
  items: StoreItem[];
}

export function OfferPosterModal({
  open,
  onClose,
  store,
  items,
}: OfferPosterModalProps) {
  const defaultLocale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const t = useTranslations('offerPoster');
  const capabilities = useMemo(() => getOfferPosterCapabilities(store), [store]);

  const liveItems = useMemo(
    () => items.filter((item) => item.isAvailable !== false && item.isDeleted !== true),
    [items]
  );

  const [format, setFormat] = useState<PosterFormat>('9:16');
  const [posterLang, setPosterLang] = useState<'en' | 'kn'>(defaultLocale);
  const [headline, setHeadline] = useState('');
  const [timeSlot, setTimeSlot] = useState('');
  const [showStampBadge, setShowStampBadge] = useState(false);
  const storeLoyalty = (store as StoreProfile & { loyaltyConfig?: { enabled?: boolean; stampsRequired?: number; rewardType?: 'flat' | 'percent'; rewardValue?: number } }).loyaltyConfig;
  const canShowStampBadge = capabilities.planId === 'power' && Boolean(storeLoyalty?.enabled);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    liveItems[0] ? [liveItems[0].id] : []
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [posterBlob, setPosterBlob] = useState<Blob | null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [upgradeHint, setUpgradeHint] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const activeUrlRef = useRef<string | null>(null);

  const effectiveSelectedIds = useMemo(() => {
    const liveIdSet = new Set(liveItems.map((item) => item.id));
    const valid = selectedIds.filter((id) => liveIdSet.has(id));
    if (valid.length > 0) return valid.slice(0, capabilities.maxItems);
    return liveItems[0] ? [liveItems[0].id] : [];
  }, [capabilities.maxItems, liveItems, selectedIds]);

  const selectedItems = useMemo(() => {
    const idSet = new Set(effectiveSelectedIds);
    return liveItems.filter((item) => idSet.has(item.id)).slice(0, capabilities.maxItems);
  }, [capabilities.maxItems, effectiveSelectedIds, liveItems]);

  // Render PNG preview whenever inputs change
  useEffect(() => {
    if (!open || selectedItems.length === 0) return;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      setRendering(true);
      setRenderError(null);
      void renderOfferPosterBlob({
        store,
        items: selectedItems,
        format,
        locale: posterLang,
        headline,
        timeSlot,
        ...(canShowStampBadge && showStampBadge && storeLoyalty
          ? {
              stampBadgeText:
                posterLang === 'kn'
                  ? `${storeLoyalty.stampsRequired || 5} ಸ್ಟ್ಯಾಂಪ್ = ${storeLoyalty.rewardType === 'percent' ? `${storeLoyalty.rewardValue || 10}%` : `₹${storeLoyalty.rewardValue || 50}`}`
                  : `${storeLoyalty.stampsRequired || 5} Stamps = ${storeLoyalty.rewardType === 'percent' ? `${storeLoyalty.rewardValue || 10}% off` : `₹${storeLoyalty.rewardValue || 50} off`}`,
            }
          : {}),
        labels: {
          offSuffix: t('canvasOffSuffix'),
          orderNow: t('canvasOrderNow'),
          scanToOrder: t('canvasScanToOrder'),
          madeWithWatermark: t('canvasWatermark'),
        },
      })
        .then((blob) => {
          if (cancelled) return;
          const nextUrl = URL.createObjectURL(blob);
          if (activeUrlRef.current) URL.revokeObjectURL(activeUrlRef.current);
          activeUrlRef.current = nextUrl;
          setPosterBlob(blob);
          setPreviewUrl(nextUrl);
        })
        .catch(() => {
          if (!cancelled) setRenderError(t('renderError'));
        })
        .finally(() => {
          if (!cancelled) setRendering(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [canShowStampBadge, format, headline, open, posterLang, selectedItems, showStampBadge, store, storeLoyalty, t, timeSlot]);

  useEffect(() => {
    return () => {
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
        activeUrlRef.current = null;
      }
    };
  }, []);

  if (!open) return null;

  const toggleItem = (itemId: string) => {
    setUpgradeHint(null);
    setSelectedIds((prev) => {
      const base = prev.length > 0 ? prev : effectiveSelectedIds;
      if (base.includes(itemId)) {
        return base.length > 1 ? base.filter((id) => id !== itemId) : base;
      }
      if (capabilities.maxItems === 1) {
        if (capabilities.planId === 'starter') {
          setUpgradeHint(t('upgradeHintMultiPower'));
        } else if (capabilities.planId === 'growth') {
          setUpgradeHint(t('upgradeHintMultiPowerFromGrowth'));
        }
        return [itemId];
      }
      if (base.length >= capabilities.maxItems) {
        return [...base.slice(1), itemId];
      }
      return [...base, itemId];
    });
  };

  const handleDownload = () => {
    if (!posterBlob) return;
    const url = URL.createObjectURL(posterBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hylodirect-offer-${format.replace(':', 'x')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setShareNote(t('downloadedNote'));
    window.setTimeout(() => setShareNote(null), 2200);
  };

  const handleShare = async () => {
    if (!posterBlob) return;
    const storeUrl = buildOfferPosterStoreUrl(store.id, posterLang);
    const file = new File([posterBlob], `hylodirect-offer-${format.replace(':', 'x')}.png`, {
      type: 'image/png',
    });
    const nav = navigator as Navigator & {
      canShare?: (data?: ShareData) => boolean;
    };
    if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
      try {
        await nav.share({
          files: [file],
          title: store.name?.en || t('title'),
          text: `${headline.trim() ? `${headline.trim()} — ` : ''}${storeUrl}`,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    handleDownload();
  };

  const previewAspectClass =
    format === '9:16'
      ? 'aspect-[9/16] max-h-64'
      : format === '1:1'
        ? 'aspect-square max-h-56'
        : 'aspect-video max-h-48';

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="offer-poster-title"
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-line bg-surface sm:rounded-3xl"
      >
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-brand px-4 py-3 text-white">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="offer-poster-title"
                className="truncate text-sm font-semibold leading-[1.4]"
              >
                {t('title')}
              </h2>
              <p className="truncate text-[11px] leading-[1.3] text-blue-100">
                {capabilities.planId === 'power'
                  ? t('planBadgePower')
                  : capabilities.planId === 'growth'
                    ? t('planBadgeGrowth')
                    : t('planBadgeStarter')}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label={t('closeAria')}
            onClick={onClose}
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-white/90 transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        {/* Scrollable Studio Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {/* Live Poster Preview */}
          <div className="flex flex-col items-center justify-center rounded-2xl border border-line bg-surface-subtle p-3">
            {liveItems.length === 0 ? (
              <div className="py-8 text-center">
                <ImageIcon className="mx-auto h-7 w-7 text-muted" aria-hidden="true" />
                <p className="mt-2 text-xs font-medium leading-[1.4] text-muted">
                  {t('noLiveItems')}
                </p>
              </div>
            ) : previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewUrl}
                alt={t('previewAlt')}
                className={`w-auto rounded-xl border border-line object-contain ${previewAspectClass} ${
                  rendering ? 'opacity-70' : 'opacity-100'
                } transition-opacity`}
              />
            ) : (
              <div
                className={`w-40 animate-pulse rounded-xl bg-slate-200 motion-reduce:animate-none dark:bg-slate-700 ${previewAspectClass}`}
              />
            )}
            {renderError && (
              <p
                role="alert"
                className="mt-2 text-xs font-medium leading-[1.4] text-rose-700 dark:text-rose-300"
              >
                {renderError}
              </p>
            )}
          </div>

          {/* Format Chips */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold leading-[1.4] text-ink">
              {t('formatLabel')}
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                ['9:16', t('fmtStatus')],
                ['1:1', t('fmtGroup')],
                ['16:9', t('fmtBanner')],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={format === key}
                  onClick={() => setFormat(key)}
                  className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-2 text-xs font-semibold tabular-nums leading-[1.4] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    format === key
                      ? 'border-brand bg-brand text-white'
                      : 'border-line bg-surface text-ink-secondary hover:bg-surface-subtle'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Poster Language + Headline + Time Slot */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <span className="block text-xs font-semibold leading-[1.4] text-ink">
                {t('languageLabel')}
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(['en', 'kn'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    aria-pressed={posterLang === lang}
                    onClick={() => setPosterLang(lang)}
                    className={`min-h-[44px] rounded-xl border text-xs font-semibold leading-[1.4] transition ${
                      posterLang === lang
                        ? 'border-brand bg-info-surface text-brand dark:border-accent dark:text-accent'
                        : 'border-line bg-surface text-ink-secondary'
                    }`}
                  >
                    {lang === 'en' ? 'English' : 'ಕನ್ನಡ'}
                  </button>
                ))}
              </div>
            </div>

            <label className="block space-y-1">
              <span className="block text-xs font-semibold leading-[1.4] text-ink">
                {t('timeSlotLabel')}
              </span>
              <input
                type="text"
                maxLength={32}
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                placeholder={t('timeSlotPlaceholder')}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 dark:focus:border-accent"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[t('slotMorning'), t('slotEvening'), t('slotToday')].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setTimeSlot(timeSlot === preset ? '' : preset)}
                className={`inline-flex min-h-[44px] items-center rounded-full border px-3 text-xs font-medium leading-[1.4] transition ${
                  timeSlot === preset
                    ? 'border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-600 dark:bg-amber-950/60 dark:text-amber-100'
                    : 'border-line bg-surface-subtle text-ink-secondary hover:bg-surface'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          <label className="block space-y-1">
            <span className="block text-xs font-semibold leading-[1.4] text-ink">
              {t('headlineLabel')}
            </span>
            <input
              type="text"
              maxLength={48}
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder={t('headlinePlaceholder')}
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 dark:focus:border-accent"
            />
          </label>

          {/* Optional Power-only Stamp Card Badge Toggle (US-47) */}
          {canShowStampBadge && (
            <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-xl border border-line bg-surface-subtle px-3">
              <span className="text-xs font-semibold leading-[1.4] text-ink">
                {posterLang === 'kn'
                  ? 'ಸ್ಟ್ಯಾಂಪ್ ಕಾರ್ಡ್ ಬ್ಯಾಡ್ಜ್ ತೋರಿಸಿ'
                  : 'Include Stamp Card badge'}
              </span>
              <input
                type="checkbox"
                checked={showStampBadge}
                onChange={(e) => setShowStampBadge(e.target.checked)}
                className="h-5 w-5 accent-brand"
              />
            </label>
          )}

          {/* Calm Plan Upgrade Hint (Starter watermark / Multi-item Power) */}
          {(capabilities.showWatermark || upgradeHint) && (
            <div className="rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-2.5 text-xs leading-[1.4] text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-100">
              {upgradeHint || t('starterWatermarkHint')}
            </div>
          )}

          {/* Shelf Item Picker (Zero extra Firestore reads) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold leading-[1.4] text-ink">
                {t('selectItemsLabel')}
              </p>
              <span className="text-[11px] font-semibold tabular-nums text-muted">
                {selectedItems.length} / {capabilities.maxItems}
              </span>
            </div>
            <div className="max-h-52 divide-y divide-line overflow-y-auto rounded-2xl border border-line bg-surface">
              {liveItems.slice(0, 40).map((item) => {
                const checked = effectiveSelectedIds.includes(item.id);
                const title =
                  (posterLang === 'kn' ? item.name?.kn : item.name?.en) ||
                  item.name?.en ||
                  item.name?.kn ||
                  'Item';
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleItem(item.id)}
                    className={`flex min-h-[48px] w-full items-center gap-2.5 px-3 py-2 text-left transition ${
                      checked
                        ? 'bg-info-surface'
                        : 'hover:bg-surface-subtle'
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                        checked
                          ? 'border-brand bg-brand text-white'
                          : 'border-line-strong bg-surface'
                      }`}
                    >
                      {checked && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs font-medium leading-[1.4] text-ink">
                      {title}
                    </span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-brand dark:text-info">
                      ₹{Math.round(Number(item.sellingPrice || 0)).toLocaleString('en-IN')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <footer className="shrink-0 border-t border-line bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {shareNote && (
            <p
              role="status"
              className="mb-2 text-center text-xs font-medium text-emerald-700 dark:text-emerald-300"
            >
              {shareNote}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!posterBlob || rendering}
              onClick={handleDownload}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-subtle px-3 text-xs font-semibold leading-[1.4] text-ink transition hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('downloadBtn')}</span>
            </button>
            <button
              type="button"
              disabled={!posterBlob || rendering}
              onClick={() => void handleShare()}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-semibold leading-[1.4] text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
            >
              <Share2 className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <span>{t('shareBtn')}</span>
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
