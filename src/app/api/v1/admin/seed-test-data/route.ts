import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { resolveServerProductImage } from '@/lib/media/product-images.server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

const TEST_PASSWORD = 'Test@1234';

const TEST_CUSTOMERS = [
  {
    uidFallback: 'test_customer_1',
    email: 'customer1.test@hylodirect.in',
    name: 'Ravi Patil',
    phone: '9845000001',
    address: 'Basaveshwar Nagar, 2nd Cross, Shiggaon',
  },
  {
    uidFallback: 'test_customer_2',
    email: 'customer2.test@hylodirect.in',
    name: 'Sneha Kulkarni',
    phone: '9845000002',
    address: 'Vidya Nagar, Near Bus Stand, Shiggaon',
  },
  {
    uidFallback: 'test_customer_3',
    email: 'customer3.test@hylodirect.in',
    name: 'Imran Nadaf',
    phone: '9845000003',
    address: 'Market Road, Ward 4, Shiggaon',
  },
  {
    uidFallback: 'test_customer_4',
    email: 'customer4.test@hylodirect.in',
    name: 'Lakshmi Angadi',
    phone: '9845000004',
    address: 'Bankapur Cross, Shiggaon',
  },
  {
    uidFallback: 'test_customer_5',
    email: 'customer5.test@hylodirect.in',
    name: 'Mahesh Gouda',
    phone: '9845000005',
    address: 'KHB Colony, Main Road, Shiggaon',
  },
];

const TEST_STORES = [
  {
    storeId: 'test_store_kirana',
    ownerUidFallback: 'test_vendor_1',
    ownerEmail: 'store1.test@hylodirect.in',
    ownerName: 'Basavaraj Kirana',
    ownerPhone: '9845100001',
    name: { en: 'Siddheshwar Kirana & Provisions', kn: 'ಸಿದ್ದೇಶ್ವರ ಕಿರಾಣಿ ಮತ್ತು ಪ್ರಾವಿಷನ್ಸ್' },
    address: 'Market Road, Shiggaon 581205',
    upiId: 'siddheshwar.test@upi',
    hasOwnDelivery: true,
    deliveryFee: 20,
    freeDeliveryMinCart: 299,
    minOrderValue: 99,
    pickupPrepMinutes: 15,
    items: [
      { id: 'test_item_toor_dal', name: { en: 'Toor Dal (Premium)', kn: 'ತೊಗರಿ ಬೇಳೆ' }, unit: '1 kg', mrp: 175, sellingPrice: 158, categoryId: 'groceries' },
      { id: 'test_item_sona_rice', name: { en: 'Sona Masoori Rice', kn: 'ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ' }, unit: '5 kg', mrp: 340, sellingPrice: 310, categoryId: 'groceries' },
      { id: 'test_item_sunflower_oil', name: { en: 'Refined Sunflower Oil', kn: 'ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ' }, unit: '1 L', mrp: 145, sellingPrice: 132, categoryId: 'groceries' },
    ],
  },
  {
    storeId: 'test_store_dairy',
    ownerUidFallback: 'test_vendor_2',
    ownerEmail: 'store2.test@hylodirect.in',
    ownerName: 'Shankar Dairy',
    ownerPhone: '9845100002',
    name: { en: 'Nandini Fresh Dairy & Sweets', kn: 'ನಂದಿನಿ ಫ್ರೆಶ್ ಡೈರಿ ಮತ್ತು ಸ್ವೀಟ್ಸ್' },
    address: 'Bus Stand Circle, Shiggaon 581205',
    upiId: 'nandinidairy.test@upi',
    hasOwnDelivery: true,
    deliveryFee: 15,
    freeDeliveryMinCart: 199,
    minOrderValue: 50,
    pickupPrepMinutes: 10,
    items: [
      { id: 'test_item_nandini_milk', name: { en: 'Nandini Toned Milk', kn: 'ನಂದಿನಿ ಹಾಲು' }, unit: '500 ml', mrp: 24, sellingPrice: 24, categoryId: 'dairy' },
      { id: 'test_item_curd', name: { en: 'Fresh Thick Curd', kn: 'ತಾಜಾ ಮೊಸರು' }, unit: '500 g', mrp: 35, sellingPrice: 32, categoryId: 'dairy' },
      { id: 'test_item_paneer', name: { en: 'Malai Paneer', kn: 'ಮಲೈ ಪನೀರ್' }, unit: '200 g', mrp: 95, sellingPrice: 88, categoryId: 'dairy' },
    ],
  },
  {
    storeId: 'test_store_veggies',
    ownerUidFallback: 'test_vendor_3',
    ownerEmail: 'store3.test@hylodirect.in',
    ownerName: 'Fakkirappa Farms',
    ownerPhone: '9845100003',
    name: { en: 'Shiggaon Farm Fresh Produce', kn: 'ಶಿಗ್ಗಾಂವ್ ಫಾರ್ಮ್ ಫ್ರೆಶ್ ತರಕಾರಿ' },
    address: 'APMC Road, Shiggaon 581205',
    upiId: 'farmfresh.test@upi',
    hasOwnDelivery: true,
    deliveryFee: 15,
    freeDeliveryMinCart: 149,
    minOrderValue: 60,
    pickupPrepMinutes: 10,
    items: [
      { id: 'test_item_tomato', name: { en: 'Fresh Local Tomatoes', kn: 'ತಾಜಾ ಟೊಮೆಟೊ' }, unit: '1 kg', mrp: 45, sellingPrice: 36, categoryId: 'vegetables' },
      { id: 'test_item_onion', name: { en: 'Red Onions', kn: 'ಈರುಳ್ಳಿ' }, unit: '1 kg', mrp: 50, sellingPrice: 42, categoryId: 'vegetables' },
      { id: 'test_item_banana', name: { en: 'Yelakki Bananas', kn: 'ಏಲಕ್ಕಿ ಬಾಳೆಹಣ್ಣು' }, unit: '500 g', mrp: 55, sellingPrice: 48, categoryId: 'vegetables' },
    ],
  },
  {
    storeId: 'test_store_bakery',
    ownerUidFallback: 'test_vendor_4',
    ownerEmail: 'store4.test@hylodirect.in',
    ownerName: 'Ameer Bakery',
    ownerPhone: '9845100004',
    name: { en: 'Royal Iyengar Bakery & Snacks', kn: 'ರಾಯಲ್ ಅಯ್ಯಂಗಾರ್ ಬೇಕರಿ' },
    address: 'Main Bazaar, Shiggaon 581205',
    upiId: 'royalbakery.test@upi',
    hasOwnDelivery: false,
    deliveryFee: 0,
    freeDeliveryMinCart: 0,
    minOrderValue: 50,
    pickupPrepMinutes: 12,
    items: [
      { id: 'test_item_bread', name: { en: 'Fresh Milk Bread', kn: 'ಮಿಲ್ಕ್ ಬ್ರೆಡ್' }, unit: '400 g', mrp: 45, sellingPrice: 42, categoryId: 'snacks' },
      { id: 'test_item_rusk', name: { en: 'Crispy Elaichi Rusk', kn: 'ಏಲಕ್ಕಿ ರಸ್ಕ್' }, unit: '250 g', mrp: 60, sellingPrice: 55, categoryId: 'snacks' },
      { id: 'test_item_mixture', name: { en: 'Spicy Kara Mixture', kn: 'ಖಾರ ಮಿಕ್ಸ್‌ಚರ್' }, unit: '250 g', mrp: 75, sellingPrice: 68, categoryId: 'snacks' },
    ],
  },
  {
    storeId: 'test_store_household',
    ownerUidFallback: 'test_vendor_5',
    ownerEmail: 'store5.test@hylodirect.in',
    ownerName: 'Prakash Mart',
    ownerPhone: '9845100005',
    name: { en: 'Shree Home Needs & Beverages', kn: 'ಶ್ರೀ ಹೋಮ್ ನೀಡ್ಸ್ ಮತ್ತು ಪಾನೀಯಗಳು' },
    address: 'Station Road, Shiggaon 581205',
    upiId: 'shreehomeneeds.test@upi',
    hasOwnDelivery: true,
    deliveryFee: 25,
    freeDeliveryMinCart: 349,
    minOrderValue: 99,
    pickupPrepMinutes: 15,
    items: [
      { id: 'test_item_detergent', name: { en: 'Washing Powder', kn: 'ವಾಷಿಂಗ್ ಪೌಡರ್' }, unit: '1 kg', mrp: 135, sellingPrice: 118, categoryId: 'household' },
      { id: 'test_item_dishwash', name: { en: 'Lemon Dishwash Gel', kn: 'ಡಿಶ್‌ವಾಶ್ ಜೆಲ್' }, unit: '500 ml', mrp: 115, sellingPrice: 102, categoryId: 'household' },
      { id: 'test_item_tea', name: { en: 'Assam Dust Tea', kn: 'ಅಸ್ಸಾಂ ಟೀ ಪುಡಿ' }, unit: '250 g', mrp: 140, sellingPrice: 125, categoryId: 'beverages' },
    ],
  },
];

function sanitizeKey(raw?: string): string | undefined {
  if (!raw) return undefined;
  let k = raw.trim();
  if ((k.startsWith('"') && k.endsWith('"')) || (k.startsWith("'") && k.endsWith("'"))) {
    k = k.slice(1, -1);
  }
  return k.replace(/\\n/g, '\n');
}

function getLocalAdminServices() {
  const appName = 'hylodirect-seeder-app';
  const existing = getApps().find((a) => a.name === appName);
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = sanitizeKey(process.env.FIREBASE_PRIVATE_KEY);

  if (!projectId || !clientEmail || !privateKey) {
    return {
      ok: false as const,
      reason: `Missing Firebase Admin env vars on Vercel: projectId=${Boolean(
        projectId
      )}, clientEmail=${Boolean(clientEmail)}, privateKey=${Boolean(privateKey)}`,
    };
  }

  const app =
    existing ||
    initializeApp(
      {
        credential: cert({ projectId, clientEmail, privateKey }),
      },
      appName
    );

  return {
    ok: true as const,
    auth: getAuth(app),
    db: getFirestore(app),
  };
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  let step = 'initialize-admin';
  try {
    console.info('[seed-test-data] request started');
    const svc = getLocalAdminServices();
    if (!svc.ok) {
      console.error('[seed-test-data] Firebase Admin services unavailable:', svc.reason);
      return NextResponse.json({ error: svc.reason }, { status: 400 });
    }

    step = 'verify-session';
    let callerUid = '';
    try {
      const identity = await requireApiIdentity(req);
      requireAdminRole(identity);
      callerUid = identity.uid;
    } catch (e) {
      if (e instanceof ApiAuthenticationError) {
        return NextResponse.json(
          { error: e.message, code: e.code },
          { status: e.status }
        );
      }
      console.error('[seed-test-data] session verification failed:', e);
      return NextResponse.json(
        { error: 'Unable to verify admin session.' },
        { status: 500 }
      );
    }
    console.info('[seed-test-data] caller session verified', { callerUid });

    step = 'parse-body';
    const body = (await req.json().catch(() => ({}))) as { action?: 'seed' | 'wipe' };
    const action = body.action || 'seed';
    console.info(`[seed-test-data] action started: ${action}`);

    if (action === 'wipe') {
      step = 'wipe-test-data';
      const cols = [
        'stores',
        'store_items',
        'orders',
        'promotional_offers',
        'public_promotional_offers',
      ];
      let deletedCount = 0;
      for (const col of cols) {
        const snap = await svc.db.collection(col).where('isTestData', '==', true).get();
        console.info(`[seed-test-data] wipe collection queried: ${col}`, {
          matchingDocuments: snap.size,
        });
        if (!snap.empty) {
          const b = svc.db.batch();
          snap.docs.forEach((d) => {
            b.delete(d.ref);
            deletedCount++;
          });
          await b.commit();
        }
      }
      revalidatePath('/api/v1/catalog/shiggaon');
      console.info('[seed-test-data] wipe completed', {
        deletedCount,
        durationMs: Date.now() - startedAt,
      });
      return NextResponse.json({
        ok: true,
        action: 'wipe',
        deletedCount,
        message: `Removed ${deletedCount} test documents.`,
      });
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const endIso = new Date(now.getTime() + 30 * 86400000).toISOString();
    const deadlineIso = new Date(now.getTime() + 25 * 60000).toISOString();

    step = 'ensure-auth-users';
    console.info('[seed-test-data] ensuring test Auth users', {
      customerCount: TEST_CUSTOMERS.length,
      vendorCount: TEST_STORES.length,
    });
    let authFallbackCount = 0;
    const ensureOne = async (
      email: string,
      password: string,
      displayName: string,
      role: 'customer' | 'vendor',
      fallbackUid: string
    ) => {
      try {
        let rec;
        try {
          rec = await svc.auth.getUserByEmail(email);
        } catch {
          rec = await svc.auth.createUser({
            email,
            password,
            displayName,
            emailVerified: true,
          });
        }
        if (rec.customClaims?.role !== role) {
          await svc.auth.setCustomUserClaims(rec.uid, { role });
        }
        return rec.uid;
      } catch (err) {
        authFallbackCount++;
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String(err.code)
            : 'unknown';
        console.warn('[seed-test-data] Auth user setup failed; using fallback UID', {
          role,
          code,
        });
        return fallbackUid;
      }
    };

    const [customerUids, vendorUids] = await Promise.all([
      Promise.all(
        TEST_CUSTOMERS.map((c) =>
          ensureOne(c.email, TEST_PASSWORD, c.name, 'customer', c.uidFallback)
        )
      ),
      Promise.all(
        TEST_STORES.map((s) =>
          ensureOne(s.ownerEmail, TEST_PASSWORD, s.ownerName, 'vendor', s.ownerUidFallback)
        )
      ),
    ]);
    console.info('[seed-test-data] Auth user setup completed', {
      customerCount: customerUids.length,
      vendorCount: vendorUids.length,
      fallbackCount: authFallbackCount,
    });

    step = 'build-firestore-batch';
    const batch = svc.db.batch();

    batch.set(
      svc.db.collection('cities').doc('shiggaon'),
      {
        id: 'shiggaon',
        name: { en: 'Shiggaon', kn: 'ಶಿಗ್ಗಾಂವ್' },
        pincodes: ['581205'],
        isActive: true,
        isSeeded: true,
        systemDeliveryFee: 25,
        autoCancelMinutes: 25,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    customerUids.forEach((uid, i) => {
      const c = TEST_CUSTOMERS[i];
      batch.set(
        svc.db.collection('users').doc(uid),
        {
          uid,
          email: c.email,
          displayName: c.name,
          name: c.name,
          role: 'customer',
          phone: c.phone,
          pincode: '581205',
          defaultAddress: c.address,
          isTestData: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    });

    let itemCount = 0;
    vendorUids.forEach((uid, i) => {
      const s = TEST_STORES[i];
      batch.set(
        svc.db.collection('users').doc(uid),
        {
          uid,
          email: s.ownerEmail,
          displayName: s.ownerName,
          name: s.ownerName,
          role: 'vendor',
          phone: s.ownerPhone,
          pincode: '581205',
          isTestData: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );

      batch.set(
        svc.db.collection('stores').doc(s.storeId),
        {
          id: s.storeId,
          ownerUid: uid,
          ownerEmail: s.ownerEmail,
          ownerPhone: s.ownerPhone,
          name: s.name,
          address: s.address,
          cityId: 'shiggaon',
          pincodes: ['581205'],
          upiId: s.upiId,
          isApproved: true,
          approvalStatus: 'APPROVED',
          isActive: true,
          isOpen: true,
          isPausedForDues: false,
          hasOwnDelivery: s.hasOwnDelivery,
          deliveryFee: s.deliveryFee,
          freeDeliveryMinCart: s.freeDeliveryMinCart,
          minOrderValue: s.minOrderValue,
          pickupPrepMinutes: s.pickupPrepMinutes,
          isTestData: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );

      s.items.forEach((it) => {
        itemCount++;
        batch.set(
          svc.db.collection('store_items').doc(it.id),
          {
            storeId: s.storeId,
            masterItemId: it.id,
            cityId: 'shiggaon',
            name: it.name,
            unit: it.unit,
            imageUrl: resolveServerProductImage(it.id, '', 'medium'),
            mrp: it.mrp,
            sellingPrice: it.sellingPrice,
            categoryId: it.categoryId,
            isAvailable: true,
            isTestData: true,
            updatedAt: nowIso,
          },
          { merge: true }
        );
      });
    });

    batch.set(
      svc.db.collection('promotional_offers').doc('test_offer_customer_50'),
      {
        campaignName: 'Test Customer ₹50 Off',
        audience: 'customer',
        placements: ['customer_landing_carousel'],
        status: 'live',
        priority: 100,
        displayOrder: 1,
        isFallback: false,
        offerType: 'discount',
        themeColor: '#1E3A8A',
        copy: {
          title: { en: 'Flat ₹50 OFF', kn: 'ಮೊದಲ ಆರ್ಡರ್‌ನಲ್ಲಿ ₹50 ರಿಯಾಯಿತಿ' },
          subtitle: {
            en: 'On orders above ₹100 in Shiggaon',
            kn: 'ಶಿಗ್ಗಾಂವ್‌ನಲ್ಲಿ ₹100 ಮೇಲ್ಪಟ್ಟ ಆರ್ಡರ್‌ಗೆ',
          },
          badge: { en: 'Test Offer', kn: 'ಟೆಸ್ಟ್ ಆಫರ್' },
          ctaLabel: { en: 'Shop Now', kn: 'ಈಗ ಖರೀದಿಸಿ' },
        },
        cta: { destinationType: 'store', destinationValue: 'test_store_kirana' },
        media: { url: '', type: 'image', altText: 'Flat 50 rupees off', aspectRatio: '16:9' },
        coupon: {
          code: 'TEST50',
          discountType: 'flat',
          discountValue: 50,
          minOrderValue: 100,
          maxRedemptions: 100,
          redemptionCount: 0,
          perUserLimit: 3,
          newUserOnly: false,
        },
        targeting: { userSegment: 'all', cityId: 'shiggaon', pincodes: ['581205'], storeOwnerStatuses: [] },
        schedule: { startAt: nowIso, endAt: endIso, timezone: 'Asia/Kolkata' },
        isTestData: true,
        createdBy: callerUid,
        updatedBy: callerUid,
        approvedBy: callerUid,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    batch.set(
      svc.db.collection('public_promotional_offers').doc('test_offer_customer_50'),
      {
        campaignId: 'test_offer_customer_50',
        audience: 'customer',
        placements: ['customer_landing_carousel'],
        status: 'live',
        priority: 100,
        displayOrder: 1,
        isFallback: false,
        themeColor: '#1E3A8A',
        copy: {
          title: { en: 'Flat ₹50 OFF', kn: 'ಮೊದಲ ಆರ್ಡರ್‌ನಲ್ಲಿ ₹50 ರಿಯಾಯಿತಿ' },
          subtitle: {
            en: 'On orders above ₹100 in Shiggaon',
            kn: 'ಶಿಗ್ಗಾಂವ್‌ನಲ್ಲಿ ₹100 ಮೇಲ್ಪಟ್ಟ ಆರ್ಡರ್‌ಗೆ',
          },
          badge: { en: 'Test Offer', kn: 'ಟೆಸ್ಟ್ ಆಫರ್' },
          ctaLabel: { en: 'Shop Now', kn: 'ಈಗ ಖರೀದಿಸಿ' },
        },
        cta: { destinationType: 'store', destinationValue: 'test_store_kirana' },
        media: { url: '', type: 'image', altText: 'Flat 50 rupees off', aspectRatio: '16:9' },
        couponCode: 'TEST50',
        pincodes: ['581205'],
        storeOwnerStatuses: [],
        startAt: nowIso,
        endAt: endIso,
        isTestData: true,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    batch.set(
      svc.db.collection('promotional_offers').doc('test_offer_vendor_zero'),
      {
        campaignName: 'Test Store Owner 0% Commission',
        audience: 'store_owner',
        placements: ['store_owner_landing_carousel', 'store_owner_dashboard_banner'],
        status: 'live',
        priority: 100,
        displayOrder: 1,
        isFallback: false,
        offerType: 'commission_waiver',
        themeColor: '#F59E0B',
        copy: {
          title: { en: '0% Commission for 30 Days', kn: '30 ದಿನಗಳವರೆಗೆ 0% ಕಮಿಷನ್' },
          subtitle: {
            en: 'Grow your Shiggaon shop online with zero platform fees',
            kn: 'ಶಿಗ್ಗಾಂವ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಅಂಗಡಿಯನ್ನು ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ಬೆಳೆಸಿ',
          },
          badge: { en: 'Partner Perk', kn: 'ಪಾರ್ಟ್ನರ್ ಕೊಡುಗೆ' },
          ctaLabel: { en: 'View Dashboard', kn: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ನೋಡಿ' },
        },
        cta: { destinationType: 'route', destinationValue: '/vendor/dashboard' },
        media: { url: '', type: 'image', altText: 'Zero commission for 30 days', aspectRatio: '16:9' },
        coupon: { discountType: 'flat', discountValue: 0, minOrderValue: 0, redemptionCount: 0, perUserLimit: 1, newUserOnly: false },
        targeting: { userSegment: 'all', cityId: 'shiggaon', pincodes: ['581205'], storeOwnerStatuses: [] },
        schedule: { startAt: nowIso, endAt: endIso, timezone: 'Asia/Kolkata' },
        isTestData: true,
        createdBy: callerUid,
        updatedBy: callerUid,
        approvedBy: callerUid,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    batch.set(
      svc.db.collection('public_promotional_offers').doc('test_offer_vendor_zero'),
      {
        campaignId: 'test_offer_vendor_zero',
        audience: 'store_owner',
        placements: ['store_owner_landing_carousel', 'store_owner_dashboard_banner'],
        status: 'live',
        priority: 100,
        displayOrder: 1,
        isFallback: false,
        themeColor: '#F59E0B',
        copy: {
          title: { en: '0% Commission for 30 Days', kn: '30 ದಿನಗಳವರೆಗೆ 0% ಕಮಿಷನ್' },
          subtitle: {
            en: 'Grow your Shiggaon shop online with zero platform fees',
            kn: 'ಶಿಗ್ಗಾಂವ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಅಂಗಡಿಯನ್ನು ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ಬೆಳೆಸಿ',
          },
          badge: { en: 'Partner Perk', kn: 'ಪಾರ್ಟ್ನರ್ ಕೊಡುಗೆ' },
          ctaLabel: { en: 'View Dashboard', kn: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ನೋಡಿ' },
        },
        cta: { destinationType: 'route', destinationValue: '/vendor/dashboard' },
        media: { url: '', type: 'image', altText: 'Zero commission for 30 days', aspectRatio: '16:9' },
        couponCode: null,
        pincodes: ['581205'],
        storeOwnerStatuses: [],
        startAt: nowIso,
        endAt: endIso,
        isTestData: true,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    batch.set(
      svc.db.collection('orders').doc('test_order_shiggaon_1'),
      {
        id: 'test_order_shiggaon_1',
        customerUid: customerUids[0],
        customerEmail: TEST_CUSTOMERS[0].email,
        customerName: TEST_CUSTOMERS[0].name,
        customerPhone: TEST_CUSTOMERS[0].phone,
        deliveryAddress: TEST_CUSTOMERS[0].address,
        pincode: '581205',
        storeId: TEST_STORES[0].storeId,
        storeOwnerUid: vendorUids[0],
        storeName: TEST_STORES[0].name,
        storeUpiId: TEST_STORES[0].upiId,
        cityId: 'shiggaon',
        fulfillmentMode: 'STORE_DELIVERY',
        items: [
          {
            storeItemId: 'test_item_toor_dal',
            masterItemId: 'test_item_toor_dal',
            name: { en: 'Toor Dal (Premium)', kn: 'ತೊಗರಿ ಬೇಳೆ' },
            unit: '1 kg',
            qty: 1,
            unitPrice: 158,
            lineTotal: 158,
          },
        ],
        itemsSubtotal: 158,
        deliveryFee: 20,
        deliveryFeeOwner: 'STORE',
        couponCode: 'TEST50',
        discountAmount: 50,
        grandTotal: 128,
        status: 'PENDING_ACCEPTANCE',
        paymentStatus: 'PENDING_STORE_ACCEPTANCE',
        acceptDeadlineAt: deadlineIso,
        autoCancelMinutes: 25,
        pickupCode: null,
        isLockedForEdit: false,
        isLockedForCancel: false,
        isTestData: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    step = 'commit-firestore-batch';
    const writeCount = 1 + customerUids.length + vendorUids.length * 2 + itemCount + 5;
    console.info('[seed-test-data] committing Firestore batch', {
      writeCount,
      itemCount,
    });
    await batch.commit();
    revalidatePath('/api/v1/catalog/shiggaon');
    console.info('[seed-test-data] seed completed', {
      writeCount,
      itemCount,
      durationMs: Date.now() - startedAt,
    });

    return NextResponse.json({
      ok: true,
      action: 'seed',
      summary: `Seeded 5 customers (customer1..5.test@hylodirect.in), 5 stores (store1..5.test@hylodirect.in), ${itemCount} items, 2 offers & 1 order. Password: ${TEST_PASSWORD}`,
    });
  } catch (err) {
    console.error(`[seed-test-data] failed at step=${step}`, {
      durationMs: Date.now() - startedAt,
      error: err,
    });
    return NextResponse.json(
      {
        error: `[${step}] ${err instanceof Error ? err.message : String(err)}`,
      },
      { status: 500 }
    );
  }
}
