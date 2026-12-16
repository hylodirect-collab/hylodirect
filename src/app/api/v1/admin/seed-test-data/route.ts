import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase/admin';

const TEST_CUSTOMER_EMAIL = 'customer.test@hylodirect.in';
const TEST_VENDOR_EMAIL = 'store.test@hylodirect.in';
const TEST_PASSWORD = 'Test@1234';

async function ensureAuthUser(params: {
  email: string;
  password: string;
  displayName: string;
  role: 'customer' | 'vendor';
}) {
  let userRecord;
  try {
    userRecord = await adminAuth.getUserByEmail(params.email);
    await adminAuth.updateUser(userRecord.uid, {
      password: params.password,
      displayName: params.displayName,
    });
  } catch {
    userRecord = await adminAuth.createUser({
      email: params.email,
      password: params.password,
      displayName: params.displayName,
      emailVerified: true,
    });
  }
  await adminAuth.setCustomUserClaims(userRecord.uid, { role: params.role });
  return userRecord;
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const idToken = authHeader.split('Bearer ')[1];
    await adminAuth.verifyIdToken(idToken);

    const body = (await req.json().catch(() => ({}))) as { action?: 'seed' | 'wipe' };
    const action = body.action || 'seed';

    if (action === 'wipe') {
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
        const batch = adminDb.batch();
        snap.docs.forEach((d) => {
          batch.delete(d.ref);
          deletedCount++;
        });
        if (!snap.empty) await batch.commit();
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

    // 1. Ensure Test Customer & Test Store Owner in Firebase Auth + Firestore users
    const customerUser = await ensureAuthUser({
      email: TEST_CUSTOMER_EMAIL,
      password: TEST_PASSWORD,
      displayName: 'Ravi Patil (Test Customer)',
      role: 'customer',
    });

    const vendorUser = await ensureAuthUser({
      email: TEST_VENDOR_EMAIL,
      password: TEST_PASSWORD,
      displayName: 'Basavaraj Kirana (Test Store)',
      role: 'vendor',
    });

    await adminDb.collection('users').doc(customerUser.uid).set(
      {
        uid: customerUser.uid,
        email: TEST_CUSTOMER_EMAIL,
        displayName: 'Ravi Patil',
        name: 'Ravi Patil',
        role: 'customer',
        phone: '9845000001',
        pincode: '581205',
        defaultAddress: 'Basaveshwar Nagar, 2nd Cross, Shiggaon',
        isTestData: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    await adminDb.collection('users').doc(vendorUser.uid).set(
      {
        uid: vendorUser.uid,
        email: TEST_VENDOR_EMAIL,
        displayName: 'Basavaraj Kirana',
        name: 'Basavaraj Kirana',
        role: 'vendor',
        phone: '9845000002',
        pincode: '581205',
        isTestData: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    // 2. Ensure Shiggaon city config exists
    await adminDb.collection('cities').doc('shiggaon').set(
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

    // 3. Seed Test Store
    const storeId = 'test_store_shiggaon_1';
    await adminDb.collection('stores').doc(storeId).set(
      {
        id: storeId,
        ownerUid: vendorUser.uid,
        ownerEmail: TEST_VENDOR_EMAIL,
        ownerPhone: '9845000002',
        name: {
          en: 'Siddheshwar Test Kirana',
          kn: 'ಸಿದ್ದೇಶ್ವರ ಟೆಸ್ಟ್ ಕಿರಾಣಿ',
        },
        address: 'Market Road, Shiggaon 581205',
        cityId: 'shiggaon',
        pincodes: ['581205'],
        upiId: 'siddheshwar.test@upi',
        isApproved: true,
        isOpen: true,
        isPausedForDues: false,
        hasOwnDelivery: true,
        deliveryFee: 20,
        freeDeliveryMinCart: 299,
        minOrderValue: 99,
        pickupPrepMinutes: 15,
        isTestData: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    // 4. Seed 5 Bilingual Test Store Items
    const testItems = [
      {
        id: 'test_item_toor_dal',
        name: { en: 'Toor Dal (Premium)', kn: 'ತೊಗರಿ ಬೇಳೆ' },
        unit: '1 kg',
        mrp: 175,
        sellingPrice: 158,
        categoryId: 'groceries',
      },
      {
        id: 'test_item_sona_rice',
        name: { en: 'Sona Masoori Rice', kn: 'ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ' },
        unit: '5 kg',
        mrp: 340,
        sellingPrice: 310,
        categoryId: 'groceries',
      },
      {
        id: 'test_item_nandini_milk',
        name: { en: 'Nandini Toned Milk', kn: 'ನಂದಿನಿ ಹಾಲು' },
        unit: '500 ml',
        mrp: 24,
        sellingPrice: 24,
        categoryId: 'dairy',
      },
      {
        id: 'test_item_sunflower_oil',
        name: { en: 'Refined Sunflower Oil', kn: 'ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ' },
        unit: '1 L',
        mrp: 145,
        sellingPrice: 132,
        categoryId: 'groceries',
      },
      {
        id: 'test_item_sugar',
        name: { en: 'Fine Crystal Sugar', kn: 'ಸಕ್ಕರೆ' },
        unit: '1 kg',
        mrp: 48,
        sellingPrice: 44,
        categoryId: 'groceries',
      },
    ];

    const batch = adminDb.batch();
    for (const item of testItems) {
      batch.set(
        adminDb.collection('store_items').doc(item.id),
        {
          storeId,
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
    }

    // 5. Seed 2 Live Promotional Offers (1 Customer + 1 Store Owner)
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
        cta: { destinationType: 'store', destinationValue: storeId },
        media: { url: '', type: 'image', altText: 'Flat 50 rupees off test offer', aspectRatio: '16:9' },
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
        targeting: {
          userSegment: 'all',
          cityId: 'shiggaon',
          pincodes: ['581205'],
          storeOwnerStatuses: [],
        },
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
        cta: { destinationType: 'store', destinationValue: storeId },
        media: { url: '', type: 'image', altText: 'Flat 50 rupees off test offer', aspectRatio: '16:9' },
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
            en: 'Grow your Shiggaon kirana online with zero platform fees',
            kn: 'ಶಿಗ್ಗಾಂವ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಅಂಗಡಿಯನ್ನು ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ಬೆಳೆಸಿ',
          },
          badge: { en: 'Partner Perk', kn: 'ಪಾರ್ಟ್ನರ್ ಕೊಡುಗೆ' },
          ctaLabel: { en: 'View Dashboard', kn: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ನೋಡಿ' },
        },
        cta: { destinationType: 'route', destinationValue: '/vendor/dashboard' },
        media: { url: '', type: 'image', altText: 'Zero commission for 30 days', aspectRatio: '16:9' },
        coupon: {
          discountType: 'flat',
          discountValue: 0,
          minOrderValue: 0,
          redemptionCount: 0,
          perUserLimit: 1,
          newUserOnly: false,
        },
        targeting: {
          userSegment: 'all',
          cityId: 'shiggaon',
          pincodes: ['581205'],
          storeOwnerStatuses: [],
        },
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
            en: 'Grow your Shiggaon kirana online with zero platform fees',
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

    // 6. Seed 1 Sample Pending Order so VendorOrdersQueue is testable immediately
    const orderId = 'test_order_shiggaon_1';
    batch.set(
      adminDb.collection('orders').doc(orderId),
      {
        id: orderId,
        customerUid: customerUser.uid,
        customerEmail: TEST_CUSTOMER_EMAIL,
        customerName: 'Ravi Patil',
        customerPhone: '9845000001',
        deliveryAddress: 'Basaveshwar Nagar, 2nd Cross, Shiggaon',
        pincode: '581205',
        storeId,
        storeOwnerUid: vendorUser.uid,
        storeName: { en: 'Siddheshwar Test Kirana', kn: 'ಸಿದ್ದೇಶ್ವರ ಟೆಸ್ಟ್ ಕಿರಾಣಿ' },
        storeUpiId: 'siddheshwar.test@upi',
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
          {
            storeItemId: 'test_item_nandini_milk',
            masterItemId: 'test_item_nandini_milk',
            name: { en: 'Nandini Toned Milk', kn: 'ನಂದಿನಿ ಹಾಲು' },
            unit: '500 ml',
            qty: 2,
            unitPrice: 24,
            lineTotal: 48,
          },
        ],
        itemsSubtotal: 206,
        deliveryFee: 20,
        deliveryFeeOwner: 'STORE',
        couponCode: 'TEST50',
        discountAmount: 50,
        grandTotal: 176,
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

    await batch.commit();

    return NextResponse.json({
      ok: true,
      action: 'seed',
      credentials: {
        customer: { email: TEST_CUSTOMER_EMAIL, password: TEST_PASSWORD },
        storeOwner: { email: TEST_VENDOR_EMAIL, password: TEST_PASSWORD },
      },
      seeded: {
        storeId,
        itemsCount: testItems.length,
        offers: [customerOfferId, vendorOfferId],
        sampleOrderId: orderId,
      },
    });
  } catch (error) {
    console.error('[seed-test-data] error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Seeding failed.' },
      { status: 500 }
    );
  }
}
