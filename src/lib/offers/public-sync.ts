import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { clientDb } from '@/lib/firebase/client';
import type { PromotionalOffer } from '@/types/promotional-offers';

/**
 * Syncs only safe, guest-readable fields to `public_promotional_offers/{offerId}`.
 * Draft, Pending, Paused, Expired, and Archived offers are removed from the public projection.
 */
export async function syncPublicOfferProjection(offer: PromotionalOffer): Promise<void> {
  const publicRef = doc(clientDb, 'public_promotional_offers', offer.id);

  if (offer.status !== 'live' && offer.status !== 'scheduled') {
    await deleteDoc(publicRef).catch(() => undefined);
    return;
  }

  await setDoc(
    publicRef,
    {
      campaignId: offer.id,
      audience: offer.audience,
      placements: offer.placements,
      status: offer.status,
      priority: offer.priority,
      displayOrder: offer.displayOrder,
      isFallback: Boolean(offer.isFallback),
      themeColor: offer.themeColor,
      copy: {
        title: offer.copy.title,
        subtitle: offer.copy.subtitle,
        badge: offer.copy.badge,
        ctaLabel: offer.copy.ctaLabel,
      },
      cta: offer.cta,
      media: offer.media,
      couponCode: offer.coupon?.code || null,
      pincodes: offer.targeting?.pincodes || [],
      storeOwnerStatuses: offer.targeting?.storeOwnerStatuses || [],
      dailyImpressionCap: offer.targeting?.dailyImpressionCap || null,
      startAt: offer.schedule.startAt,
      endAt: offer.schedule.endAt,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}
