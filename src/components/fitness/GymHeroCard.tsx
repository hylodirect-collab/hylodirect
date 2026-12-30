'use client';

import { useTranslations } from 'next-intl';
import {
  BadgeCheck,
  Clock,
  Dumbbell,
  MapPin,
  MessageCircle,
  Phone,
  Ticket,
} from 'lucide-react';
import { InstagramMark } from '@/components/common/InstagramMark';
import type { PublicServiceBusiness } from '@/lib/fitness/types';
import { computeGymOpenStatus, formatTime12h } from '@/lib/fitness/validation';
import { getStaggerClass } from '@/lib/design-config';
import { formatInrAmount } from '@/lib/town-hub/validation';

export interface GymHeroCardProps {
  gym: PublicServiceBusiness;
  locale: 'en' | 'kn';
  index?: number;
  nowMs?: number;
  onOpenDetail: (gym: PublicServiceBusiness) => void;
  onBookTrial: (gym: PublicServiceBusiness) => void;
}

export function GymHeroCard({
  gym,
  locale,
  index = 0,
  nowMs,
  onOpenDetail,
  onBookTrial,
}: GymHeroCardProps) {
  const isKn = locale === 'kn';
  const t = useTranslations('fitness');
  const tMaps = useTranslations('maps');
  const displayName = (isKn && gym.nameKn ? gym.nameKn : gym.name) || gym.name;
  const live = computeGymOpenStatus(gym.batches || [], nowMs);
  const stagger = getStaggerClass(index);
  const topFacilities = (gym.facilities || []).slice(0, 3);

  return (
    <article
      data-surface="fitness"
      data-module="gyms"
      className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-xs transition-colors duration-150 hover:border-sf-accent-border ${stagger}`}
    >
      {/* Tappable Two-Layer Card: Crisp Fitness Gradient Strip + Pure White/Dark Body (CR-63) */}
      <button
        type="button"
        onClick={() => onOpenDetail(gym)}
        className="hd-press-surface block w-full text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sf-accent"
      >
        {/* Crisp ~36px Fitness Gradient Header Band */}
        <div className="hd-hero-fitness flex h-9 items-center justify-between gap-2 px-3.5 text-white">
          <div className="flex min-w-0 items-center gap-1.5">
            {live.isOpen ? (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-950/60 px-2 py-0.5 text-xs font-semibold leading-none text-white">
                <span aria-hidden="true" className="hd-live-dot h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span>{t('openNowLabel')}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-950/55 px-2 py-0.5 text-xs font-semibold leading-none text-white/90">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-slate-300" />
                <span>{t('closedNowLabel')}</span>
              </span>
            )}
          </div>

          {typeof gym.lowestMonthlyInr === 'number' && gym.lowestMonthlyInr > 0 && (
            <span className="shrink-0 whitespace-nowrap rounded-full bg-white/95 px-2.5 py-0.5 text-xs font-bold leading-none text-emerald-900 tabular-nums">
              {t('fromPerMonth', { amount: formatInrAmount(gym.lowestMonthlyInr).replace('₹', '') })}
            </span>
          )}
        </div>

        {/* Optional Cover Photo (clean, zero cramped overlay text) */}
        {gym.coverImage && (
          <div className="aspect-[16/9] w-full overflow-hidden border-b border-line bg-surface-subtle">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={gym.coverImage}
              alt={displayName}
              loading={index < 2 ? 'eager' : 'lazy'}
              className="h-full w-full object-cover"
            />
          </div>
        )}

        {/* 100% Pure Crisp White/Dark Body */}
        <div className="space-y-3 bg-surface p-3.5">
          {/* Gym Identity Row */}
          <div className="flex items-start gap-2.5">
            {!gym.coverImage && (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-sf-accent-border bg-sf-accent-soft text-sf-accent-ink">
                <Dumbbell className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <h3
                  className={`font-store-display truncate text-[15px] font-bold tracking-[-0.005em] text-ink ${
                    isKn ? 'leading-[1.4]' : 'leading-[1.32]'
                  }`}
                >
                  {displayName}
                </h3>
                {gym.isVerified && (
                  <BadgeCheck
                    aria-label={t('verifiedBadge')}
                    className="h-4 w-4 shrink-0 text-success"
                    strokeWidth={2.2}
                  />
                )}
              </div>
              <p className="mt-0.5 flex items-center gap-1 truncate text-xs font-medium leading-[1.45] text-ink-secondary">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{gym.landmark || gym.address}</span>
              </p>
            </div>
          </div>

          {/* 2–3 facility chips */}
          {topFacilities.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {topFacilities.map((fac) => (
                <span
                  key={fac}
                  className="rounded-full border border-sf-accent-border bg-sf-accent-soft px-2.5 py-0.5 text-xs font-medium leading-[1.45] text-sf-accent-ink"
                >
                  {fac}
                </span>
              ))}
            </div>
          )}

          {/* Live Batch Timeline */}
          {live.batchStates.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold leading-[1.4] text-ink-secondary">
                <Clock className="h-3.5 w-3.5 shrink-0 text-sf-accent-ink" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('liveTimelineTitle')}</span>
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {live.batchStates.map(({ batch, isActive }, idx) => {
                  const batchLabel = (isKn && batch.labelKn ? batch.labelKn : batch.label) || batch.label;
                  return (
                    <div
                      key={`${batch.label}-${idx}`}
                      className={`shrink-0 rounded-xl border px-2.5 py-1.5 text-xs leading-[1.4] ${
                        isActive
                          ? 'border-sf-accent bg-sf-accent-soft font-semibold text-sf-accent-ink'
                          : 'border-line bg-surface-subtle text-ink-secondary'
                      }`}
                    >
                      <span className="flex items-center gap-1 whitespace-nowrap">
                        {isActive && (
                          <span aria-hidden="true" className="hd-live-dot h-1.5 w-1.5 rounded-full bg-sf-accent" />
                        )}
                        <span>{batchLabel}</span>
                      </span>
                      <span className="block whitespace-nowrap text-xs font-normal tabular-nums opacity-90">
                        {formatTime12h(batch.startTime)} – {formatTime12h(batch.endTime)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Compact fee summary strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-subtle px-3 py-2 text-xs leading-[1.45]">
            <span className="font-semibold text-ink tabular-nums">
              {gym.plans[0]
                ? `${gym.plans[0].durationLabel}: ${formatInrAmount(gym.plans[0].priceInr)}`
                : ''}
              {gym.plans[1]
                ? ` · ${gym.plans[1].durationLabel}: ${formatInrAmount(gym.plans[1].priceInr)}`
                : ''}
            </span>
            <span className="font-medium text-muted tabular-nums">
              {gym.admissionFeeInr && gym.admissionFeeInr > 0
                ? t('admissionFeeLine', { amount: formatInrAmount(gym.admissionFeeInr).replace('₹', '') })
                : t('noAdmissionFee')}
            </span>
          </div>
        </div>
      </button>

      {/* Single-row action bar: Primary Book Free Trial + Call / WhatsApp / Instagram / Maps */}
      <div className="flex items-center gap-1.5 border-t border-line bg-surface px-3 py-2.5 sm:gap-2 sm:px-3.5">
        <button
          type="button"
          onClick={() => onBookTrial(gym)}
          className="hd-press-surface inline-flex min-h-[42px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl bg-sf-cta px-2.5 text-xs font-semibold leading-[1.4] text-white hover:bg-sf-cta-hover"
        >
          <Ticket className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span className="truncate">{t('bookTrialBtn')}</span>
        </button>

        {gym.phoneHref && (
          <a
            href={gym.phoneHref}
            aria-label={`${t('callBtn')} ${displayName}`}
            title={t('callBtn')}
            className="hd-press-surface inline-flex h-[42px] w-10 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-surface text-ink hover:bg-surface-subtle sm:w-11"
          >
            <Phone className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </a>
        )}

        {gym.whatsappHref && (
          <a
            href={gym.whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${t('whatsappBtn')} ${displayName}`}
            title={t('whatsappBtn')}
            className="hd-press-surface inline-flex h-[42px] w-10 shrink-0 items-center justify-center rounded-xl border border-success/30 bg-success-surface text-success hover:opacity-90 sm:w-11"
          >
            <MessageCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </a>
        )}

        {gym.instagramHref && (
          <a
            href={gym.instagramHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${t('instagramBtn')} ${displayName}`}
            title={t('instagramBtn')}
            className="hd-btn-instagram hd-press-surface inline-flex h-[42px] w-10 shrink-0 items-center justify-center rounded-xl border hover:opacity-90 sm:w-11"
          >
            <InstagramMark className="h-4 w-4" strokeWidth={1.75} />
          </a>
        )}

        {gym.mapsHref && (
          <a
            href={gym.mapsHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${tMaps('openInGoogleMaps')} — ${displayName}`}
            title={tMaps('directions')}
            className="hd-press-surface inline-flex h-[42px] w-10 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-surface text-sf-accent-ink hover:bg-sf-accent-soft sm:w-11"
          >
            <MapPin className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </a>
        )}
      </div>
    </article>
  );
}
