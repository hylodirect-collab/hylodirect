'use client';

import { useTranslations } from 'next-intl';
import {
  BadgeCheck,
  CheckCircle2,
  Clock,
  Dumbbell,
  MapPin,
  Megaphone,
  MessageCircle,
  Phone,
  Tag,
  Ticket,
  UserCheck,
} from 'lucide-react';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { InstagramMark } from '@/components/common/InstagramMark';
import type { PublicServiceBusiness } from '@/lib/fitness/types';
import { computeGymOpenStatus, formatTime12h } from '@/lib/fitness/validation';
import { formatInrAmount } from '@/lib/town-hub/validation';

export interface GymDetailSheetProps {
  open: boolean;
  gym: PublicServiceBusiness | null;
  locale: 'en' | 'kn';
  nowMs?: number;
  onClose: () => void;
  onBookTrial: (gym: PublicServiceBusiness) => void;
}

export function GymDetailSheet({
  open,
  gym,
  locale,
  nowMs,
  onClose,
  onBookTrial,
}: GymDetailSheetProps) {
  const isKn = locale === 'kn';
  const t = useTranslations('fitness');
  const tMaps = useTranslations('maps');

  if (!gym) return null;

  const displayName = (isKn && gym.nameKn ? gym.nameKn : gym.name) || gym.name;
  const displayAbout = (isKn && gym.aboutKn ? gym.aboutKn : gym.about) || gym.about;
  const live = computeGymOpenStatus(gym.batches || [], nowMs);

  return (
    <ActionBottomSheet
      open={open}
      onClose={onClose}
      title={displayName}
      subtitle={gym.landmark || gym.address}
      contentClassName="p-0"
      footer={
        <button
          type="button"
          data-surface="fitness"
          onClick={() => onBookTrial(gym)}
          className="hd-press-surface flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-sf-cta px-4 text-sm font-semibold leading-[1.45] text-white hover:bg-sf-cta-hover"
        >
          <Ticket className="h-4.5 w-4.5 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>{t('bookTrialBtn')}</span>
        </button>
      }
    >
      <div data-surface="fitness" data-module="gyms" className="space-y-4 pb-5">
        {/* Hero Header */}
        <div className="relative aspect-[16/9] w-full overflow-hidden hd-hero-fitness">
          {gym.coverImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={gym.coverImage}
              alt={displayName}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <Dumbbell className="h-10 w-10 text-white/85" strokeWidth={1.75} aria-hidden="true" />
            </div>
          )}
          <div aria-hidden="true" className="hd-scrim-bottom pointer-events-none absolute inset-0" />
          <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
            {live.isOpen ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/75 px-2.5 py-1 text-xs font-semibold leading-[1.35] text-white backdrop-blur-xs">
                <span aria-hidden="true" className="hd-live-dot h-2 w-2 rounded-full bg-emerald-400" />
                <span>{t('openNowLabel')}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/70 px-2.5 py-1 text-xs font-semibold leading-[1.35] text-white/90 backdrop-blur-xs">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-slate-400" />
                <span>{t('closedNowLabel')}</span>
              </span>
            )}
            {gym.isVerified && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold leading-[1.35] text-emerald-800">
                <BadgeCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} aria-hidden="true" />
                <span>{t('verifiedBadge')}</span>
              </span>
            )}
          </div>
          <div className="absolute right-3 bottom-3 left-3 text-white">
            {gym.mapsHref ? (
              <a
                href={gym.mapsHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={tMaps('openInGoogleMaps')}
                className="inline-flex max-w-full items-start gap-1.5 text-xs font-medium leading-[1.45] text-white/95 underline decoration-white/50 underline-offset-2 hover:text-white"
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{gym.address || gym.landmark}</span>
              </a>
            ) : (
              <p className="flex items-start gap-1.5 text-xs font-medium leading-[1.45] text-white/90">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{gym.address || gym.landmark}</span>
              </p>
            )}
          </div>
        </div>

        <div className="space-y-4 px-4">
          <div className="flex items-center gap-1.5">
            <h2
              className={`font-store-display truncate text-lg font-bold tracking-[-0.006em] text-ink ${
                isKn ? 'leading-[1.4]' : 'leading-[1.3]'
              }`}
            >
              {displayName}
            </h2>
            {gym.isVerified && (
              <BadgeCheck
                aria-label={t('verifiedBadge')}
                className="h-4.5 w-4.5 shrink-0 text-success"
                strokeWidth={2.2}
              />
            )}
          </div>

          {/* Contact Action Row (2x2 clean grid on 360px, single row on larger screens) */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {gym.phoneHref && (
              <a
                href={gym.phoneHref}
                className="hd-press-surface inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface px-3 text-xs font-semibold leading-[1.4] text-ink hover:bg-surface-subtle"
              >
                <Phone className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('callBtn')}</span>
              </a>
            )}
            {gym.whatsappHref && (
              <a
                href={gym.whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="hd-press-surface inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-success/30 bg-success-surface px-3 text-xs font-semibold leading-[1.4] text-success hover:opacity-90"
              >
                <MessageCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('whatsappBtn')}</span>
              </a>
            )}
            {gym.instagramHref && (
              <a
                href={gym.instagramHref}
                target="_blank"
                rel="noopener noreferrer"
                className="hd-btn-instagram hd-press-surface inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold leading-[1.4] hover:opacity-90"
              >
                <InstagramMark className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>{t('instagramBtn')}</span>
              </a>
            )}
            {gym.mapsHref && (
              <a
                href={gym.mapsHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={tMaps('openInGoogleMaps')}
                className="hd-press-surface inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-sf-accent-border bg-sf-accent-soft px-3 text-xs font-semibold leading-[1.4] text-sf-accent-ink hover:opacity-90"
              >
                <MapPin className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{tMaps('directions')}</span>
              </a>
            )}
          </div>

          {/* Optional Owner-published Batch Offer / Holiday Notice */}
          {gym.announcement && (
            <div className="rounded-xl border border-sf-accent-border bg-sf-accent-soft p-3">
              <div className="flex items-start gap-2">
                {gym.announcement.kind === 'offer' ? (
                  <Tag className="mt-0.5 h-4 w-4 shrink-0 text-sf-accent-ink" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-sf-accent-ink" strokeWidth={2} aria-hidden="true" />
                )}
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-bold leading-[1.4] text-sf-accent-ink">
                    {gym.announcement.kind === 'offer'
                      ? t('announcementOfferBadge')
                      : t('announcementNoticeBadge')}
                    {' · '}
                    {isKn && gym.announcement.titleKn
                      ? gym.announcement.titleKn
                      : gym.announcement.title}
                  </p>
                  {(gym.announcement.body || gym.announcement.bodyKn) && (
                    <p className="text-xs leading-[1.5] text-ink-secondary">
                      {isKn && gym.announcement.bodyKn
                        ? gym.announcement.bodyKn
                        : gym.announcement.body}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* About */}
          {displayAbout && (
            <section className="space-y-1.5">
              <h3 className="text-xs font-bold leading-[1.45] text-ink">
                {t('aboutTitle')}
              </h3>
              <p className="text-sm font-normal leading-[1.6] text-ink-secondary">
                {displayAbout}
              </p>
            </section>
          )}

          {/* Live Batch Timeline */}
          {live.batchStates.length > 0 && (
            <section className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-bold leading-[1.45] text-ink">
                <Clock className="h-4 w-4 shrink-0 text-sf-accent-ink" strokeWidth={2} aria-hidden="true" />
                <span>{t('liveTimelineTitle')}</span>
              </h3>
              <div className="space-y-1.5">
                {live.batchStates.map(({ batch, isActive }, idx) => {
                  const label = (isKn && batch.labelKn ? batch.labelKn : batch.label) || batch.label;
                  const genderLabel =
                    batch.gender === 'ladies'
                      ? t('genderLadies')
                      : batch.gender === 'men'
                        ? t('genderMen')
                        : t('genderUnisex');
                  return (
                    <div
                      key={`${batch.label}-${idx}`}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                        isActive
                          ? 'border-sf-accent bg-sf-accent-soft text-sf-accent-ink'
                          : 'border-line bg-surface-subtle text-ink-secondary'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 font-semibold leading-[1.4]">
                          {isActive && (
                            <span aria-hidden="true" className="hd-live-dot h-2 w-2 rounded-full bg-sf-accent" />
                          )}
                          <span>{label}</span>
                          <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-medium text-muted">
                            {genderLabel}
                          </span>
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold tabular-nums">
                        {formatTime12h(batch.startTime)} – {formatTime12h(batch.endTime)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Transparent Membership Fee Cards */}
          {gym.plans.length > 0 && (
            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold leading-[1.45] text-ink">
                  {t('plansTitle')}
                </h3>
                <span className="text-xs font-medium text-muted tabular-nums">
                  {gym.admissionFeeInr && gym.admissionFeeInr > 0
                    ? t('admissionFeeLine', { amount: formatInrAmount(gym.admissionFeeInr).replace('₹', '') })
                    : t('noAdmissionFee')}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {gym.plans.map((plan, idx) => (
                  <div
                    key={`${plan.durationLabel}-${idx}`}
                    className={`rounded-xl border p-3 text-center ${
                      idx === 1
                        ? 'border-sf-accent bg-sf-accent-soft'
                        : 'border-line bg-surface'
                    }`}
                  >
                    <p className="text-xs font-semibold leading-[1.4] text-ink-secondary">
                      {plan.durationLabel}
                    </p>
                    <p className="mt-1 text-base font-bold leading-[1.3] text-ink tabular-nums">
                      {formatInrAmount(plan.priceInr)}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Highlights */}
          {gym.highlights && gym.highlights.length > 0 && (
            <section className="space-y-1.5">
              <h3 className="text-xs font-bold leading-[1.45] text-ink">
                {t('highlightsTitle')}
              </h3>
              <ul className="space-y-1">
                {gym.highlights.map((h) => (
                  <li key={h} className="flex items-center gap-2 text-xs leading-[1.5] text-ink-secondary">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-sf-accent-ink" strokeWidth={2} aria-hidden="true" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Facilities */}
          {gym.facilities && gym.facilities.length > 0 && (
            <section className="space-y-1.5">
              <h3 className="text-xs font-bold leading-[1.45] text-ink">
                {t('facilitiesTitle')}
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {gym.facilities.map((fac) => (
                  <span
                    key={fac}
                    className="rounded-full border border-sf-accent-border bg-sf-accent-soft px-2.5 py-1 text-xs font-medium leading-[1.4] text-sf-accent-ink"
                  >
                    {fac}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Trainers */}
          {gym.coaches && gym.coaches.length > 0 && (
            <section className="space-y-1.5">
              <h3 className="text-xs font-bold leading-[1.45] text-ink">
                {t('coachesTitle')}
              </h3>
              <div className="space-y-1.5">
                {gym.coaches.map((coach, idx) => (
                  <div
                    key={`${coach.name}-${idx}`}
                    className="flex items-center gap-2.5 rounded-xl border border-line bg-surface-subtle px-3 py-2"
                  >
                    <UserCheck className="h-4 w-4 shrink-0 text-sf-accent-ink" strokeWidth={1.75} aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold leading-[1.4] text-ink">
                        {coach.name}
                      </p>
                      <p className="truncate text-xs leading-[1.4] text-muted">
                        {coach.specialty}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Non-medical fitness disclaimer */}
          <p className="rounded-xl border border-line bg-surface-subtle p-3 text-xs font-normal leading-[1.55] text-muted">
            {t('disclaimerText')}
          </p>
        </div>
      </div>
    </ActionBottomSheet>
  );
}
