'use client';

import { openDB } from 'idb';

const DB_NAME = 'hylodirect-voice-queue';
const DB_VERSION = 1;
const STORE_NAME = 'pending_updates';

export interface OfflineStockPatch {
  isAvailable?: boolean;
  stockQty?: number;
  sellingPrice?: number;
  mrp?: number;
}

export interface OfflineVoiceUpdate {
  id: string;
  storeId: string;
  storeItemId: string;
  itemNameEn: string;
  itemNameKn: string;
  patch: OfflineStockPatch;
  summary: string;
  createdAt: string;
}

async function getQueueDb() {
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    },
  });
}

export async function enqueueOfflineStockUpdate(
  entry: Omit<OfflineVoiceUpdate, 'id' | 'createdAt'>
): Promise<OfflineVoiceUpdate | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return null;
  try {
    const db = await getQueueDb();
    const record: OfflineVoiceUpdate = {
      ...entry,
      id: `${entry.storeItemId}_${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    await db.put(STORE_NAME, record);
    return record;
  } catch {
    return null;
  }
}

export async function listOfflineStockUpdates(
  storeId: string
): Promise<OfflineVoiceUpdate[]> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return [];
  try {
    const db = await getQueueDb();
    const all = (await db.getAll(STORE_NAME)) as OfflineVoiceUpdate[];
    return all
      .filter((row) => row.storeId === storeId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export async function removeOfflineStockUpdate(id: string): Promise<void> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return;
  try {
    const db = await getQueueDb();
    await db.delete(STORE_NAME, id);
  } catch {
    // fail soft
  }
}
