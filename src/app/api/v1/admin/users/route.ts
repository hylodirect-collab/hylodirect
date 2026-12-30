import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { getCallerAdminPermissions, requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { resolveAdminSubRole } from '@/lib/auth/promo-rbac';
import { pickPrimaryRole, sortRoles } from '@/lib/auth/rbac';
import {
  CACHE_TAGS,
  cityCatalogTag,
  clampPageSize,
  queryCollectionCursorPage,
  revalidateCacheTags,
} from '@/lib/cache/firestore-cache.server';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { sanitizeSafeText } from '@/lib/store/theme-guardrails';
import type { UserRole } from '@/types/domain';
import type { AdminSubRole } from '@/types/promotional-offers';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeE164Phone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (raw.trim().startsWith('+') && digits.length >= 10 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

function failure(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  console.error('[admin/users] error:', error);
  return NextResponse.json({ error: 'Could not manage user accounts.' }, { status: 500 });
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);

    const caller = await getCallerAdminPermissions(identity);
    const sp = req.nextUrl.searchParams;
    const limit = clampPageSize(sp.get('limit'), 20, 5, 40);
    const cursor = sp.get('cursor')?.trim() || null;
    const roleFilter = (sp.get('role') || 'all').trim().toLowerCase();

    let baseQuery: FirebaseFirestore.Query<FirebaseFirestore.DocumentData> =
      adminDb.collection('users');
    let useDocOrder = true;
    if (roleFilter === 'flagged') {
      baseQuery = baseQuery.where('isFlagged', '==', true);
      useDocOrder = false;
    } else if (roleFilter === 'customer' || roleFilter === 'vendor' || roleFilter === 'admin') {
      baseQuery = baseQuery.where('role', '==', roleFilter);
      useDocOrder = false;
    }

    const [page, roleAggs] = await Promise.all([
      queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
        collectionName: 'users',
        baseQuery,
        pageSize: limit,
        cursor,
        useDocumentIdOrder: useDocOrder,
      }),
      !cursor
        ? Promise.all([
            adminDb.collection('users').count().get(),
            adminDb.collection('users').where('role', '==', 'customer').count().get(),
            adminDb.collection('users').where('role', '==', 'vendor').count().get(),
            adminDb.collection('users').where('role', '==', 'admin').count().get(),
            adminDb.collection('users').where('isFlagged', '==', true).count().get(),
          ])
        : Promise.resolve(null),
    ]);

    const seenByUid = new Map<string, Record<string, unknown> & { id: string }>();
    for (const u of page.items) {
      if (u.isDeleted === true) continue;
      if (roleFilter === 'subadmin') {
        const sub = String(u.adminRole || '');
        if (!(u.role === 'admin' && Boolean(sub) && sub !== 'super_admin')) continue;
      }
      if (!seenByUid.has(u.id)) {
        seenByUid.set(u.id, u);
      }
    }
    const items = Array.from(seenByUid.values());

    const summaryCounts = roleAggs
      ? {
          total: Number(roleAggs[0].data().count || 0),
          customers: Number(roleAggs[1].data().count || 0),
          vendors: Number(roleAggs[2].data().count || 0),
          admins: Number(roleAggs[3].data().count || 0),
          flagged: Number(roleAggs[4].data().count || 0),
        }
      : undefined;

    return NextResponse.json({
      items,
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
      summaryCounts,
      callerSubRole: caller.subRole,
      callerPermissions: caller.permissions,
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    const callerSubRole = await requireAdminModulePermission(
      identity,
      'canManageUsers',
      'Only Super Admin can provision new user, store owner, or sub-admin accounts.'
    );

    const body = (await req.json()) as Record<string, unknown>;
    const accountType =
      body.accountType === 'vendor' || body.accountType === 'subadmin'
        ? body.accountType
        : 'customer';

    const name = sanitizeSafeText(body.name, 80);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const phoneInput = typeof body.phone === 'string' ? body.phone.trim() : '';
    const e164Phone = phoneInput ? normalizeE164Phone(phoneInput) : null;
    const cityId = sanitizeSafeText(body.cityId, 40).toLowerCase();
    const initialFlagged = body.initialStatus === 'flagged';

    if (accountType === 'vendor' && !cityId) {
      return NextResponse.json({ error: 'Town / city ID is required for store owners.' }, { status: 400 });
    }

    if (name.length < 2) {
      return NextResponse.json({ error: 'Name must be at least 2 characters.' }, { status: 400 });
    }
    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
    }
    if (phoneInput && !e164Phone) {
      return NextResponse.json(
        { error: 'Enter a valid 10-digit Indian mobile number (or E.164 format).' },
        { status: 400 }
      );
    }

    // Duplicate email / phone guard before Auth creation
    const existingEmailUser = await adminAuth.getUserByEmail(email).catch(() => null);
    if (existingEmailUser) {
      return NextResponse.json(
        { error: `An account with email "${email}" already exists.` },
        { status: 409 }
      );
    }
    if (e164Phone) {
      const existingPhoneUser = await adminAuth.getUserByPhoneNumber(e164Phone).catch(() => null);
      if (existingPhoneUser) {
        return NextResponse.json(
          { error: `An account with phone "${e164Phone}" already exists.` },
          { status: 409 }
        );
      }
    }

    let roles: UserRole[] = ['customer'];
    let adminRole: AdminSubRole | undefined;
    let approvalStatus: 'APPROVED' | 'PENDING_APPROVAL' = 'APPROVED';

    if (accountType === 'vendor') {
      roles = sortRoles(['vendor', 'customer']);
      approvalStatus = body.autoApproveStore === false ? 'PENDING_APPROVAL' : 'APPROVED';
    } else if (accountType === 'subadmin') {
      const requestedSub = resolveAdminSubRole('admin', typeof body.adminRole === 'string' ? body.adminRole : null);
      if (requestedSub === 'super_admin' && callerSubRole !== 'super_admin') {
        return NextResponse.json(
          { error: 'Only an existing Super Admin can create another Super Admin.' },
          { status: 403 }
        );
      }
      roles = sortRoles(['admin']);
      adminRole = requestedSub;
      approvalStatus = 'APPROVED';
    }

    const primaryRole = pickPrimaryRole(roles);
    const createdAuth = await adminAuth.createUser({
      email,
      emailVerified: true,
      displayName: name,
      ...(e164Phone ? { phoneNumber: e164Phone } : {}),
    });

    await adminAuth.setCustomUserClaims(createdAuth.uid, {
      role: primaryRole,
      roles,
      ...(adminRole ? { adminRole, isAdmin: true, permVersion: 1 } : {}),
      approvalStatus,
    });

    const nowIso = new Date().toISOString();
    const userDoc: Record<string, unknown> = {
      uid: createdAuth.uid,
      name,
      displayName: name,
      email,
      phone: e164Phone || '',
      cityId,
      role: primaryRole,
      roles,
      ...(adminRole
        ? {
            adminRole,
            adminStatus: 'active',
            assignedTownIds: 'all',
            permissionOverrides: {},
            permVersion: 1,
          }
        : {}),
      approvalStatus,
      isFlagged: initialFlagged,
      ...(initialFlagged ? { flagReason: 'Flagged on provisioning' } : {}),
      provisionedBy: identity.email || identity.uid,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const batch = adminDb.batch();
    batch.set(adminDb.collection('users').doc(createdAuth.uid), userDoc);

    let createdStoreId: string | null = null;
    if (accountType === 'vendor') {
      const storeNameEn = sanitizeSafeText(body.storeNameEn, 80) || `${name}'s Store`;
      const storeNameKn = sanitizeSafeText(body.storeNameKn, 80) || storeNameEn;
      const storeCategory = sanitizeSafeText(body.storeCategory, 60) || 'Grocery & Kirana';
      const addressLine = sanitizeSafeText(body.addressLine, 140);
      const rawPin = typeof body.pincode === 'string' ? body.pincode.replace(/\D/g, '').slice(0, 6) : '';
      const upiId = sanitizeSafeText(body.upiId, 80);
      const isApproved = body.autoApproveStore !== false;
      createdStoreId = createdAuth.uid;

      batch.set(adminDb.collection('stores').doc(createdAuth.uid), {
        id: createdAuth.uid,
        ownerUid: createdAuth.uid,
        ownerEmail: email,
        name: { en: storeNameEn, kn: storeNameKn },
        storeCategory,
        phone: e164Phone || '',
        upiId,
        cityId,
        pincodes: rawPin ? [rawPin] : [],
        isOpen: true,
        isActive: true,
        isApproved,
        approvalStatus: isApproved ? 'APPROVED' : 'PENDING_REVIEW',
        closedNote: '',
        hasOwnDelivery: true,
        deliveryFee: 20,
        freeDeliveryMinCart: 249,
        minOrderValue: 75,
        selfPickupEnabled: true,
        pickupPrepMinutes: 15,
        systemDeliveryEnabled: true,
        isPausedForDues: false,
        duesBalance: 0,
        searchBoostWeight: 1,
        place: {
          addressLine,
          landmark: '',
          googlePlaceId: null,
          googleMapsUrl: null,
          location: null,
          openingHours: '08:00 AM - 09:00 PM',
        },
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    batch.set(adminDb.collection('admin_role_audit_logs').doc(), {
      actorUid: identity.uid,
      actorEmail: identity.email || '',
      action: 'PROVISION_USER',
      accountType,
      targetUid: createdAuth.uid,
      targetEmail: email,
      nextRoles: roles,
      ...(adminRole ? { adminRole } : {}),
      ...(createdStoreId ? { storeId: createdStoreId } : {}),
      createdAt: nowIso,
    });

    await batch.commit();

    revalidateCacheTags([
      CACHE_TAGS.ADMIN_OVERVIEW,
      ...(createdStoreId
        ? [CACHE_TAGS.STORES, CACHE_TAGS.CITY_CATALOG, ...(cityId ? [cityCatalogTag(cityId)] : [])]
        : []),
    ]);

    return NextResponse.json(
      {
        user: { id: createdAuth.uid, ...userDoc },
        storeId: createdStoreId,
        message:
          accountType === 'vendor'
            ? `Store Owner "${name}" & store profile created.`
            : accountType === 'subadmin'
              ? `Sub-Admin "${name}" (${adminRole}) provisioned.`
              : `Customer "${name}" created.`,
      },
      { status: 201 }
    );
  } catch (error) {
    return failure(error);
  }
}
