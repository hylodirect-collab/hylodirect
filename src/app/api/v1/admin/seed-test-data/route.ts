import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase/admin';

export const dynamic = 'force-dynamic';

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

async function ensureAuthUserSafe(params: {
  email: string;
  password: string;
  displayName: string;
  role: 'customer' | 'vendor';
  uidFallback: string;
}): Promise<{ uid: string; authCreated: boolean }> {
  try {
    let userRecord;
    try {
      userRecord = await adminAuth.getUserByEmail(params.email);
    } catch {
      userRecord = await adminAuth.createUser({
        email: params.email,
        password: params.password,
        displayName: params.displayName,
        emailVerified: true,
      });
    }
    if (userRecord.customClaims?.role !== params.role) {
      await adminAuth.setCustomUserClaims(userRecord.uid, { role: params.role });
    }
    return { uid: userRecord.uid, authCreated: true };
  } catch (err) {
    console.warn(`[seed] Auth fallback for ${params.email}:`, err);
    return { uid: params.uidFallback, authCreated: false };
  }
}

export async function POST(req: NextRequest) {
  let step = 'init';
  try {
    step = 'check-env';
    const missingEnv = ['FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY'].filter((k) => !process.env[k]);
    if (missingEnv.length > 0) {
      return NextResponse.json({ error: `Missing Vercel env vars: ${missingEnv.join(', ')}` }, { status: 500 });
    }
    step = 'verify-token';
    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized: missing Bearer token.' }, { status: 401 });
    }
    const idToken = authHeader.split('Bearer ')[1];
    await adminAuth.verifyIdToken(idToken);

    step = 'parse-body';
    const body = (await req.json().catch(() => ({}))) as { action?: 'seed' | 'wipe' };
    const action = body.action || 'seed';

    if (action === 'wipe') {
      step = 'wipe';
      const collectionsToClean = [
        'stores',
        'store_items',
        'orders',
        'promotional_offers',
        'public_promotional_offers',
      ];
      let deletedCount = 0;
      for (const colName of collectionsToClean) {
        const snap = await adminDb
          .collection(colName)
          .where('isTestData', '==', true)
          .get();
        if (!snap.empty) {
          const batch = adminDb.batch();
          snap.docs.forEach((d) => {
            batch.delete(d.ref);
            deletedCount++;
          });
          await batch.commit();
        }
      }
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
    const [customerAuths, vendorAuths] = await Promise.all([
      Promise.all(
        TEST_CUSTOMERS.map((c) =>
          ensureAuthUserSafe({
            email: c.email,
            password: TEST_PASSWORD,
            displayName: c.name,
            role: 'customer',
            uidFallback: c.uidFallback,
          })
        )
      ),
      Promise.all(
        TEST_STORES.map((s) =>
          ensureAuthUserSafe({
            email: s.ownerEmail,
            password: TEST_PASSWORD,
            displayName: s.ownerName,
            role: 'vendor',
            uidFallback: s.ownerUidFallback,
          })
        )
      ),
    ]);

    step = 'build-firestore-batch';
    const batch = adminDb.batch();

    batch.set(
      adminDb.collection('cities').doc('shiggaon'),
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

    customerAuths.forEach((a, idx) => {
      const c = TEST_CUSTOMERS[idx];
      batch.set(
        adminDb.collection('users').doc(a.uid),
        {
          uid: a.uid,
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

    let totalItems = 0;
    vendorAuths.forEach((a, idx) => {
      const s = TEST_STORES[idx];
      batch.set(
        adminDb.collection('users').doc(a.uid),
        {
          uid: a.uid,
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
        adminDb.collection('stores').doc(s.storeId),
        {
          id: s.storeId,
          ownerUid: a.uid,
          ownerEmail: s.ownerEmail,
          ownerPhone: s.ownerPhone,
          name: s.name,
          address: s.address,
          cityId: 'shiggaon',
          pincodes: ['581205'],
          upiId: s.upiId,
          isApproved: true,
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

      s.items.forEach((item) => {
        totalItems++;
        batch.set(
          adminDb.collection('store_items').doc(item.id),
          {
            storeId: s.storeId,
            masterItemId: item.id,
            cityId: 'shiggaon',
            name: item.name,
            unit: item.unit,
            mrp: item.mrp,
            sellingPrice: item.sellingPrice,
            categoryId: item.categoryId,
            isAvailable: true,
            isTestData: true,
            updatedAt: nowIso,
          },
          { merge: true }
        );
      });
    });

    const customerOfferId = 'test_offer_customer_50';
    batch.set(
      adminDb.collection('promotional_offers').doc(customerOfferId),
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
        createdBy: 'seed-api',
        updatedBy: 'seed-api',
        approvedBy: 'seed-api',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    batch.set(
      adminDb.collection('public_promotional_offers').doc(customerOfferId),
      {
        campaignId: customerOfferId,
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

    const vendorOfferId = 'test_offer_vendor_zero';
    batch.set(
      adminDb.collection('promotional_offers').doc(vendorOfferId),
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
        createdBy: 'seed-api',
        updatedBy: 'seed-api',
        approvedBy: 'seed-api',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    batch.set(
      adminDb.collection('public_promotional_offers').doc(vendorOfferId),
      {
        campaignId: vendorOfferId,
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

    const orderId = 'test_order_shiggaon_1';
    batch.set(
      adminDb.collection('orders').doc(orderId),
      {
        id: orderId,
        customerUid: customerAuths[0].uid,
        customerEmail: TEST_CUSTOMERS[0].email,
        customerName: TEST_CUSTOMERS[0].name,
        customerPhone: TEST_CUSTOMERS[0].phone,
        deliveryAddress: TEST_CUSTOMERS[0].address,
        pincode: '581205',
        storeId: TEST_STORES[0].storeId,
        storeOwnerUid: vendorAuths[0].uid,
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
    await batch.commit();

    return NextResponse.json({
      ok: true,
      action: 'seed',
      summary: `Seeded 5 customers (customer1..5.test@hylodirect.in), 5 stores (store1..5.test@hylodirect.in), ${totalItems} items, 2 offers & 1 order. Password: ${TEST_PASSWORD}`,
    });
  } catch (error) {
    console.error(`[seed-test-data] failed at step=${step}:`, error);
    return NextResponse.json(
      {
        error: `[${step}] ${error instanceof Error ? error.message : String(error)}`,
      },
      { status: 500 }
    );
  }
}
