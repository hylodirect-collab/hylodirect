import type { QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { normalizeIndianMobile } from '@/lib/verification/indian-tax';

export function buildPhoneProfileFields(phone10: string) {
  const clean10 = normalizeIndianMobile(phone10);
  const e164 = `+91${clean10}`;
  return {
    phone: clean10,
    phoneNormalized: clean10,
    phoneNumber: e164,
    normalizedPhone: e164,
  };
}

export interface MatchedPhoneCandidate {
  uid: string;
  userData: Record<string, unknown> | null;
  storeData: Record<string, unknown> | null;
  onboardingData: Record<string, unknown> | null;
  hasStore: boolean;
  isSeller: boolean;
  isAdmin: boolean;
  onboardingStatus: string | null;
  score: number;
}

function addCandidateUid(
  map: Set<string>,
  uidValue: unknown,
  excludeUid?: string
): void {
  if (typeof uidValue !== 'string') return;
  const uid = uidValue.trim();
  if (!uid || uid.includes('/') || uid === excludeUid) return;
  map.add(uid);
}

function hasSellerOrAdminRole(
  userData: Record<string, unknown> | null,
  hasStore: boolean
): { isSeller: boolean; isAdmin: boolean } {
  if (!userData && !hasStore) {
    return { isSeller: false, isAdmin: false };
  }
  const role = typeof userData?.role === 'string' ? userData.role : '';
  const roles = Array.isArray(userData?.roles)
    ? userData.roles.filter((r): r is string => typeof r === 'string')
    : [];
  const isAdmin =
    role === 'admin' ||
    roles.includes('admin') ||
    (typeof userData?.adminRole === 'string' && userData.adminRole.trim().length > 0);
  const isSeller =
    hasStore ||
    role === 'vendor' ||
    roles.includes('vendor') ||
    roles.includes('store_manager') ||
    roles.includes('staff');
  return { isSeller, isAdmin };
}

/**
 * Bounded indexed lookup for an existing user, store, or onboarding profile matching
 * the verified 10-digit Indian mobile number. Uses single-field equality queries
 * (limit 5 each) to avoid unbounded scans or composite index requirements.
 */
export async function findCanonicalAccountByPhone(
  phone10: string,
  excludeUid?: string
): Promise<MatchedPhoneCandidate | null> {
  const clean10 = normalizeIndianMobile(phone10);
  if (!/^[6-9]\d{9}$/.test(clean10)) {
    return null;
  }
  const e164 = `+91${clean10}`;

  const [
    usersByPhone,
    usersByPhoneNormalized,
    usersByNormalizedPhone,
    usersByPhoneNumber,
    storesByPhone,
    storesByOwnerPhone,
    onboardingByPhone,
  ] = await Promise.all([
    adminDb.collection('users').where('phone', '==', clean10).limit(5).get(),
    adminDb.collection('users').where('phoneNormalized', '==', clean10).limit(5).get(),
    adminDb.collection('users').where('normalizedPhone', '==', e164).limit(5).get(),
    adminDb.collection('users').where('phoneNumber', '==', e164).limit(5).get(),
    adminDb.collection('stores').where('phone', '==', clean10).limit(5).get(),
    adminDb.collection('stores').where('ownerPhone', '==', clean10).limit(5).get(),
    adminDb.collection('seller_onboarding').where('verifiedPhone', '==', clean10).limit(5).get(),
  ]);

  const candidateUids = new Set<string>();
  const collectDocIds = (docs: QueryDocumentSnapshot[]) => {
    for (const d of docs) {
      addCandidateUid(candidateUids, d.id, excludeUid);
    }
  };

  collectDocIds(usersByPhone.docs);
  collectDocIds(usersByPhoneNormalized.docs);
  collectDocIds(usersByNormalizedPhone.docs);
  collectDocIds(usersByPhoneNumber.docs);
  collectDocIds(onboardingByPhone.docs);

  for (const d of [...storesByPhone.docs, ...storesByOwnerPhone.docs]) {
    const data = d.data() || {};
    addCandidateUid(candidateUids, data.ownerUid || d.id, excludeUid);
  }

  const uidList = Array.from(candidateUids).slice(0, 10);
  if (uidList.length === 0) {
    return null;
  }

  const userRefs = uidList.map((uid) => adminDb.collection('users').doc(uid));
  const storeRefs = uidList.map((uid) => adminDb.collection('stores').doc(uid));
  const onboardingRefs = uidList.map((uid) => adminDb.collection('seller_onboarding').doc(uid));

  const [userSnaps, storeSnaps, onboardingSnaps] = await Promise.all([
    adminDb.getAll(...userRefs),
    adminDb.getAll(...storeRefs),
    adminDb.getAll(...onboardingRefs),
  ]);

  const candidates: MatchedPhoneCandidate[] = [];
  for (let i = 0; i < uidList.length; i += 1) {
    const uid = uidList[i];
    const userSnap = userSnaps[i];
    const storeSnap = storeSnaps[i];
    const onboardingSnap = onboardingSnaps[i];

    const userData = userSnap.exists ? (userSnap.data() as Record<string, unknown>) : null;
    const storeData = storeSnap.exists ? (storeSnap.data() as Record<string, unknown>) : null;
    const onboardingData = onboardingSnap.exists
      ? (onboardingSnap.data() as Record<string, unknown>)
      : null;

    const hasStore = storeSnap.exists;
    const { isSeller, isAdmin } = hasSellerOrAdminRole(userData, hasStore);
    const onboardingStatus =
      typeof onboardingData?.status === 'string' ? onboardingData.status : null;

    let score = 0;
    if (hasStore) {
      score += 100;
      if (storeData?.isApproved === true) score += 25;
    }
    if (isAdmin) score += 80;
    if (isSeller) score += 50;
    if (onboardingData) score += 30;
    if (userData?.phoneVerified === true) score += 15;
    if (Array.isArray(userData?.authProviders) && userData.authProviders.includes('google')) {
      score += 10;
    }

    if (score > 0 || userSnap.exists) {
      candidates.push({
        uid,
        userData,
        storeData,
        onboardingData,
        hasStore,
        isSeller,
        isAdmin,
        onboardingStatus,
        score,
      });
    }
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const aCreated = String(a.userData?.createdAt || '9999');
    const bCreated = String(b.userData?.createdAt || '9999');
    return aCreated.localeCompare(bCreated);
  });

  return candidates[0] ?? null;
}
