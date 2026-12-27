import { unstable_cache } from 'next/cache';
import { adminDb } from '@/lib/firebase/admin';
import { revalidateCacheTags } from '@/lib/cache/firestore-cache.server';
import {
  DEFAULT_FEATURE_RULES,
  normalizePlanFeaturesConfig,
  PLAN_CONFIG_COLLECTION,
  PLAN_FEATURES_DOC_ID,
  type PlanFeaturesConfig,
} from './entitlements';

export const PLAN_FEATURES_CACHE_TAG = 'plan-config-features';

export const getCachedPlanFeaturesConfig = unstable_cache(
  async (): Promise<PlanFeaturesConfig> => {
    const snap = await adminDb
      .collection(PLAN_CONFIG_COLLECTION)
      .doc(PLAN_FEATURES_DOC_ID)
      .get();
    if (!snap.exists) {
      return { features: { ...DEFAULT_FEATURE_RULES } };
    }
    return normalizePlanFeaturesConfig(snap.data());
  },
  ['hylo-cached-plan-features-v1'],
  { tags: [PLAN_FEATURES_CACHE_TAG], revalidate: 900 }
);

export function revalidatePlanFeaturesCache(): void {
  revalidateCacheTags([PLAN_FEATURES_CACHE_TAG]);
}
