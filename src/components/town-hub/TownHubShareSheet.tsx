'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Download, Loader2, MessageCircle, Share2 } from 'lucide-react';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import {
  buildCanonicalListingUrl,
  buildShareTextSummary,
  renderTownHubSharePoster,
  type ShareCardLabels,
} from '@/lib/town-hub/shareCardCanvas';
import type { PublicTownListing } from '@/lib/town-hub/types';

export interface TownHubShareSheetProps {
  open: boolean;
  locale: 'en' | 'kn';
  listing: PublicTownListing | null;
  onClose: () => void;
  onFeedback?: (msg: string) => void;
}

export function TownHubShareSheet({
  open,
  locale,
  listing,
  onClose,
  onFeedback,
}: TownHubShareSheetProps) {
  const t = useTranslations('townHub');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const buildLabels = (item: PublicTownListing): ShareCardLabels => ({
    verifiedStamp: t('verifiedBadge'),
    sourcePrefix: t('sourcePrefix'),
    partnerPrefix: t('partnerCreditLabel'),
    perMonth: t('salaryPerMonth'),
    perDay: t('salaryPerDay'),
    negotiable: t('salaryNegotiable'),
    depositPrefix: t('depositWord'),
    offSuffix: t('offWord'),
    urgentHiring: t('urgentHiringBadge'),
    categoryLabel:
      item.type === 'update'
        ? t(`categories.${item.category}`)
        : item.type === 'rent'
          ? t(`categories.${item.category}`)
          : item.type === 'flash_deal'
            ? t('tabDeals')
            : item.type === 'buy_sell'
              ? t(`buySellCategories.${item.itemCategory}`)
              : item.type === 'event'
                ? t('tabEvents')
                : item.type === 'alert'
                  ? t(`alertTags.${item.alertTag}`)
                  : t('tabJobs'),
  });

  useEffect(() => {
    if (!open || !listing) return;
    let active = true;
    let createdUrl: string | null = null;
    queueMicrotask(() => {
      if (active) {
        setGenerating(true);
        setErrorMsg(null);
        setBlob(null);
      }
    });

    const canonicalUrl = buildCanonicalListingUrl(listing, locale);
    const labels: ShareCardLabels = {
      verifiedStamp: t('verifiedBadge'),
      sourcePrefix: t('sourcePrefix'),
      partnerPrefix: t('partnerCreditLabel'),
      perMonth: t('salaryPerMonth'),
      perDay: t('salaryPerDay'),
      negotiable: t('salaryNegotiable'),
      depositPrefix: t('depositWord'),
      offSuffix: t('offWord'),
      urgentHiring: t('urgentHiringBadge'),
      categoryLabel:
        listing.type === 'update'
          ? t(`categories.${listing.category}`)
          : listing.type === 'rent'
            ? t(`categories.${listing.category}`)
            : listing.type === 'flash_deal'
              ? t('tabDeals')
              : listing.type === 'buy_sell'
                ? t(`buySellCategories.${listing.itemCategory}`)
                : listing.type === 'event'
                  ? t('tabEvents')
                  : listing.type === 'alert'
                    ? t(`alertTags.${listing.alertTag}`)
                    : t('tabJobs'),
    };

    void renderTownHubSharePoster(listing, canonicalUrl, labels)
      .then((rendered) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(rendered);
        setBlob(rendered);
        setPreviewUrl(createdUrl);
        setGenerating(false);
      })
      .catch(() => {
        if (!active) return;
        setErrorMsg(t('sharePosterError'));
        setGenerating(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [open, listing, locale, t]);

  if (!listing) return null;

  const canonicalUrl = buildCanonicalListingUrl(listing, locale);
  const shareText = buildShareTextSummary(listing, canonicalUrl, buildLabels(listing));
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  const handleNativeShare = async () => {
    try {
      if (blob && typeof File !== 'undefined') {
        const file = new File([blob], `hylodirect-${listing.type}-${listing.id}.png`, {
          type: 'image/png',
        });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            files: [file],
            text: shareText,
            url: canonicalUrl,
          });
          return;
        }
      }
      if (navigator.share) {
        await navigator.share({
          title: listing.title,
          text: shareText,
          url: canonicalUrl,
        });
        return;
      }
      await navigator.clipboard.writeText(shareText);
      onFeedback?.(t('shareCopied'));
    } catch {
      // user dismissed native share dialog
    }
  };

  const handleDownload = () => {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = `hylodirect-${listing.type}-${listing.id}.png`;
    link.click();
    onFeedback?.(t('shareDownloaded'));
  };

  return (
    <ActionBottomSheet
      open={open}
      onClose={onClose}
      title={t('shareSheetTitle')}
      subtitle={listing.townName}
      footer={
        <div className="space-y-2">
          <button
            type="button"
            disabled={generating}
            onClick={() => void handleNativeShare()}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold leading-[1.5] text-white transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98] disabled:opacity-50"
          >
            <Share2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('shareImageAndLink')}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!previewUrl || generating}
              onClick={handleDownload}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface px-3 text-xs font-semibold leading-[1.5] text-ink transition duration-150 ease-out hover:bg-surface-subtle active:scale-[0.98] disabled:opacity-50"
            >
              <Download className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('downloadPoster')}</span>
            </button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold leading-[1.5] text-white transition duration-150 ease-out hover:bg-emerald-700 active:scale-[0.98]"
            >
              <MessageCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('whatsappLabel')}</span>
            </a>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl border border-line bg-surface-subtle">
          {generating ? (
            <div className="flex flex-col items-center gap-2 text-muted">
              <Loader2 className="h-6 w-6 animate-spin" strokeWidth={1.75} aria-hidden="true" />
              <span className="text-xs font-medium leading-[1.5]">{t('shareGenerating')}</span>
            </div>
          ) : errorMsg ? (
            <p className="p-4 text-center text-xs font-medium leading-[1.5] text-danger">
              {errorMsg}
            </p>
          ) : previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt={listing.title}
              className="h-full w-full object-contain"
            />
          ) : null}
        </div>
      </div>
    </ActionBottomSheet>
  );
}
