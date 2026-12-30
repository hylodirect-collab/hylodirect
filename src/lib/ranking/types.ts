import type { CityConfig } from '@/types/admin';
import type { StoreAcceptanceStats, StoreProfile } from '@/types/catalog';
import type { UserProfile } from '@/types/domain';
import type {
  CatalogSearchItem,
  CityCatalogBundle,
  ProductMetrics,
  PublicStoreSummary,
  StoreItem,
} from '@/types/inventory';

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const MAX_CANDIDATE_POOL_LIMIT = 40;
export const MAX_PAST_ORDERED_PRODUCT_IDS = 50;

export interface RankingWeights {
  affinity: number;
  reorder: number;
  popularity: number;
  qualityTrust: number;
  timeOfDay: number;
}

export interface RankingTimeSlot {
  id: string;
  label?: string;
  /** Inclusive 24h local hour (0-23) in the resolved city timezone */
  startHour: number;
  /** Exclusive 24h local hour (1-24; wraparound supported when endHour < startHour) */
  endHour: number;
  /** Optional categoryId -> boost in [0, 1] */
  categoryBoosts?: Record<string, number>;
  /** Optional categoryIds treated as 1.0 boost when not listed in categoryBoosts */
  boostedCategoryIds?: string[];
}

export interface PlanBoostConfig {
  enabled: boolean;
  /** Bounded additive boost (0..10) for `growth` stores when enabled. */
  growthBoost: number;
  /** Bounded additive boost (0..15) for `power` stores when enabled. */
  powerBoost: number;
}

export interface RankingConfig {
  version: string;
  enabled: boolean;
  weights: RankingWeights;
  epsilon: number;
  maxConsecutiveCategory: number;
  newItemDays: number;
  maxShelfItems: number;
  timeSlots: RankingTimeSlot[];
  planBoost?: PlanBoostConfig;
  updatedAt?: string;
}

export interface TownRankingConfigOverride {
  cityId: string;
  enabled?: boolean;
  version?: string;
  timezone?: string;
  weights?: Partial<RankingWeights>;
  epsilon?: number;
  maxConsecutiveCategory?: number;
  newItemDays?: number;
  maxShelfItems?: number;
  timeSlots?: RankingTimeSlot[];
  updatedAt?: string;
}

export interface ResolvedRankingConfig extends RankingConfig {
  cityId: string;
  timezone: string;
  source: 'global_default' | 'global_doc' | 'town_override';
  townOverrideApplied: boolean;
}

export interface UserRankingSignals {
  uid?: string;
  categoryAffinity?: Record<string, number>;
  pastOrderedProductIds?: string[];
  avgItemPrice?: number;
  priceSampleCount?: number;
  affinityUpdatedAt?: string;
}

export type EligibleStoreRecord = PublicStoreSummary | StoreProfile;
export type EligibleCatalogItem = CatalogSearchItem | StoreItem;

export interface CandidateProduct {
  id: string;
  storeId: string;
  masterItemId?: string;
  categoryId: string;
  nameEn: string;
  nameKn: string;
  unit: string;
  imageUrl: string;
  sellingPrice: number;
  mrp: number;
  discountPercent: number;
  stockQty?: number;
  inStock: boolean;
  isAvailable: boolean;
  status: string;
  isDeleted: boolean;
  hasVerifiedImage: boolean;
  orderCount7d: number;
  lastOrderedAt?: string;
  createdAt?: string;
  updatedAt?: string;
  searchBoostWeight: number;
  storeAcceptanceRate: number;
  storeIsOpen: boolean;
  cityId: string;
  variantGroupId?: string;
  brand?: string;
  isCombo?: boolean;
  sourceItem: CatalogSearchItem;
  sourceStore: PublicStoreSummary;
}

export interface GetCandidateProductsInput {
  userId?: string | null;
  cityId: string;
  pincode?: string | null;
  storeId?: string | null;
  categoryId?: string | null;
  activeCartStoreId?: string | null;
  limit?: number;
  /** Optional pre-fetched catalog bundle (avoids duplicate cache calls and enables isolated tests) */
  catalogBundle?: CityCatalogBundle;
  /** Optional pre-fetched user signals (avoids extra user reads when caller already loaded them) */
  userSignals?: UserRankingSignals | Partial<UserProfile> | null;
  /** Optional deterministic timestamp override (ms since epoch) */
  nowMs?: number;
  /** Optional timezone override */
  timezone?: string;
}

export interface ListingScoreContext {
  cityId: string;
  timezone: string;
  config: Pick<
    ResolvedRankingConfig,
    'weights' | 'timeSlots' | 'newItemDays' | 'epsilon' | 'maxConsecutiveCategory' | 'maxShelfItems'
  >;
  userSignals?: UserRankingSignals | Partial<UserProfile> | null;
  townMaxLogPopularity?: number;
  nowMs?: number;
  productMetricsByItemId?: Record<string, ProductMetrics>;
  storeAcceptanceByStoreId?: Record<string, { storeAcceptanceRate?: number; acceptanceStats?: StoreAcceptanceStats }>;
}

export interface ListingScoreBreakdown {
  affinity: number | null;
  reorder: number | null;
  popularity: number | null;
  qualityTrust: number;
  timeOfDay: number | null;
}

export interface ListingScoreResult {
  score: number;
  breakdown: ListingScoreBreakdown;
  activeWeightSum: number;
  decayedOrderCount7d: number;
  searchBoostWeight: number;
  stableHash: number;
}

export interface RankedListingItem extends CandidateProduct {
  score: number;
  scoreBreakdown: ListingScoreBreakdown;
  isExplorationInjection?: boolean;
}

export interface ShelfQueryInput {
  userId?: string | null;
  cityId: string;
  pincode?: string | null;
  storeId?: string | null;
  categoryId?: string | null;
  activeCartStoreId?: string | null;
  searchQuery?: string | null;
  excludeItemIds?: string[];
  limit?: number;
  catalogBundle?: CityCatalogBundle;
  userSignals?: UserRankingSignals | Partial<UserProfile> | null;
  rankingConfig?: ResolvedRankingConfig;
  citiesList?: Array<Partial<CityConfig> & { id: string }>;
  nowMs?: number;
  timezone?: string;
}

export interface StoreRelatedShelfInput extends ShelfQueryInput {
  storeId: string;
  currentItemId: string;
}
