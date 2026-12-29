/**
 * Local Firebase Emulator-only seed script for CR-51 full-lifecycle E2E tests.
 *
 * Hard safety guardrail:
 * - Refuses to run unless BOTH FIRESTORE_EMULATOR_HOST and FIREBASE_AUTH_EMULATOR_HOST
 *   point to 127.0.0.1 or localhost AND the project ID starts with "demo-".
 * - Uses zero production credentials and zero hardcoded pilot town names/PINs.
 *
 * Run via:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
 *   FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
 *   FIREBASE_PROJECT_ID=demo-hylodirect \
 *   node scripts/seed-e2e-emulator.ts
 */
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import type { DefaultCategorySeed } from '../src/lib/catalog/default-categories';
import type { SubscriptionPlan } from '../src/types/growth';

async function loadSharedSeedDefaults(): Promise<{
  expandedCategories: readonly DefaultCategorySeed[];
  plans: SubscriptionPlan[];
}> {
  const catMod = (await import(
    new URL('../src/lib/catalog/default-categories.ts', import.meta.url).href
  )) as { EXPANDED_DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] };
  const planMod = (await import(
    new URL('../src/lib/plans/labels.ts', import.meta.url).href
  )) as { buildCanonicalDefaultPlans: (updatedAt?: string) => SubscriptionPlan[] };
  return {
    expandedCategories: catMod.EXPANDED_DEFAULT_CATEGORIES,
    plans: planMod.buildCanonicalDefaultPlans(new Date().toISOString()),
  };
}

const LOCAL_HOST_RE = /^(127\.0\.0\.1|localhost):\d+$/;

function assertEmulatorSafety() {
  const fsHost = (process.env.FIRESTORE_EMULATOR_HOST || '').trim();
  const authHost = (process.env.FIREBASE_AUTH_EMULATOR_HOST || '').trim();
  const projectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    ''
  ).trim();

  if (!LOCAL_HOST_RE.test(fsHost)) {
    throw new Error(
      `ABORTED: FIRESTORE_EMULATOR_HOST must point to 127.0.0.1:<port> or localhost:<port> (got "${fsHost}").`
    );
  }
  if (!LOCAL_HOST_RE.test(authHost)) {
    throw new Error(
      `ABORTED: FIREBASE_AUTH_EMULATOR_HOST must point to 127.0.0.1:<port> or localhost:<port> (got "${authHost}").`
    );
  }
  if (!projectId.startsWith('demo-')) {
    throw new Error(
      `ABORTED: Refusing to seed non-demo project "${projectId}". Use a "demo-*" emulator project ID.`
    );
  }

  return { fsHost, authHost, projectId };
}

const DEMO_ACCOUNTS = {
  customer: {
    uid: 'e2e-customer',
    email: 'customer@demo.local',
    password: 'DemoPassword!23',
    displayName: 'E2E Demo Customer',
    phone: '+919000000001',
    role: 'customer',
    roles: ['customer'],
    adminRole: null as string | null,
  },
  seller: {
    uid: 'e2e-seller',
    email: 'seller@demo.local',
    password: 'DemoPassword!23',
    displayName: 'E2E Demo Seller',
    phone: '+919000000002',
    role: 'vendor',
    roles: ['customer', 'vendor'],
    adminRole: null as string | null,
  },
  admin: {
    uid: 'e2e-admin',
    email: 'admin@demo.local',
    password: 'DemoPassword!23',
    displayName: 'E2E Demo Admin',
    phone: '+919000000003',
    role: 'admin',
    roles: ['customer', 'admin'],
    adminRole: 'super_admin' as string | null,
  },
} as const;

const DEMO_TOWN_ID = 'demo-town';
const DEMO_TOWN_NAME_EN = 'Demo Town';
const DEMO_TOWN_NAME_KN = 'ಡೆಮೋ ಟೌನ್';
const DEMO_PINCODE = '500001';

async function upsertAuthUser(
  auth: ReturnType<typeof getAuth>,
  account: (typeof DEMO_ACCOUNTS)[keyof typeof DEMO_ACCOUNTS]
) {
  try {
    await auth.getUser(account.uid);
    await auth.updateUser(account.uid, {
      email: account.email,
      password: account.password,
      displayName: account.displayName,
      emailVerified: true,
    });
  } catch {
    await auth.createUser({
      uid: account.uid,
      email: account.email,
      password: account.password,
      displayName: account.displayName,
      emailVerified: true,
    });
  }

  await auth.setCustomUserClaims(account.uid, {
    role: account.role,
    roles: [...account.roles],
    adminRole: account.adminRole,
    approvalStatus: 'APPROVED',
  });
}

async function main() {
  const { fsHost, authHost, projectId } = assertEmulatorSafety();
  const app = getApps().length ? getApps()[0]! : initializeApp({ projectId });
  const auth = getAuth(app);
  const db = getFirestore(app);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const { expandedCategories, plans } = await loadSharedSeedDefaults();

  // 1. Auth Emulator users + custom claims
  for (const account of Object.values(DEMO_ACCOUNTS)) {
    await upsertAuthUser(auth, account);
  }

  const batch = db.batch();

  // 2. User profiles in Firestore
  for (const account of Object.values(DEMO_ACCOUNTS)) {
    batch.set(db.collection('users').doc(account.uid), {
      uid: account.uid,
      email: account.email,
      emailVerified: true,
      displayName: account.displayName,
      fullName: account.displayName,
      phone: account.phone,
      phoneVerified: true,
      role: account.role,
      roles: [...account.roles],
      ...(account.adminRole ? { adminRole: account.adminRole } : {}),
      approvalStatus: 'APPROVED',
      cityId: DEMO_TOWN_ID,
      preferredLocale: 'en',
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  // 3. Platform config & canonical plans (starter / growth / power)
  batch.set(db.collection('platform_settings').doc('public_config_meta'), {
    version: '1',
    updatedAt: nowIso,
  });
  batch.set(db.collection('platform_config').doc('plans'), {
    plans,
    updatedAt: nowIso,
  });

  // 4. Single active generic town (no pilot town names or PINs)
  batch.set(db.collection('cities').doc(DEMO_TOWN_ID), {
    id: DEMO_TOWN_ID,
    name: { en: DEMO_TOWN_NAME_EN, kn: DEMO_TOWN_NAME_KN },
    pincodes: [DEMO_PINCODE],
    systemDeliveryFee: 20,
    autoCancelMinutes: 30,
    isActive: true,
    timezone: 'Asia/Kolkata',
    updatedAt: nowIso,
  });

  // 5. Core + CR-48 default categories
  const coreCategories = [
    {
      id: 'staples-groceries',
      name: { en: 'Staples & Groceries', kn: 'ದಿನಸಿ ಮತ್ತು ಧಾನ್ಯಗಳು' },
      iconKey: 'shopping_basket',
      sortOrder: 1,
      showOnHome: true,
    },
    {
      id: 'fresh-vegetables',
      name: { en: 'Fresh Vegetables', kn: 'ತಾಜಾ ತರಕಾರಿಗಳು' },
      iconKey: 'sprout',
      sortOrder: 2,
      showOnHome: true,
    },
    {
      id: 'pooja-daily-needs',
      name: { en: 'Pooja & Daily Needs', kn: 'ಪೂಜಾ ಮತ್ತು ದಿನನಿತ್ಯದ ಸಾಮಗ್ರಿ' },
      iconKey: 'flower',
      sortOrder: 3,
      showOnHome: false,
    },
  ];

  for (const cat of coreCategories) {
    batch.set(db.collection('categories').doc(cat.id), {
      id: cat.id,
      name: cat.name,
      imageUrl: '',
      iconKey: cat.iconKey,
      sortOrder: cat.sortOrder,
      isActive: true,
      showOnHome: cat.showOnHome,
      updatedAt: nowIso,
    });
  }

  for (const cat of expandedCategories) {
    if (cat.id === 'flowers-pooja') continue; // Satisfied by pooja-daily-needs
    batch.set(db.collection('categories').doc(cat.id), {
      id: cat.id,
      name: { en: cat.en, kn: cat.kn },
      imageUrl: '',
      iconKey: cat.iconKey,
      sortOrder: cat.sortOrder,
      isActive: cat.isActive,
      showOnHome: cat.showOnHome,
      updatedAt: nowIso,
    });
  }

  // 6. Approved, open demo store owned by e2e-seller (with 3 active stocked items)
  const storeId = DEMO_ACCOUNTS.seller.uid;
  batch.set(db.collection('stores').doc(storeId), {
    id: storeId,
    ownerUid: storeId,
    cityId: DEMO_TOWN_ID,
    name: { en: 'Demo Corner Mart', kn: 'ಡೆಮೋ ಕಾರ್ನರ್ ಮಾರ್ಟ್' },
    storeCategory: 'kirana_groceries',
    address: '12 Main Market Road, Demo Town',
    area: 'Market Road',
    pincode: DEMO_PINCODE,
    phone: DEMO_ACCOUNTS.seller.phone,
    whatsappNumber: DEMO_ACCOUNTS.seller.phone,
    isApproved: true,
    approvalStatus: 'APPROVED',
    isOpen: true,
    manualStatus: 'OPEN',
    hasOwnDelivery: true,
    deliveryFee: 0,
    freeDeliveryMinCart: 99,
    selfPickupEnabled: true,
    pickupPrepMinutes: 15,
    codEnabled: true,
    upiEnabled: false,
    operatingHours: {
      monday: { open: '00:00', close: '23:59', closed: false },
      tuesday: { open: '00:00', close: '23:59', closed: false },
      wednesday: { open: '00:00', close: '23:59', closed: false },
      thursday: { open: '00:00', close: '23:59', closed: false },
      friday: { open: '00:00', close: '23:59', closed: false },
      saturday: { open: '00:00', close: '23:59', closed: false },
      sunday: { open: '00:00', close: '23:59', closed: false },
    },
    planId: 'growth',
    subscriptionTier: 'GROWTH',
    subscriptionStatus: 'ACTIVE',
    searchBoostWeight: 2,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const demoItems = [
    {
      id: `${storeId}_demo-rice-1kg`,
      name: { en: 'Demo Sona Rice', kn: 'ಡೆಮೋ ಸೋನಾ ಅಕ್ಕಿ' },
      unit: '1 kg',
      categoryId: 'staples-groceries',
      mrp: 75,
      sellingPrice: 68,
      stockQty: 25,
      searchTokens: ['demo', 'sona', 'rice', 'akki', 'staples'],
    },
    {
      id: `${storeId}_demo-apples-500g`,
      name: { en: 'Demo Fresh Apples', kn: 'ಡೆಮೋ ತಾಜಾ ಸೇಬು' },
      unit: '500 g',
      categoryId: 'fruits',
      mrp: 120,
      sellingPrice: 99,
      stockQty: 18,
      searchTokens: ['demo', 'fresh', 'apple', 'apples', 'fruits', 'sebu'],
    },
    {
      id: `${storeId}_demo-rusk-pack`,
      name: { en: 'Demo Bakery Rusk', kn: 'ಡೆಮೋ ಬೇಕರಿ ರಸ್ಕ್' },
      unit: '200 g',
      categoryId: 'bakery-sweets',
      mrp: 50,
      sellingPrice: 45,
      stockQty: 30,
      searchTokens: ['demo', 'bakery', 'rusk', 'biscuit', 'snack'],
    },
  ];

  for (const item of demoItems) {
    batch.set(db.collection('store_items').doc(item.id), {
      id: item.id,
      storeId,
      cityId: DEMO_TOWN_ID,
      masterItemId: item.id,
      name: item.name,
      unit: item.unit,
      categoryId: item.categoryId,
      mrp: item.mrp,
      sellingPrice: item.sellingPrice,
      stockQty: item.stockQty,
      isAvailable: true,
      isDeleted: false,
      status: 'APPROVED',
      imageUrl: '',
      searchTokens: item.searchTokens,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  // 7. Sample Town Hub listings (1 update, 1 RSVP-ready event, 1 urgent alert)
  const dayMs = 24 * 60 * 60 * 1000;
  batch.set(db.collection('town_listings').doc(`e2e_${DEMO_TOWN_ID}_upd_1`), {
    id: `e2e_${DEMO_TOWN_ID}_upd_1`,
    townId: DEMO_TOWN_ID,
    townName: DEMO_TOWN_NAME_EN,
    type: 'update',
    status: 'active',
    isPinned: false,
    category: 'Market',
    title: 'Morning Produce Market Open Today',
    description: 'Regular produce stalls open near Central Square from 07:00 AM to 01:00 PM.',
    windowText: '07:00 AM – 01:00 PM · Central Square',
    sourceLabel: 'Demo Civic Bulletin',
    area: 'Central Square',
    isVerified: true,
    verifiedAt: nowIso,
    images: [],
    ownerUid: DEMO_ACCOUNTS.admin.uid,
    createdAt: new Date(nowMs - 20 * 60 * 1000).toISOString(),
    updatedAt: nowIso,
    expiresAt: new Date(nowMs + 7 * dayMs).toISOString(),
    ttlDeleteAt: new Date(nowMs + 37 * dayMs).toISOString(),
    isSeedData: true,
  });

  batch.set(db.collection('town_listings').doc(`e2e_${DEMO_TOWN_ID}_evt_1`), {
    id: `e2e_${DEMO_TOWN_ID}_evt_1`,
    townId: DEMO_TOWN_ID,
    townName: DEMO_TOWN_NAME_EN,
    type: 'event',
    status: 'active',
    isPinned: false,
    title: 'Demo Town Weekend Book Swap',
    description: 'Bring gently used books and meet local readers at the Community Hall.',
    eventDateTime: new Date(nowMs + 2 * dayMs).toISOString(),
    venue: 'Community Hall',
    area: 'Library Road',
    organizerName: 'Demo Town Readers Circle',
    contactPhone: '0000000000',
    rsvpCount: 5,
    images: [],
    ownerUid: DEMO_ACCOUNTS.admin.uid,
    createdAt: new Date(nowMs - 30 * 60 * 1000).toISOString(),
    updatedAt: nowIso,
    expiresAt: new Date(nowMs + 3 * dayMs).toISOString(),
    ttlDeleteAt: new Date(nowMs + 33 * dayMs).toISOString(),
    isSeedData: true,
  });

  batch.set(db.collection('town_listings').doc(`e2e_${DEMO_TOWN_ID}_alert_1`), {
    id: `e2e_${DEMO_TOWN_ID}_alert_1`,
    townId: DEMO_TOWN_ID,
    townName: DEMO_TOWN_NAME_EN,
    type: 'alert',
    status: 'active',
    isPinned: false,
    alertTag: 'Water Maintenance',
    title: 'Scheduled Water Pipe Inspection (E2E Demo)',
    description: 'Brief supply pause along Station Road for routine valve testing.',
    area: 'Station Road',
    contactPhone: '0000000000',
    images: [],
    ownerUid: DEMO_ACCOUNTS.admin.uid,
    createdAt: new Date(nowMs - 10 * 60 * 1000).toISOString(),
    updatedAt: nowIso,
    expiresAt: new Date(nowMs + 1 * dayMs).toISOString(),
    ttlDeleteAt: new Date(nowMs + 31 * dayMs).toISOString(),
    isSeedData: true,
  });

  await batch.commit();

  console.log(
    `[seed-e2e-emulator] Seeded project=${projectId} fs=${fsHost} auth=${authHost} ` +
      `(town=${DEMO_TOWN_ID}, users=3, store=1, items=${demoItems.length}, town_listings=3)`
  );
}

main().catch((err) => {
  console.error('[seed-e2e-emulator] ERROR:', err instanceof Error ? err.message : err);
  process.exit(1);
});
