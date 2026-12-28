'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  ArrowRight,
  BadgePercent,
  CheckCircle2,
  Crown,
  HelpCircle,
  MessageCircle,
  Phone,
  Rocket,
  ScanBarcode,
  ShieldCheck,
  Sparkles,
  Store,
  X,
  Zap,
} from 'lucide-react';

export type SellerInfoSheetTab = 'plans' | 'fees' | 'setup' | 'help' | null;

interface SellerAuthInfoSheetProps {
  activeTab: SellerInfoSheetTab;
  locale: 'en' | 'kn';
  onClose: () => void;
  onStartRegister: () => void;
}

function getFocusable(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => el.offsetParent !== null);
}

export function SellerAuthInfoSheet({
  activeTab,
  locale,
  onClose,
  onStartRegister,
}: SellerAuthInfoSheetProps) {
  const t = useTranslations('sellerAuth');
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  const supportWhatsapp = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '').replace(/\D/g, '');
  const supportPhone = (process.env.NEXT_PUBLIC_SUPPORT_PHONE || '').trim();

  useEffect(() => {
    if (!activeTab) return;
    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus({ preventScroll: true });
    }, 15);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const items = getFocusable(panelRef.current);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey) {
        if (document.activeElement === first || !panelRef.current.contains(document.activeElement)) {
          event.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !panelRef.current.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
      const prev = restoreFocusRef.current;
      restoreFocusRef.current = null;
      if (prev && prev.isConnected) {
        window.setTimeout(() => prev.focus({ preventScroll: true }), 0);
      }
    };
  }, [activeTab, onClose]);

  if (!activeTab || typeof document === 'undefined') return null;

  const title =
    activeTab === 'plans'
      ? t('plansSheetTitle')
      : activeTab === 'fees'
        ? t('feesSheetTitle')
        : activeTab === 'setup'
          ? t('setupSheetTitle')
          : t('helpSheetTitle');

  const subtitle =
    activeTab === 'plans'
      ? t('plansSheetSubtitle')
      : activeTab === 'fees'
        ? t('feesSheetSubtitle')
        : activeTab === 'setup'
          ? t('setupSheetSubtitle')
          : t('helpSheetSubtitle');

  const HeaderIcon =
    activeTab === 'plans'
      ? Crown
      : activeTab === 'fees'
        ? BadgePercent
        : activeTab === 'setup'
          ? Rocket
          : HelpCircle;

  const whatsappHref = supportWhatsapp
    ? `https://wa.me/${supportWhatsapp}?text=${encodeURIComponent(
        locale === 'kn'
          ? 'ನಮಸ್ಕಾರ HyloDirect ತಂಡ, ನನ್ನ ಅಂಗಡಿ ನೋಂದಣಿಗೆ ಸಹಾಯ ಬೇಕು.'
          : 'Hi HyloDirect team, I need help registering my shop.'
      )}`
    : null;

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-end justify-center bg-slate-900/60 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="seller-info-sheet-title"
        aria-describedby="seller-info-sheet-desc"
        className="hd-sticky-enter-bottom relative max-h-[88svh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl dark:border-slate-700 dark:bg-slate-800 sm:rounded-3xl sm:p-5"
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden"
        />

        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#1E3A8A]/12 to-[#F59E0B]/20 text-[#1E3A8A] ring-1 ring-[#1E3A8A]/15 dark:from-blue-500/20 dark:to-amber-500/20 dark:text-amber-300 dark:ring-blue-400/30">
              <HeaderIcon className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="seller-info-sheet-title"
                className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-200"
              >
                {title}
              </h2>
              <p
                id="seller-info-sheet-desc"
                className="text-xs font-normal leading-relaxed text-slate-600 dark:text-slate-400"
              >
                {subtitle}
              </p>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={t('sheetCloseAria')}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200 dark:focus-visible:ring-[#F59E0B]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4">
          {activeTab === 'plans' && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {[
                {
                  name: t('planFreeName'),
                  price: t('planFreePrice'),
                  tag: t('planFreeTag'),
                  highlight: false,
                  perks: [t('planFreePerk1'), t('planFreePerk2'), t('planFreePerk3')],
                },
                {
                  name: t('planProName'),
                  price: t('planProPrice'),
                  tag: t('planProTag'),
                  highlight: true,
                  perks: [t('planProPerk1'), t('planProPerk2'), t('planProPerk3')],
                },
                {
                  name: t('planUltraName'),
                  price: t('planUltraPrice'),
                  tag: t('planUltraTag'),
                  highlight: false,
                  perks: [t('planUltraPerk1'), t('planUltraPerk2'), t('planUltraPerk3')],
                },
              ].map((plan) => (
                <div
                  key={plan.name}
                  className={`rounded-2xl border p-3.5 ${
                    plan.highlight
                      ? 'border-amber-400 bg-gradient-to-b from-amber-50/90 to-white ring-1 ring-amber-300/70 dark:border-amber-500/70 dark:from-amber-950/35 dark:to-slate-900'
                      : 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold tracking-wide text-[#1E3A8A] dark:text-blue-300">
                      {plan.name}
                    </span>
                    <span
                      className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        plan.highlight
                          ? 'bg-amber-400 text-slate-900'
                          : 'bg-slate-200/80 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {plan.tag}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-200">
                    {plan.price}
                  </p>
                  <ul className="mt-2.5 space-y-1.5">
                    {plan.perks.map((perk) => (
                      <li
                        key={perk}
                        className="flex items-start gap-1.5 text-[11px] font-normal leading-snug text-slate-600 dark:text-slate-300"
                      >
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10B981]"
                          aria-hidden="true"
                        />
                        <span>{perk}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'fees' && (
            <div className="space-y-2.5">
              {[
                {
                  icon: BadgePercent,
                  title: t('feesRow1Title'),
                  desc: t('feesRow1Desc'),
                  tone: 'from-amber-100 to-amber-50 text-amber-700 dark:from-amber-900/50 dark:to-amber-950/30 dark:text-amber-300',
                },
                {
                  icon: Zap,
                  title: t('feesRow2Title'),
                  desc: t('feesRow2Desc'),
                  tone: 'from-emerald-100 to-emerald-50 text-emerald-700 dark:from-emerald-900/50 dark:to-emerald-950/30 dark:text-emerald-300',
                },
                {
                  icon: ShieldCheck,
                  title: t('feesRow3Title'),
                  desc: t('feesRow3Desc'),
                  tone: 'from-blue-100 to-indigo-50 text-[#1E3A8A] dark:from-blue-900/50 dark:to-indigo-950/30 dark:text-blue-300',
                },
              ].map(({ icon: Icon, title: rowTitle, desc, tone }) => (
                <div
                  key={rowTitle}
                  className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/60"
                >
                  <span
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${tone}`}
                  >
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-200">
                      {rowTitle}
                    </p>
                    <p className="mt-0.5 text-xs font-normal leading-relaxed text-slate-600 dark:text-slate-400">
                      {desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'setup' && (
            <ol className="space-y-2.5">
              {[
                {
                  icon: Store,
                  title: t('setupStep1Title'),
                  desc: t('setupStep1Desc'),
                  tone: 'from-blue-100 to-sky-50 text-[#1E3A8A] dark:from-blue-900/50 dark:to-sky-950/30 dark:text-blue-300',
                },
                {
                  icon: ScanBarcode,
                  title: t('setupStep2Title'),
                  desc: t('setupStep2Desc'),
                  tone: 'from-amber-100 to-yellow-50 text-amber-700 dark:from-amber-900/50 dark:to-yellow-950/30 dark:text-amber-300',
                },
                {
                  icon: Sparkles,
                  title: t('setupStep3Title'),
                  desc: t('setupStep3Desc'),
                  tone: 'from-emerald-100 to-teal-50 text-emerald-700 dark:from-emerald-900/50 dark:to-teal-950/30 dark:text-emerald-300',
                },
              ].map(({ icon: Icon, title: stepTitle, desc, tone }) => (
                <li
                  key={stepTitle}
                  className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/60"
                >
                  <span
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${tone}`}
                  >
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-200">
                      {stepTitle}
                    </p>
                    <p className="mt-0.5 text-xs font-normal leading-relaxed text-slate-600 dark:text-slate-400">
                      {desc}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}

          {activeTab === 'help' && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-900/60">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-200">
                  {t('helpCheckTitle')}
                </p>
                <ul className="mt-2 space-y-1.5">
                  {[t('helpCheck1'), t('helpCheck2'), t('helpCheck3'), t('helpCheck4')].map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-xs font-normal text-slate-600 dark:text-slate-300"
                    >
                      <CheckCircle2
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {whatsappHref && (
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#047857] px-3 text-xs font-medium text-white transition hover:bg-[#065F46] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
                  >
                    <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t('helpWhatsappCta')}</span>
                  </a>
                )}
                {supportPhone && (
                  <a
                    href={`tel:${supportPhone}`}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t('helpCallCta')}</span>
                  </a>
                )}
                <Link
                  href={`/${locale}/account/contact`}
                  onClick={onClose}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-[#1E3A8A] transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300 dark:hover:bg-slate-700"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t('helpContactCta')}</span>
                </Link>
                <Link
                  href={`/${locale}/help`}
                  onClick={onClose}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t('helpFaqCta')}</span>
                </Link>
                <Link
                  href={`/${locale}/partner-terms`}
                  onClick={onClose}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-[#1E3A8A] transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300 dark:hover:bg-slate-700"
                >
                  <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{locale === 'kn' ? 'ಪಾಲುದಾರ ಅಂಗಡಿ ನಿಯಮಗಳು' : 'Read Partner Store Terms'}</span>
                </Link>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            onStartRegister();
          }}
          className="mt-4 inline-flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-4 text-sm font-medium text-white shadow-xs transition hover:bg-[#14295F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] dark:bg-[#F59E0B] dark:text-slate-900 dark:hover:bg-amber-400"
        >
          <span>{t('helpSheetCtaPrimary')}</span>
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </button>
      </div>
    </div>,
    document.body
  );
}
