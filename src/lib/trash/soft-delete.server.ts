import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { collectCursorBatches } from '@/lib/cache/firestore-cache.server';
import {
  bumpPublicConfigVersion,
  getPlatformSettings,
  pushUserNotification,
} from '@/lib/platform/settings.server';

export type TrashEntityType =
  | 'category'
  | 'master_item'
  | 'store'
  | 'promotional_offer'
  | 'subcategory'
  | 'brand'
  | 'attribute';

export interface TrashRecord {
  id: string;
  entityType: TrashEntityType;
  collectionName: string;
  entityId: string;
  name: string;
  nameKn?: string;
  slug?: string;
  status: 'IN_TRASH' | 'RESTORED' | 'PERMANENTLY_DELETED';
  deletedAt: string;
  deletedByUid: string;
  deletedByEmail: string;
  deleteReason: string;
  purgeAt: string;
  linkedCount: number;
  linkedMasterCount?: number;
  linkedStoreItemCount?: number;
  affectedStoreOwnerUids: string[];
  snapshot: Record<string, unknown>;
  restoredAt?: string;
  restoredByEmail?: string;
  permanentlyDeletedAt?: string;
  permanentlyDeletedByEmail?: string;
}

const COLLECTION_TO_ENTITY_TYPE: Record<string, TrashEntityType> = {
  categories: 'category',
  master_items: 'master_item',
  stores: 'store',
  promotional_offers: 'promotional_offer',
};

export function collectionToEntityType(collectionName: string): TrashEntityType {
  return COLLECTION_TO_ENTITY_TYPE[collectionName] || 'category';
}

export async function getLinkedRecordsInfo(
  entityType: TrashEntityType,
  entityId: string,
  snapshot?: Record<string, unknown>
): Promise<{
  linkedCount: number;
  linkedMasterCount: number;
  linkedStoreItemCount: number;
  affectedStoreOwnerUids: string[];
  sampleNames: string[];
}> {
  if (entityType === 'category') {
    const [masterDocs, storeItemDocs] = await Promise.all([
      collectCursorBatches(adminDb.collection('master_items').where('categoryId', '==', entityId), {
        batchSize: 50,
        maxDocs: 1500,
      }),
      collectCursorBatches(adminDb.collection('store_items').where('categoryId', '==', entityId), {
        batchSize: 50,
        maxDocs: 1500,
      }),
    ]);
    const ownerSet = new Set<string>();
    const sampleNames: string[] = [];
    for (const d of masterDocs) {
      if (sampleNames.length < 5) {
        const n = String(d.get('name')?.en || d.get('nameEn') || d.id);
        sampleNames.push(n);
      }
    }
    for (const d of storeItemDocs) {
      const ownerUid = String(d.get('ownerUid') || d.get('storeId') || '');
      if (ownerUid) ownerSet.add(ownerUid);
      if (sampleNames.length < 8) {
        const n = String(d.get('name')?.en || d.id);
        if (!sampleNames.includes(n)) sampleNames.push(n);
      }
    }
    return {
      linkedCount: masterDocs.length + storeItemDocs.length,
      linkedMasterCount: masterDocs.length,
      linkedStoreItemCount: storeItemDocs.length,
      affectedStoreOwnerUids: Array.from(ownerSet),
      sampleNames,
    };
  }

  if (entityType === 'master_item') {
    const storeItemDocs = await collectCursorBatches(
      adminDb.collection('store_items').where('masterItemId', '==', entityId),
      { batchSize: 50, maxDocs: 1000 }
    );
    const ownerSet = new Set<string>();
    const sampleNames: string[] = [];
    for (const d of storeItemDocs) {
      const ownerUid = String(d.get('ownerUid') || d.get('storeId') || '');
      if (ownerUid) ownerSet.add(ownerUid);
      if (sampleNames.length < 6) sampleNames.push(String(d.get('name')?.en || d.id));
    }
    return {
      linkedCount: storeItemDocs.length,
      linkedMasterCount: 0,
      linkedStoreItemCount: storeItemDocs.length,
      affectedStoreOwnerUids: Array.from(ownerSet),
      sampleNames,
    };
  }

  if (entityType === 'store') {
    const [storeItemDocs, ordersSnap] = await Promise.all([
      collectCursorBatches(adminDb.collection('store_items').where('storeId', '==', entityId), {
        batchSize: 50,
        maxDocs: 1000,
      }),
      adminDb.collection('orders').where('storeId', '==', entityId).limit(50).get(),
    ]);
    const ownerUid = String(snapshot?.ownerUid || entityId);
    return {
      linkedCount: storeItemDocs.length + ordersSnap.size,
      linkedMasterCount: 0,
      linkedStoreItemCount: storeItemDocs.length,
      affectedStoreOwnerUids: ownerUid ? [ownerUid] : [],
      sampleNames: storeItemDocs.slice(0, 5).map((d) => String(d.get('name')?.en || d.id)),
    };
  }

  return {
    linkedCount: 0,
    linkedMasterCount: 0,
    linkedStoreItemCount: 0,
    affectedStoreOwnerUids: [],
    sampleNames: [],
  };
}

function extractDisplayName(data: Record<string, unknown>, fallbackId: string): { en: string; kn: string } {
  const nameObj = data.name as { en?: unknown; kn?: unknown } | undefined;
  if (nameObj && typeof nameObj.en === 'string' && nameObj.en.trim()) {
    return {
      en: nameObj.en.trim(),
      kn: typeof nameObj.kn === 'string' && nameObj.kn.trim() ? nameObj.kn.trim() : nameObj.en.trim(),
    };
  }
  const copyObj = data.copy as { title?: { en?: unknown; kn?: unknown } } | undefined;
  if (typeof data.campaignName === 'string' && data.campaignName.trim()) {
    return {
      en: data.campaignName.trim(),
      kn: String(copyObj?.title?.kn || data.campaignName).trim(),
    };
  }
  if (typeof data.nameEn === 'string' && data.nameEn.trim()) {
    return { en: data.nameEn.trim(), kn: String(data.nameKn || data.nameEn).trim() };
  }
  return { en: fallbackId, kn: fallbackId };
}

export async function softDeleteEntity(input: {
  collectionName: 'categories' | 'master_items' | 'stores' | 'promotional_offers';
  entityId: string;
  actorUid: string;
  actorEmail: string;
  reason?: string;
}): Promise<{ trashId: string; linkedCount: number; purgeAt: string; name: string }> {
  const { collectionName, entityId, actorUid, actorEmail } = input;
  const docRef = adminDb.collection(collectionName).doc(entityId);
  const snap = await docRef.get();
  if (!snap.exists) {
    throw new Error('ENTITY_NOT_FOUND');
  }
  const data = snap.data()!;
  const entityType = collectionToEntityType(collectionName);
  const settings = await getPlatformSettings();
  const retentionDays = Math.max(7, Math.min(365, Number(settings.trashRetentionDays ?? 30)));
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const purgeAt = new Date(nowMs + retentionDays * 86400000).toISOString();
  const displayName = extractDisplayName(data, entityId);
  const linked = await getLinkedRecordsInfo(entityType, entityId, data);

  const trashId = `${entityType}__${entityId}`;
  const trashRef = adminDb.collection('admin_trash').doc(trashId);
  const auditRef = adminDb.collection('admin_audit_logs').doc();

  const batch = adminDb.batch();
  batch.set(
    docRef,
    {
      isDeleted: true,
      isActive: false,
      deletedAt: nowIso,
      deletedByUid: actorUid,
      deletedByEmail: actorEmail,
      deleteReason: (input.reason || 'Deleted via Admin Portal').slice(0, 300),
      purgeAt,
      updatedAt: nowIso,
      ...(collectionName === 'promotional_offers' ? { status: 'archived' } : {}),
    },
    { merge: true }
  );

  if (collectionName === 'promotional_offers') {
    batch.delete(adminDb.collection('public_promotional_offers').doc(entityId));
  }

  const cleanSnapshot: Record<string, unknown> = { ...data };
  delete cleanSnapshot.isDeleted;
  delete cleanSnapshot.deletedAt;
  delete cleanSnapshot.deletedByUid;
  delete cleanSnapshot.deletedByEmail;
  delete cleanSnapshot.deleteReason;
  delete cleanSnapshot.purgeAt;

  batch.set(trashRef, {
    id: trashId,
    entityType,
    collectionName,
    entityId,
    name: displayName.en,
    nameKn: displayName.kn,
    slug: entityId,
    status: 'IN_TRASH',
    deletedAt: nowIso,
    deletedByUid: actorUid,
    deletedByEmail: actorEmail,
    deleteReason: (input.reason || 'Deleted via Admin Portal').slice(0, 300),
    purgeAt,
    linkedCount: linked.linkedCount,
    linkedMasterCount: linked.linkedMasterCount,
    linkedStoreItemCount: linked.linkedStoreItemCount,
    affectedStoreOwnerUids: linked.affectedStoreOwnerUids,
    snapshot: cleanSnapshot,
    updatedAt: nowIso,
  });

  batch.set(auditRef, {
    actorUid,
    actorEmail,
    module: 'admin_trash',
    action: 'SOFT_DELETE',
    entityType,
    targetId: entityId,
    targetName: displayName.en,
    linkedCount: linked.linkedCount,
    purgeAt,
    note: input.reason || `Moved ${entityType} "${displayName.en}" to Trash (${retentionDays}d retention).`,
    createdAt: nowIso,
  });

  await batch.commit();

  // Notify affected Store Owners & critical-deletion notification to actor/super-admins
  if (entityType === 'category' && linked.affectedStoreOwnerUids.length > 0) {
    await Promise.all(
      linked.affectedStoreOwnerUids.slice(0, 25).map((ownerUid) =>
        pushUserNotification({
          uid: ownerUid,
          title: `Category "${displayName.en}" temporarily hidden`,
          message: `An Admin moved "${displayName.en}" to Trash. Your linked products remain preserved and will reappear if restored.`,
          category: 'product_moderation',
          referenceId: entityId,
          actionHref: '/en/vendor/dashboard',
        }).catch(() => undefined)
      )
    );
  }

  if (linked.linkedCount >= 5) {
    await pushUserNotification({
      uid: actorUid,
      title: `Critical Deletion Logged: ${displayName.en}`,
      message: `"${displayName.en}" (${linked.linkedCount} linked items) moved to Trash. Recoverable until ${purgeAt.slice(0, 10)}.`,
      category: 'system',
      referenceId: trashId,
      actionHref: '/en/admin',
    }).catch(() => undefined);
  }

  await bumpPublicConfigVersion(`soft_delete_${entityType}`, actorEmail);

  return {
    trashId,
    linkedCount: linked.linkedCount,
    purgeAt,
    name: displayName.en,
  };
}

export async function restoreFromTrash(input: {
  trashId: string;
  actorUid: string;
  actorEmail: string;
  collisionResolution?: 'overwrite' | 'rename' | 'merge';
  newSlug?: string;
  newNameEn?: string;
}): Promise<{
  restoredId: string;
  entityType: TrashEntityType;
  name: string;
  linkedCount: number;
}> {
  const trashRef = adminDb.collection('admin_trash').doc(input.trashId);
  const trashSnap = await trashRef.get();
  if (!trashSnap.exists) {
    throw new Error('TRASH_ITEM_NOT_FOUND');
  }
  const trash = trashSnap.data() as TrashRecord;
  if (trash.status !== 'IN_TRASH') {
    throw new Error('TRASH_ALREADY_RESOLVED');
  }

  const nowIso = new Date().toISOString();
  const collectionName = trash.collectionName || 'categories';
  let targetId = trash.entityId;
  const restoredPayload: Record<string, unknown> = {
    ...(trash.snapshot || {}),
    isActive: trash.snapshot?.isActive !== false,
    isDeleted: FieldValue.delete(),
    deletedAt: FieldValue.delete(),
    deletedByUid: FieldValue.delete(),
    deletedByEmail: FieldValue.delete(),
    deleteReason: FieldValue.delete(),
    purgeAt: FieldValue.delete(),
    restoredAt: nowIso,
    restoredByEmail: input.actorEmail,
    updatedAt: nowIso,
  };

  // Collision detection: check if an active non-deleted record already occupies same doc ID or name
  const targetRef = adminDb.collection(collectionName).doc(targetId);
  const existingDoc = await targetRef.get();
  const existingActiveSameId = existingDoc.exists && existingDoc.get('isDeleted') !== true;

  let nameCollisionDoc: FirebaseFirestore.QueryDocumentSnapshot | null = null;
  if (!existingActiveSameId && collectionName === 'categories') {
    const allCats = await collectCursorBatches(adminDb.collection('categories'), {
      batchSize: 50,
      maxDocs: 200,
    });
    nameCollisionDoc =
      allCats.find(
        (d) =>
          d.id !== targetId &&
          d.get('isDeleted') !== true &&
          String(d.get('name')?.en || '').trim().toLowerCase() === trash.name.trim().toLowerCase()
      ) || null;
  }

  if ((existingActiveSameId || nameCollisionDoc) && !input.collisionResolution) {
    const conflictId = existingActiveSameId ? targetId : nameCollisionDoc!.id;
    const conflictName = existingActiveSameId
      ? extractDisplayName(existingDoc.data()!, targetId).en
      : extractDisplayName(nameCollisionDoc!.data(), nameCollisionDoc!.id).en;
    const err = new Error(`RESTORE_COLLISION:${conflictId}:${conflictName}`);
    throw err;
  }

  if (input.collisionResolution === 'rename') {
    const suffix = `-restored-${Date.now().toString(36).slice(-4)}`;
    targetId = (input.newSlug || `${trash.entityId}${suffix}`).toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    const renamedEn = (input.newNameEn || `${trash.name} (Restored)`).trim();
    if (collectionName === 'categories' || collectionName === 'master_items' || collectionName === 'stores') {
      restoredPayload.name = {
        en: renamedEn,
        kn: String((restoredPayload.name as { kn?: string } | undefined)?.kn || renamedEn),
      };
    }
  } else if (input.collisionResolution === 'merge' && nameCollisionDoc && collectionName === 'categories') {
    // Re-link any products pointing to old deleted categoryId into the existing active category
    const destId = nameCollisionDoc.id;
    const [mastersDocs, storeItemsDocs] = await Promise.all([
      collectCursorBatches(
        adminDb.collection('master_items').where('categoryId', '==', trash.entityId),
        { batchSize: 50, maxDocs: 500 }
      ),
      collectCursorBatches(
        adminDb.collection('store_items').where('categoryId', '==', trash.entityId),
        { batchSize: 50, maxDocs: 500 }
      ),
    ]);
    const b = adminDb.batch();
    mastersDocs.forEach((d) => b.update(d.ref, { categoryId: destId, updatedAt: nowIso }));
    storeItemsDocs.forEach((d) => b.update(d.ref, { categoryId: destId, updatedAt: nowIso }));
    b.update(trashRef, {
      status: 'RESTORED',
      restoredAt: nowIso,
      restoredByEmail: input.actorEmail,
      mergedIntoId: destId,
    });
    b.set(adminDb.collection('admin_audit_logs').doc(), {
      actorUid: input.actorUid,
      actorEmail: input.actorEmail,
      module: 'admin_trash',
      action: 'RESTORE_MERGED',
      entityType: trash.entityType,
      targetId: destId,
      sourceId: trash.entityId,
      targetName: trash.name,
      linkedCount: mastersDocs.length + storeItemsDocs.length,
      createdAt: nowIso,
    });
    await b.commit();
    await bumpPublicConfigVersion(`restore_merge_${trash.entityType}`, input.actorEmail);
    return {
      restoredId: destId,
      entityType: trash.entityType,
      name: trash.name,
      linkedCount: mastersDocs.length + storeItemsDocs.length,
    };
  }

  const finalRef = adminDb.collection(collectionName).doc(targetId);
  const batch = adminDb.batch();
  batch.set(finalRef, restoredPayload, { merge: input.collisionResolution === 'overwrite' });

  // Re-create public projection if restoring a live/scheduled promotional offer
  if (
    collectionName === 'promotional_offers' &&
    (restoredPayload.status === 'live' || restoredPayload.status === 'scheduled')
  ) {
    batch.set(
      adminDb.collection('public_promotional_offers').doc(targetId),
      {
        campaignId: targetId,
        audience: restoredPayload.audience,
        placements: restoredPayload.placements || [],
        status: restoredPayload.status,
        priority: restoredPayload.priority ?? 50,
        displayOrder: restoredPayload.displayOrder ?? 1,
        isFallback: Boolean(restoredPayload.isFallback),
        themeColor: restoredPayload.themeColor || '#1E3A8A',
        copy: restoredPayload.copy || {},
        cta: restoredPayload.cta || {},
        media: restoredPayload.media || {},
        couponCode: (restoredPayload.coupon as { code?: string } | undefined)?.code || null,
        updatedAt: nowIso,
      },
      { merge: true }
    );
  }

  // If renamed category/master, re-link foreign keys from old entityId -> targetId
  if (input.collisionResolution === 'rename' && targetId !== trash.entityId) {
    if (collectionName === 'categories') {
      const [mDocs, sDocs] = await Promise.all([
        collectCursorBatches(
          adminDb.collection('master_items').where('categoryId', '==', trash.entityId),
          { batchSize: 50, maxDocs: 500 }
        ),
        collectCursorBatches(
          adminDb.collection('store_items').where('categoryId', '==', trash.entityId),
          { batchSize: 50, maxDocs: 500 }
        ),
      ]);
      mDocs.forEach((d) => batch.update(d.ref, { categoryId: targetId, updatedAt: nowIso }));
      sDocs.forEach((d) => batch.update(d.ref, { categoryId: targetId, updatedAt: nowIso }));
    }
  }

  const linked = await getLinkedRecordsInfo(trash.entityType, targetId, restoredPayload);

  batch.update(trashRef, {
    status: 'RESTORED',
    restoredAt: nowIso,
    restoredByEmail: input.actorEmail,
    restoredEntityId: targetId,
  });

  batch.set(adminDb.collection('admin_audit_logs').doc(), {
    actorUid: input.actorUid,
    actorEmail: input.actorEmail,
    module: 'admin_trash',
    action: 'RESTORE',
    entityType: trash.entityType,
    targetId,
    targetName: trash.name,
    linkedCount: linked.linkedCount,
    createdAt: nowIso,
  });

  await batch.commit();

  if (linked.affectedStoreOwnerUids.length > 0) {
    await Promise.all(
      linked.affectedStoreOwnerUids.slice(0, 25).map((ownerUid) =>
        pushUserNotification({
          uid: ownerUid,
          title: `Restored: "${trash.name}" is live again`,
          message: `Category/item "${trash.name}" has been restored by Admin. All linked shelf products are visible to customers again.`,
          category: 'product_moderation',
          referenceId: targetId,
          actionHref: '/en/vendor/dashboard',
        }).catch(() => undefined)
      )
    );
  }

  await bumpPublicConfigVersion(`restore_${trash.entityType}`, input.actorEmail);

  return {
    restoredId: targetId,
    entityType: trash.entityType,
    name: trash.name,
    linkedCount: linked.linkedCount,
  };
}

export async function permanentlyDeleteFromTrash(input: {
  trashId: string;
  actorUid: string;
  actorEmail: string;
  reassignCategoryId?: string;
  forceDeleteWithLinks?: boolean;
}): Promise<{ entityId: string; reassignedCount: number }> {
  const trashRef = adminDb.collection('admin_trash').doc(input.trashId);
  const trashSnap = await trashRef.get();
  if (!trashSnap.exists) {
    throw new Error('TRASH_ITEM_NOT_FOUND');
  }
  const trash = trashSnap.data() as TrashRecord;
  const linked = await getLinkedRecordsInfo(trash.entityType, trash.entityId, trash.snapshot);

  if (
    linked.linkedCount > 0 &&
    !input.reassignCategoryId &&
    !input.forceDeleteWithLinks
  ) {
    throw new Error(`LINKED_RECORDS_EXIST:${linked.linkedCount}`);
  }

  const nowIso = new Date().toISOString();
  const batch = adminDb.batch();
  let reassignedCount = 0;

  if (trash.entityType === 'category' && input.reassignCategoryId) {
    const destCatSnap = await adminDb.collection('categories').doc(input.reassignCategoryId).get();
    if (!destCatSnap.exists || destCatSnap.get('isDeleted') === true) {
      throw new Error('INVALID_REASSIGN_CATEGORY');
    }
    const [mDocs, sDocs] = await Promise.all([
      collectCursorBatches(
        adminDb.collection('master_items').where('categoryId', '==', trash.entityId),
        { batchSize: 50, maxDocs: 500 }
      ),
      collectCursorBatches(
        adminDb.collection('store_items').where('categoryId', '==', trash.entityId),
        { batchSize: 50, maxDocs: 500 }
      ),
    ]);
    mDocs.forEach((d) => {
      batch.update(d.ref, { categoryId: input.reassignCategoryId, updatedAt: nowIso });
      reassignedCount++;
    });
    sDocs.forEach((d) => {
      batch.update(d.ref, { categoryId: input.reassignCategoryId, updatedAt: nowIso });
      reassignedCount++;
    });
  }

  batch.delete(adminDb.collection(trash.collectionName || 'categories').doc(trash.entityId));
  if (trash.collectionName === 'promotional_offers') {
    batch.delete(adminDb.collection('public_promotional_offers').doc(trash.entityId));
  }

  batch.update(trashRef, {
    status: 'PERMANENTLY_DELETED',
    permanentlyDeletedAt: nowIso,
    permanentlyDeletedByEmail: input.actorEmail,
    reassignedCategoryId: input.reassignCategoryId || null,
  });

  batch.set(adminDb.collection('admin_audit_logs').doc(), {
    actorUid: input.actorUid,
    actorEmail: input.actorEmail,
    module: 'admin_trash',
    action: 'PERMANENT_DELETE',
    entityType: trash.entityType,
    targetId: trash.entityId,
    targetName: trash.name,
    linkedCount: linked.linkedCount,
    reassignedCount,
    reassignCategoryId: input.reassignCategoryId || null,
    createdAt: nowIso,
  });

  await batch.commit();
  await bumpPublicConfigVersion(`permanent_delete_${trash.entityType}`, input.actorEmail);

  return { entityId: trash.entityId, reassignedCount };
}
