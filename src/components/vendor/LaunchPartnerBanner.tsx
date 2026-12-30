'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Sparkles } from 'lucide-react';

interface Props {
  townId: string;
}

interface PromoStatusPayload {
  townName: string;
  promoEnabled: boolean;
  promoPlan: 'growth' | 'power';
  firstNSellers: number;
  remainingSpots: number;
}

export function LaunchPartnerBanner({ townId }: Props) {
  const t = useTranslations('selfActivatingTowns');
  const [status, setStatus] = useState<PromoStatusPayload | null>(null);

  useEffect(() => {
    const clean = townId.trim();
    if (!clean) return;
    let active = true;
    void fetch(`/api/v1/towns/interest?townId=${encodeURIComponent(clean)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PromoStatusPayload | null) => {
        if (active && data && data.promoEnabled && data.remainingSpots > 0) {
          setStatus(data);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [townId]);

  if (!status || !status.promoEnabled || status.remainingSpots <= 0) {
    return null;
  }

  return (
    <div className="flex items-start gap-2.5 rounded-2xl border border-accent/40 bg-accent-surface px-3.5 py-3 text-xs font-bold leading-[1.4] text-accent-ink">
      <Sparkles className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="tabular-nums">
        {t('launchPartnerBanner', {
          remaining: status.remainingSpots,
          total: status.firstNSellers,
          town: status.townName,
          plan: status.promoPlan === 'power' ? t('planPower') : t('planGrowth'),
        })}
      </span>
    </div>
  );
}
