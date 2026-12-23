import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { getCallerAdminPermissions, requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  CACHE_TAGS,
  clampPageSize,
  getCachedCategories,
  queryCollectionCursorPage,
  revalidateCacheTags,
} from '@/lib/cache/firestore-cache.server';
import {
  getLinkedRecordsInfo,
  permanentlyDeleteFromTrash,
  restoreFromTrash,
  type TrashRecord,
} from '@/lib/trash/soft-delete.server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);

    const statusParam = req.nextUrl.searchParams.get('status') || 'IN_TRASH';
    const typeParam = req.nextUrl.searchParams.get('entityType') || 'all';
    const pageSize = clampPageSize(req.nextUrl.searchParams.get('limit'), 30, 10, 50);
    const cursor = req.nextUrl.searchParams.get('cursor')?.trim() || null;

    let trashQuery: FirebaseFirestore.Query = adminDb.collection('admin_trash');
    if (statusParam !== 'ALL') {
      trashQuery = trashQuery.where('status', '==', statusParam);
    }
    if (typeParam !== 'all') {
      trashQuery = trashQuery.where('entityType', '==', typeParam);
    }

    const [{ permissions }, trashPage, cachedCategories] = await Promise.all([
      getCallerAdminPermissions(identity),
      queryCollectionCursorPage<TrashRecord>({
        collectionName: 'admin_trash',
        baseQuery: trashQuery,
        pageSize,
        cursor,
        useDocumentIdOrder: statusParam === 'ALL' && typeParam === 'all',
      }),
      getCachedCategories(false),
    ]);

    const items = [...trashPage.items].sort((a, b) =>
      String(b.deletedAt || '').localeCompare(String(a.deletedAt || ''))
    );

    const activeCategories = cachedCategories.map((c) => ({
      id: c.id,
      name: c.name?.en || c.id,
    }));

    return NextResponse.json({
      items,
      nextCursor: trashPage.nextCursor,
      hasMore: trashPage.hasMore,
      activeCategories,
      permissions: {
        canRestoreTrash: permissions.canRestoreTrash,
        canPermanentDeleteTrash: permissions.canPermanentDeleteTrash,
      },
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/trash GET] error:', error);
    return NextResponse.json({ error: 'Could not load Trash / Recycle Bin.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canRestoreTrash',
      'Your admin role does not have permission to restore Trash items.'
    );

    const body = (await req.json()) as {
      action?: 'restore' | 'bulk_restore' | 'purge_expired' | 'preview';
      trashId?: string;
      trashIds?: string[];
      collisionResolution?: 'overwrite' | 'rename' | 'merge';
      newSlug?: string;
      newNameEn?: string;
    };

    if (body.action === 'preview' && body.trashId) {
      const snap = await adminDb.collection('admin_trash').doc(body.trashId).get();
      if (!snap.exists) {
        return NextResponse.json({ error: 'Trash item not found.' }, { status: 404 });
      }
      const rec = snap.data() as TrashRecord;
      const linked = await getLinkedRecordsInfo(rec.entityType, rec.entityId, rec.snapshot);
      return NextResponse.json({ item: rec, linked });
    }

    if (body.action === 'purge_expired') {
      await requireAdminModulePermission(
        identity,
        'canPermanentDeleteTrash',
        'Only Super Admin can purge expired Trash items.'
      );
      const nowIso = new Date().toISOString();
      const snap = await adminDb
        .collection('admin_trash')
        .where('status', '==', 'IN_TRASH')
        .limit(50)
        .get();
      const expired = snap.docs.filter((d) => {
        const purgeAt = String(d.get('purgeAt') || '');
        return Boolean(purgeAt) && purgeAt <= nowIso;
      });
      let purgedCount = 0;
      const skippedLinked: string[] = [];
      for (const docSnap of expired) {
        try {
          await permanentlyDeleteFromTrash({
            trashId: docSnap.id,
            actorUid: identity.uid,
            actorEmail: identity.email || '',
          });
          purgedCount++;
        } catch (err) {
          if (err instanceof Error && err.message.startsWith('LINKED_RECORDS_EXIST:')) {
            skippedLinked.push(String(docSnap.get('name') || docSnap.id));
          }
        }
      }
      return NextResponse.json({ ok: true, purgedCount, skippedLinked });
    }

    const targets =
      body.action === 'bulk_restore' && Array.isArray(body.trashIds)
        ? body.trashIds.filter((x): x is string => typeof x === 'string' && !x.includes('/'))
        : typeof body.trashId === 'string' && body.trashId && !body.trashId.includes('/')
          ? [body.trashId]
          : [];

    if (targets.length === 0 || targets.length > 50) {
      return NextResponse.json({ error: 'Select between 1 and 50 items to restore.' }, { status: 400 });
    }

    const restored: Array<{ restoredId: string; entityType: string; name: string; linkedCount: number }> = [];
    const collisions: Array<{ trashId: string; conflictId: string; conflictName: string }> = [];

    for (const trashId of targets) {
      try {
        const res = await restoreFromTrash({
          trashId,
          actorUid: identity.uid,
          actorEmail: identity.email || '',
          collisionResolution: targets.length === 1 ? body.collisionResolution : undefined,
          newSlug: body.newSlug,
          newNameEn: body.newNameEn,
        });
        restored.push(res);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.startsWith('RESTORE_COLLISION:')) {
          const [, conflictId = '', conflictName = ''] = msg.split(':');
          if (targets.length === 1) {
            return NextResponse.json(
              {
                error: `An active record "${conflictName}" already exists (${conflictId}). Choose how to resolve this collision.`,
                code: 'RESTORE_COLLISION',
                conflictId,
                conflictName,
              },
              { status: 409 }
            );
          }
          collisions.push({ trashId, conflictId, conflictName });
        } else if (msg === 'TRASH_ITEM_NOT_FOUND') {
          if (targets.length === 1) {
            return NextResponse.json({ error: 'Trash item not found.' }, { status: 404 });
          }
        } else {
          throw err;
        }
      }
    }

    revalidateCacheTags([
      CACHE_TAGS.CATEGORIES,
      CACHE_TAGS.MASTER_ITEMS,
      CACHE_TAGS.STORES,
      CACHE_TAGS.STORE_ITEMS,
      CACHE_TAGS.CITY_CATALOG,
      CACHE_TAGS.ADMIN_OVERVIEW,
    ]);
    return NextResponse.json({ ok: true, restored, collisions });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/trash POST] error:', error);
    return NextResponse.json({ error: 'Could not restore Trash item(s).' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canPermanentDeleteTrash',
      'Permanent deletion from Trash is restricted to Super Admin.'
    );

    const body = (await req.json().catch(() => ({}))) as {
      trashId?: string;
      trashIds?: string[];
      reassignCategoryId?: string;
      forceDeleteWithLinks?: boolean;
      confirmationText?: string;
    };

    const targets = Array.isArray(body.trashIds)
      ? body.trashIds.filter((x): x is string => typeof x === 'string' && !x.includes('/'))
      : typeof body.trashId === 'string' && body.trashId && !body.trashId.includes('/')
        ? [body.trashId]
        : [];

    if (targets.length === 0 || targets.length > 50) {
      return NextResponse.json({ error: 'Provide between 1 and 50 Trash items.' }, { status: 400 });
    }

    const rawConfirmation = typeof body.confirmationText === 'string' ? body.confirmationText.trim() : '';
    if (!rawConfirmation) {
      return NextResponse.json(
        { error: 'Explicit confirmation text is required for permanent deletion.' },
        { status: 400 }
      );
    }

    if (targets.length === 1 && !Array.isArray(body.trashIds)) {
      const targetSnap = await adminDb.collection('admin_trash').doc(targets[0]).get();
      if (!targetSnap.exists) {
        return NextResponse.json({ error: 'Trash item not found.' }, { status: 404 });
      }
      const expectedName = String(targetSnap.get('name') || '').trim();
      if (expectedName && rawConfirmation !== expectedName) {
        return NextResponse.json(
          { error: `Confirmation text must exactly match "${expectedName}".` },
          { status: 400 }
        );
      }
    } else if (rawConfirmation.toUpperCase() !== 'DELETE') {
      return NextResponse.json(
        { error: 'Bulk permanent deletion requires typing "DELETE" to confirm.' },
        { status: 400 }
      );
    }

    let deletedCount = 0;
    let totalReassigned = 0;

    for (const trashId of targets) {
      try {
        const res = await permanentlyDeleteFromTrash({
          trashId,
          actorUid: identity.uid,
          actorEmail: identity.email || '',
          reassignCategoryId: body.reassignCategoryId,
          forceDeleteWithLinks: Boolean(body.forceDeleteWithLinks),
        });
        deletedCount++;
        totalReassigned += res.reassignedCount;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.startsWith('LINKED_RECORDS_EXIST:')) {
          const count = Number(msg.split(':')[1] || 0);
          return NextResponse.json(
            {
              error: `Cannot permanently delete: ${count} linked products/listings still reference this item. Reassign them or explicitly confirm force deletion.`,
              code: 'LINKED_RECORDS_EXIST',
              linkedCount: count,
            },
            { status: 409 }
          );
        }
        if (msg === 'INVALID_REASSIGN_CATEGORY') {
          return NextResponse.json({ error: 'Selected reassignment category is invalid or deleted.' }, { status: 400 });
        }
        throw err;
      }
    }

    revalidateCacheTags([
      CACHE_TAGS.CATEGORIES,
      CACHE_TAGS.MASTER_ITEMS,
      CACHE_TAGS.STORES,
      CACHE_TAGS.STORE_ITEMS,
      CACHE_TAGS.CITY_CATALOG,
      CACHE_TAGS.ADMIN_OVERVIEW,
    ]);
    return NextResponse.json({ ok: true, deletedCount, totalReassigned });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/trash DELETE] error:', error);
    return NextResponse.json({ error: 'Could not permanently delete Trash item(s).' }, { status: 500 });
  }
}
