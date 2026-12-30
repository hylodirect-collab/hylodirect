'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Award, ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import type { LoyaltyCardRecord } from '@/lib/loyalty/stamp-cards';

export function MyStampCardsStrip({ authenticated }: { authenticated: boolean }) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const isKn = locale === 'kn';
  const t = useTranslations('stampCards');
  const [cards, setCards] = useState<LoyaltyCardRecord[]>([]);

  useEffect(() => {
    if (!authenticated) return;
    let active = true;
    void apiFetch('/api/v1/loyalty/my-cards')
      .then(async (res) => {
        if (!res.ok || !active) return;
        const json = (await res.json()) as { cards?: LoyaltyCardRecord[] };
        if (active && Array.isArray(json.cards)) setCards(json.cards);
      })
      .catch(() => {
        // fail soft
      });
    return () => {
      active = false;
    };
  }, [authenticated]);

  if (!authenticated || cards.length === 0) return null;

  return (
    <section className="space-y-2">
      <h2 className="px-1 text-[11px] font-bold uppercase tracking-wider text-muted">
        {t('accountHeading')}
      </h2>
      <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {cards.map((card) => (
          <Link
            key={card.id}
            href={`/${locale}/store/${encodeURIComponent(card.storeId)}`}
            className="flex min-h-[56px] items-center justify-between gap-3 px-3.5 py-2.5 transition hover:bg-surface-subtle"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-amber-700 dark:text-accent">
              <Award className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-ink [&:lang(kn)]:leading-[1.4]">
                {(isKn ? card.storeName?.kn : card.storeName?.en) || card.storeName?.en || t('storeFallback')}
              </p>
              <p className="text-xs text-muted tabular-nums [&:lang(kn)]:leading-[1.4]">
                {card.rewardReady
                  ? t('rewardUnlockedShort')
                  : t('stampsProgressShort', {
                      stamps: card.stamps,
                      required: card.stampsRequired,
                    })}
              </p>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          </Link>
        ))}
      </div>
    </section>
  );
}
