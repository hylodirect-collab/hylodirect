import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, getOptionalApiIdentity, SESSION_COOKIE_NAME } from '@/lib/api/auth';
import { getCachedCityCatalog } from '@/lib/cache/city-catalog.server';
import { getCachedGuestRecommendations } from '@/lib/cache/firestore-cache.server';
import { withMemoryTtlCache } from '@/lib/cache/ttl-memory-cache.server';
import {
  getBuyAgainShelf,
  getFastAcceptanceShelf,
  getNewInTownShelf,
  getPopularInTownShelf,
  getRankingConfig,
  getRecommendedForYouFeed,
  getStoreRelatedShelf,
  MAX_CANDIDATE_POOL_LIMIT,
  MAX_PAST_ORDERED_PRODUCT_IDS,
  normalizeUserRankingSignals,
  type RankedListingItem,
  type UserRankingSignals,
} from '@/lib/ranking';
import type { CatalogSearchItem } from '@/types/inventory';

export interface RecommendationItemDto {
  id: string;
  storeId: string;
  masterItemId?: string;
  categoryId: string;
  categoryNameEn: string;
  categoryNameKn: string;
  nameEn: string;
  nameKn: string;
  unit: string;
  imageUrl: string;
  sellingPrice: number;
  mrp: number;
  discountPercent: number;
  savingsInr: number;
  stockQty?: number;
  inStock: boolean;
  storeNameEn: string;
  storeNameKn: string;
  storeIsOpen: boolean;
  hasOwnDelivery: boolean;
  deliveryFee: number;
  freeDeliveryMinCart: number;
  pickupPrepMinutes?: number;
  storeAcceptanceRate: number;
  score: number;
  createdAt?: string;
  updatedAt?: string;
  isExplorationInjection?: boolean;
  badges?: CatalogSearchItem['badges'];
}

function toRecommendationItemDto(item: RankedListingItem): RecommendationItemDto {
  const mrp = Math.max(item.sellingPrice, item.mrp || item.sellingPrice);
  const savingsInr = Math.max(0, item.sourceItem.savingsInr ?? mrp - item.sellingPrice);
  return {
    id: item.id,
    storeId: item.storeId,
    ...(item.masterItemId ? { masterItemId: item.masterItemId } : {}),
    categoryId: item.categoryId,
    categoryNameEn: item.sourceItem.categoryNameEn || 'General',
    categoryNameKn: item.sourceItem.categoryNameKn || 'ಸಾಮಾನ್ಯ',
    nameEn: item.nameEn,
    nameKn: item.nameKn,
    unit: item.unit,
    imageUrl: item.imageUrl,
    sellingPrice: item.sellingPrice,
    mrp,
    discountPercent: item.discountPercent,
    savingsInr,
    ...(item.stockQty !== undefined ? { stockQty: item.stockQty } : {}),
    inStock: item.inStock,
    storeNameEn: item.sourceStore.name?.en || item.sourceItem.storeNameEn || '',
    storeNameKn: item.sourceStore.name?.kn || item.sourceItem.storeNameKn || '',
    storeIsOpen: item.storeIsOpen,
    hasOwnDelivery: Boolean(item.sourceStore.hasOwnDelivery),
    deliveryFee: Number(item.sourceStore.deliveryFee ?? 0),
    freeDeliveryMinCart: Number(item.sourceStore.freeDeliveryMinCart ?? 0),
    pickupPrepMinutes: item.sourceStore.pickupPrepMinutes,
    storeAcceptanceRate: item.storeAcceptanceRate,
    score: item.score,
    ...(item.createdAt ? { createdAt: item.createdAt } : {}),
    ...(item.updatedAt ? { updatedAt: item.updatedAt } : {}),
    ...(item.isExplorationInjection ? { isExplorationInjection: true } : {}),
    ...(item.sourceItem.badges?.length ? { badges: item.sourceItem.badges } : {}),
  };
}

function parseOptionalLimit(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
  return Math.min(MAX_CANDIDATE_POOL_LIMIT, Math.floor(parsed));
}

async function buildGuestRecommendationsResponse(params: {
  cityId: string;
  pincode?: string;
  storeId?: string;
  categoryId?: string;
  activeCartStoreId?: string;
  currentItemId?: string;
  searchQuery?: string;
  limit?: number;
}) {
  const [{ categoryIds: guestPopularCategoryIds, frequentlyBoughtMap }, catalogBundle] =
    await Promise.all([
      getCachedGuestRecommendations(params.cityId),
      getCachedCityCatalog(params.cityId).catch(() => null),
    ]);

  const rankingConfig = await getRankingConfig(params.cityId, {
    configVersion: catalogBundle?.configVersion,
  });

  const [popularInTown, fastAcceptance, newInTown, recommendedForYou, storeRelated] = catalogBundle
    ? await Promise.all([
        getPopularInTownShelf({
          cityId: params.cityId,
          pincode: params.pincode,
          storeId: params.storeId,
          activeCartStoreId: params.activeCartStoreId,
          limit: params.limit,
          catalogBundle,
          rankingConfig,
        }),
        getFastAcceptanceShelf({
          cityId: params.cityId,
          pincode: params.pincode,
          storeId: params.storeId,
          activeCartStoreId: params.activeCartStoreId,
          limit: params.limit,
          catalogBundle,
          rankingConfig,
        }),
        getNewInTownShelf({
          cityId: params.cityId,
          pincode: params.pincode,
          storeId: params.storeId,
          activeCartStoreId: params.activeCartStoreId,
          limit: params.limit,
          catalogBundle,
          rankingConfig,
        }),
        getRecommendedForYouFeed({
          userId: null,
          userSignals: null,
          cityId: params.cityId,
          pincode: params.pincode,
          storeId: params.storeId,
          categoryId: params.categoryId,
          activeCartStoreId: params.activeCartStoreId,
          searchQuery: params.searchQuery,
          limit: params.limit,
          catalogBundle,
          rankingConfig,
        }),
        params.storeId && params.currentItemId
          ? getStoreRelatedShelf({
              userId: null,
              userSignals: null,
              cityId: params.cityId,
              storeId: params.storeId,
              currentItemId: params.currentItemId,
              categoryId: params.categoryId,
              pincode: params.pincode,
              limit: params.limit,
              catalogBundle,
              rankingConfig,
            })
          : Promise.resolve(null),
      ])
    : [[], [], [], [], null];

  const recommendedDtos = recommendedForYou.map(toRecommendationItemDto);
  return NextResponse.json(
    {
      personalized: false,
      categoryIds: guestPopularCategoryIds,
      boughtItemIds: [],
      pastOrderedStoreIds: [],
      userRankingProfile: null,
      frequentlyBoughtMap,
      cityId: params.cityId,
      timezone: rankingConfig.timezone,
      configVersion: rankingConfig.version,
      recommendedItems: recommendedDtos,
      shelves: {
        buyAgain: [],
        popularInTown: popularInTown.map(toRecommendationItemDto),
        fastAcceptance: fastAcceptance.map(toRecommendationItemDto),
        newInTown: newInTown.map(toRecommendationItemDto),
        recommendedForYou: recommendedDtos,
        ...(storeRelated ? { storeRelated: storeRelated.map(toRecommendationItemDto) } : {}),
      },
    },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300',
      },
    }
  );
}

export async function GET(req: NextRequest) {
  try {
    const searchParams = new URL(req.url).searchParams;
    const cityId = searchParams.get('cityId')?.trim().toLowerCase();
    if (!cityId || cityId.includes('/') || cityId.length > 80) {
      return NextResponse.json({ error: 'A valid cityId is required.' }, { status: 400 });
    }

    const pincode = searchParams.get('pincode')?.trim() || undefined;
    const storeId = searchParams.get('storeId')?.trim() || undefined;
    const categoryId = searchParams.get('categoryId')?.trim() || undefined;
    const activeCartStoreId = searchParams.get('activeCartStoreId')?.trim() || undefined;
    const currentItemId = searchParams.get('currentItemId')?.trim() || undefined;
    const searchQuery = searchParams.get('q')?.trim() || undefined;
    const limit = parseOptionalLimit(searchParams.get('limit'));

    const guestParams = {
      cityId,
      pincode,
      storeId,
      categoryId,
      activeCartStoreId,
      currentItemId,
      searchQuery,
      limit,
    };

    // Guest fast path: zero user doc reads, zero Firestore writes
    if (!req.cookies.get(SESSION_COOKIE_NAME)?.value) {
      return buildGuestRecommendationsResponse(guestParams);
    }

    const identity = await getOptionalApiIdentity(req);
    if (!identity) {
      return buildGuestRecommendationsResponse(guestParams);
    }

    const [
      { categoryIds: guestPopularCategoryIds, frequentlyBoughtMap },
      userOrderAffinity,
      catalogBundle,
    ] = await Promise.all([
      getCachedGuestRecommendations(cityId),
      withMemoryTtlCache(
        `user-rec-orders:${identity.uid}:${cityId}`,
        { ttlMs: 2 * 60_000 },
        async () => {
          const [ordersSnap, userSnap] = await Promise.all([
            adminDb
              .collection('orders')
              .where('customerUid', '==', identity.uid)
              .select('status', 'cityId', 'storeId', 'items')
              .limit(20)
              .get(),
            adminDb
              .collection('users')
              .doc(identity.uid)
              .get()
              .catch(() => null),
          ]);

          const categoryCounts: Record<string, number> = {};
          const boughtCounts: Record<string, number> = {};
          const storeCounts: Record<string, number> = {};
          const productIds: string[] = [];

          for (const order of ordersSnap.docs) {
            const status = String(order.get('status') || '');
            if (['CANCELLED', 'REJECTED', 'EXPIRED'].includes(status)) continue;
            if (order.get('cityId') && order.get('cityId') !== cityId) continue;
            const orderStoreId =
              typeof order.get('storeId') === 'string' ? order.get('storeId').trim() : '';
            if (orderStoreId) {
              storeCounts[orderStoreId] = (storeCounts[orderStoreId] || 0) + 1;
            }
            const items = order.get('items');
            if (!Array.isArray(items)) continue;
            for (const item of items) {
              const catId = typeof item?.categoryId === 'string' ? item.categoryId.trim() : '';
              if (catId) categoryCounts[catId] = (categoryCounts[catId] || 0) + 1;
              const sid = typeof item?.storeItemId === 'string' ? item.storeItemId.trim() : '';
              if (sid) {
                boughtCounts[sid] = (boughtCounts[sid] || 0) + Number(item?.qty || 1);
                productIds.push(sid);
              }
              const mid = typeof item?.masterItemId === 'string' ? item.masterItemId.trim() : '';
              if (mid) productIds.push(mid);
            }
          }

          return {
            categoryCounts,
            boughtCounts,
            storeCounts,
            productIds,
            rawUserData: userSnap?.exists ? userSnap.data() : null,
          };
        }
      ),
      getCachedCityCatalog(cityId).catch(() => null),
    ]);

    const userCategoryCounts = new Map<string, number>(
      Object.entries(userOrderAffinity.categoryCounts)
    );
    const boughtItemCounts = new Map<string, number>(
      Object.entries(userOrderAffinity.boughtCounts)
    );
    const pastStoreCounts = new Map<string, number>(
      Object.entries(userOrderAffinity.storeCounts)
    );
    const orderProductIds = userOrderAffinity.productIds;

    const userCategoryIds = [...userCategoryCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([id]) => id);

    const boughtItemIds = [...boughtItemCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([id]) => id);

    const pastOrderedStoreIds = [...pastStoreCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 30)
      .map(([id]) => id);

    const storedUserSignals = normalizeUserRankingSignals(
      userOrderAffinity.rawUserData,
      identity.uid
    );
    const derivedAffinity = Object.fromEntries(userCategoryCounts.entries());
    const mergedPastOrdered = Array.from(
      new Set([...(storedUserSignals?.pastOrderedProductIds || []), ...orderProductIds])
    ).slice(0, MAX_PAST_ORDERED_PRODUCT_IDS);

    const effectiveUserSignals: UserRankingSignals | null =
      storedUserSignals || userCategoryCounts.size > 0 || mergedPastOrdered.length > 0
        ? {
            uid: identity.uid,
            categoryAffinity:
              storedUserSignals?.categoryAffinity &&
              Object.keys(storedUserSignals.categoryAffinity).length > 0
                ? storedUserSignals.categoryAffinity
                : derivedAffinity,
            pastOrderedProductIds: mergedPastOrdered,
            avgItemPrice: storedUserSignals?.avgItemPrice,
            priceSampleCount: storedUserSignals?.priceSampleCount,
            affinityUpdatedAt: storedUserSignals?.affinityUpdatedAt,
          }
        : null;

    const rankingConfig = await getRankingConfig(cityId, {
      configVersion: catalogBundle?.configVersion,
    });

    const [buyAgain, popularInTown, fastAcceptance, newInTown, recommendedForYou, storeRelated] =
      catalogBundle
        ? await Promise.all([
            getBuyAgainShelf({
              userId: identity.uid,
              userSignals: effectiveUserSignals,
              cityId,
              pincode,
              storeId,
              activeCartStoreId,
              limit,
              catalogBundle,
              rankingConfig,
            }),
            getPopularInTownShelf({
              cityId,
              pincode,
              storeId,
              activeCartStoreId,
              limit,
              catalogBundle,
              rankingConfig,
            }),
            getFastAcceptanceShelf({
              cityId,
              pincode,
              storeId,
              activeCartStoreId,
              limit,
              catalogBundle,
              rankingConfig,
            }),
            getNewInTownShelf({
              cityId,
              pincode,
              storeId,
              activeCartStoreId,
              limit,
              catalogBundle,
              rankingConfig,
            }),
            getRecommendedForYouFeed({
              userId: identity.uid,
              userSignals: effectiveUserSignals,
              cityId,
              pincode,
              storeId,
              categoryId,
              activeCartStoreId,
              searchQuery,
              limit,
              catalogBundle,
              rankingConfig,
            }),
            storeId && currentItemId
              ? getStoreRelatedShelf({
                  userId: identity.uid,
                  userSignals: effectiveUserSignals,
                  cityId,
                  storeId,
                  currentItemId,
                  categoryId,
                  pincode,
                  limit,
                  catalogBundle,
                  rankingConfig,
                })
              : Promise.resolve(null),
          ])
        : [[], [], [], [], [], null];

    const recommendedDtos = recommendedForYou.map(toRecommendationItemDto);
    const hasPersonalization =
      userCategoryIds.length > 0 ||
      Boolean(effectiveUserSignals?.pastOrderedProductIds?.length) ||
      Boolean(
        effectiveUserSignals?.categoryAffinity &&
          Object.keys(effectiveUserSignals.categoryAffinity).length > 0
      );

    return NextResponse.json(
      {
        personalized: hasPersonalization,
        categoryIds: userCategoryIds.length > 0 ? userCategoryIds : guestPopularCategoryIds,
        boughtItemIds,
        pastOrderedStoreIds,
        userRankingProfile: effectiveUserSignals
          ? {
              uid: identity.uid,
              ...(effectiveUserSignals.categoryAffinity
                ? { categoryAffinity: effectiveUserSignals.categoryAffinity }
                : {}),
              ...(effectiveUserSignals.affinityUpdatedAt
                ? { affinityUpdatedAt: effectiveUserSignals.affinityUpdatedAt }
                : {}),
            }
          : null,
        frequentlyBoughtMap,
        cityId,
        timezone: rankingConfig.timezone,
        configVersion: rankingConfig.version,
        recommendedItems: recommendedDtos,
        shelves: {
          buyAgain: buyAgain.map(toRecommendationItemDto),
          popularInTown: popularInTown.map(toRecommendationItemDto),
          fastAcceptance: fastAcceptance.map(toRecommendationItemDto),
          newInTown: newInTown.map(toRecommendationItemDto),
          recommendedForYou: recommendedDtos,
          ...(storeRelated ? { storeRelated: storeRelated.map(toRecommendationItemDto) } : {}),
        },
      },
      {
        headers: {
          'Cache-Control': 'private, max-age=60',
        },
      }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[customer/recommendations] Failed to build recommendations:', error);
    return NextResponse.json({ error: 'Could not load recommendations.' }, { status: 500 });
  }
}
