'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Plus, ShoppingBasket, Trash2, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  buildShareableBasketUrl,
  deleteSellerBasketTemplate,
  getSellerBasketLimits,
  readSellerBasketTemplates,
  saveSellerBasketTemplate,
  type SellerBasketTemplate,
} from '@/lib/cart/usual-baskets';
import { formatInr } from '@/lib/format/currency';
import type { StoreProfile } from '@/types/catalog';
import type { StoreItem } from '@/types/inventory';

interface SellerBasketTemplatesModalProps {
  open: boolean;
  onClose: () => void;
  store: StoreProfile;
  items: StoreItem[];
}

export function SellerBasketTemplatesModal({
  open,
  onClose,
  store,
  items,
}: SellerBasketTemplatesModalProps) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const t = useTranslations('usualBaskets');
  const limits = useMemo(() => getSellerBasketLimits(store), [store]);

  const liveItems = useMemo(
    () => items.filter((item) => item.isAvailable !== false && item.isDeleted !== true),
    [items]
  );

  const [templates, setTemplates] = useState<SellerBasketTemplate[]>([]);
  const [creating, setCreating] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [selectedQtys, setSelectedQtys] = useState<Record<string, number>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      setTemplates(readSellerBasketTemplates(store.id));
    });
  }, [open, store.id]);

  if (!open) return null;

  const limitReached =
    limits.maxTemplates !== null && templates.length >= limits.maxTemplates;

  const selectedEntries = Object.entries(selectedQtys).filter(([, qty]) => qty > 0);

  const handleToggleItem = (itemId: string) => {
    setSelectedQtys((prev) => {
      const next = { ...prev };
      if (next[itemId]) delete next[itemId];
      else next[itemId] = 1;
      return next;
    });
  };

  const handleSaveTemplate = () => {
    const cleanName = templateName.trim();
    if (!cleanName || selectedEntries.length === 0) return;

    const chosenItems = selectedEntries
      .map(([id, qty]) => {
        const found = liveItems.find((item) => item.id === id);
        if (!found) return null;
        return {
          storeItemId: found.id,
          name: found.name,
          unit: found.unit,
          sellingPrice: found.sellingPrice,
          qty,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const result = saveSellerBasketTemplate(
      store.id,
      { name: cleanName, storeId: store.id, items: chosenItems },
      limits.maxTemplates
    );

    if (!result.ok) {
      setHint(t('sellerLimitHint'));
      return;
    }

    setTemplates(result.templates);
    setTemplateName('');
    setSelectedQtys({});
    setCreating(false);
    setHint(null);
  };

  const handleCopyLink = async (tpl: SellerBasketTemplate) => {
    const url = buildShareableBasketUrl({
      storeId: store.id,
      locale,
      basketName: tpl.name,
      items: tpl.items.map((i) => ({ storeItemId: i.storeItemId, qty: i.qty })),
    });
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(tpl.id);
      window.setTimeout(() => setCopiedId(null), 2200);
    } catch {
      setHint(t('copyFailed'));
    }
  };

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
        aria-labelledby="seller-basket-modal-title"
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-line bg-surface sm:rounded-3xl"
      >
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-brand px-4 py-3 text-white">
          <div className="flex min-w-0 items-center gap-2">
            <ShoppingBasket className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="seller-basket-modal-title"
                className="truncate text-sm font-semibold leading-[1.4]"
              >
                {t('sellerModalTitle')}
              </h2>
              <p className="truncate text-[11px] tabular-nums leading-[1.3] text-blue-100">
                {limits.maxTemplates === null
                  ? t('sellerUnlimitedBadge')
                  : t('sellerLimitBadge', { count: templates.length, max: limits.maxTemplates })}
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

        <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-4">
          {(hint || limitReached) && (
            <div className="rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-2.5 text-xs leading-[1.4] text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-100">
              {hint || t('sellerLimitHint')}
            </div>
          )}

          {/* Create New Template Toggle / Form */}
          {!creating ? (
            <button
              type="button"
              onClick={() => {
                if (limitReached) {
                  setHint(t('sellerLimitHint'));
                  return;
                }
                setHint(null);
                setCreating(true);
              }}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold leading-[1.4] text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Plus className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>{t('newTemplateBtn')}</span>
            </button>
          ) : (
            <div className="space-y-2.5 rounded-2xl border border-line bg-surface-subtle p-3">
              <input
                type="text"
                maxLength={50}
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder={t('namePlaceholder')}
                aria-label={t('nameAriaLabel')}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 dark:focus:border-accent"
              />
              <div className="max-h-48 divide-y divide-line overflow-y-auto rounded-xl border border-line bg-surface">
                {liveItems.slice(0, 40).map((item) => {
                  const qty = selectedQtys[item.id] || 0;
                  const title =
                    (locale === 'kn' ? item.name?.kn : item.name?.en) ||
                    item.name?.en ||
                    item.name?.kn ||
                    'Item';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={qty > 0}
                      onClick={() => handleToggleItem(item.id)}
                      className={`flex min-h-[44px] w-full items-center gap-2.5 px-3 py-2 text-left transition ${
                        qty > 0 ? 'bg-info-surface' : 'hover:bg-surface-subtle'
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                          qty > 0
                            ? 'border-brand bg-brand text-white'
                            : 'border-line-strong bg-surface'
                        }`}
                      >
                        {qty > 0 && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-xs font-medium leading-[1.4] text-ink">
                        {title}
                      </span>
                      <span className="shrink-0 text-xs font-semibold tabular-nums text-brand dark:text-info">
                        {formatInr(item.sellingPrice)}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCreating(false);
                    setTemplateName('');
                    setSelectedQtys({});
                  }}
                  className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-xs font-semibold leading-[1.4] text-ink-secondary"
                >
                  {t('cancelBtn')}
                </button>
                <button
                  type="button"
                  disabled={!templateName.trim() || selectedEntries.length === 0}
                  onClick={handleSaveTemplate}
                  className="min-h-[44px] rounded-xl bg-brand px-3 text-xs font-semibold leading-[1.4] text-white hover:bg-brand-hover disabled:opacity-45"
                >
                  {t('saveTemplateBtn')}
                </button>
              </div>
            </div>
          )}

          {/* Saved Templates List */}
          {templates.length === 0 ? (
            <p className="py-4 text-center text-xs leading-[1.4] text-muted">
              {t('sellerEmptyHint')}
            </p>
          ) : (
            <div className="space-y-2">
              {templates.map((tpl) => {
                const count = tpl.items.reduce((sum, i) => sum + Math.max(1, i.qty), 0);
                const estTotal = tpl.items.reduce(
                  (sum, i) => sum + Number(i.sellingPrice || 0) * Math.max(1, i.qty),
                  0
                );
                const isCopied = copiedId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-subtle p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold leading-[1.4] text-ink">
                        {tpl.name}
                      </p>
                      <p className="mt-0.5 text-[11px] tabular-nums leading-[1.4] text-muted">
                        {t('itemCount', { count })} · {formatInr(estTotal)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyLink(tpl)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-semibold leading-[1.4] text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        {isCopied ? (
                          <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                        )}
                        <span>{isCopied ? t('copiedLinkBtn') : t('copyLinkBtn')}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={t('deleteAria')}
                        onClick={() => {
                          setHint(null);
                          setTemplates(deleteSellerBasketTemplate(store.id, tpl.id));
                        }}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-surface text-muted hover:border-rose-300 hover:text-rose-700 dark:hover:text-rose-300"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
