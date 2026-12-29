/**
 * Idempotent Firestore category seed script (supports --dry-run and --apply).
 *
 * Usage:
 *   node --experimental-strip-types scripts/seed-categories.ts --dry-run
 *   node --experimental-strip-types scripts/seed-categories.ts --apply
 *
 * Safety:
 * - Inserts ONLY missing categories from `EXPANDED_DEFAULT_CATEGORIES`.
 * - Never overwrites existing Admin category edits.
 * - Merges `Flowers & Pooja` cleanly with existing `pooja-daily-needs`.
 */
import fs from 'node:fs';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

interface SeedCategory {
  id: string;
  en: string;
  kn: string;
  iconKey: string;
  sortOrder: number;
  isActive: boolean;
  showOnHome: boolean;
  mergeTargetIds?: string[];
}

const DEFAULT_CATEGORIES: SeedCategory[] = [
  { id: 'fruits', en: 'Fruits', kn: 'ಹಣ್ಣುಗಳು', iconKey: 'apple', sortOrder: 11, isActive: true, showOnHome: true },
  { id: 'bakery-sweets', en: 'Bakery & Sweets', kn: 'ಬೇಕರಿ ಮತ್ತು ಸಿಹಿತಿಂಡಿಗಳು', iconKey: 'cake', sortOrder: 12, isActive: true, showOnHome: true },
  { id: 'tiffin-snacks', en: 'Tiffin & Snacks', kn: 'ಟಿಫಿನ್ ಮತ್ತು ತಿಂಡಿಗಳು', iconKey: 'utensils', sortOrder: 13, isActive: true, showOnHome: true },
  { id: 'gifts', en: 'Gifts', kn: 'ಉಡುಗೊರೆಗಳು', iconKey: 'gift', sortOrder: 14, isActive: true, showOnHome: false },
  { id: 'stationery', en: 'Stationery', kn: 'ಸ್ಟೇಷನರಿ', iconKey: 'pen', sortOrder: 15, isActive: true, showOnHome: false },
  { id: 'books', en: 'Books', kn: 'ಪುಸ್ತಕಗಳು', iconKey: 'book', sortOrder: 16, isActive: true, showOnHome: false },
  { id: 'toys-games', en: 'Toys & Games', kn: 'ಆಟಿಕೆಗಳು ಮತ್ತು ಆಟಗಳು', iconKey: 'gamepad', sortOrder: 17, isActive: true, showOnHome: false },
  { id: 'flowers-pooja', en: 'Flowers & Pooja', kn: 'ಹೂವು ಮತ್ತು ಪೂಜಾ ಸಾಮಗ್ರಿ', iconKey: 'flower', sortOrder: 18, isActive: true, showOnHome: false, mergeTargetIds: ['pooja-daily-needs', 'flowers-pooja'] },
  { id: 'mobile-accessories', en: 'Mobile & Accessories', kn: 'ಮೊಬೈಲ್ ಮತ್ತು ಸಾಮಗ್ರಿಗಳು', iconKey: 'smartphone', sortOrder: 19, isActive: true, showOnHome: false },
  { id: 'home-kitchen', en: 'Home & Kitchen', kn: 'ಮನೆ ಮತ್ತು ಅಡುಗೆಮನೆ', iconKey: 'home', sortOrder: 20, isActive: true, showOnHome: false },
  { id: 'pet-care', en: 'Pet Care', kn: 'ಸಾಕುಪ್ರಾಣಿ ಆರೈಕೆ', iconKey: 'paw', sortOrder: 21, isActive: true, showOnHome: false },
  { id: 'baby-care', en: 'Baby Care', kn: 'ಶಿಶು ಆರೈಕೆ', iconKey: 'baby', sortOrder: 22, isActive: true, showOnHome: false },
];

function loadEnvLocal() {
  if (!fs.existsSync('.env.local')) return;
  const text = fs.readFileSync('.env.local', 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!m) continue;
    if (process.env[m[1]] !== undefined && process.env[m[1]] !== '') continue;
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[m[1]] = val;
  }
}

function getDb() {
  loadEnvLocal();
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\\\n/g, '\n').replace(/\\n/g, '\n');

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error('Missing Firebase Admin credentials (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY).');
  }

  if (!getApps().length) {
    initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
  }
  return getFirestore();
}

async function main() {
  const args = process.argv.slice(2);
  const shouldApply = args.includes('--apply');
  const db = getDb();

  const snap = await db.collection('categories').get();
  const existingIds = new Set<string>();
  const existingNames = new Set<string>();
  snap.forEach((doc) => {
    existingIds.add(doc.id.toLowerCase());
    const nameEn = String(doc.get('name.en') || '').trim().toLowerCase();
    if (nameEn) existingNames.add(nameEn);
  });

  const toInsert: SeedCategory[] = [];
  const merged: Array<{ seed: string; existing: string }> = [];
  const skipped: string[] = [];

  for (const cat of DEFAULT_CATEGORIES) {
    const aliasMatch = (cat.mergeTargetIds || []).find((a) => existingIds.has(a));
    if (existingIds.has(cat.id) || existingNames.has(cat.en.toLowerCase())) {
      skipped.push(cat.id);
    } else if (aliasMatch) {
      merged.push({ seed: `${cat.id} (${cat.en})`, existing: aliasMatch });
    } else {
      toInsert.push(cat);
    }
  }

  console.log(`[seed-categories] mode=${shouldApply ? 'APPLY' : 'DRY-RUN'} existing=${snap.size}`);
  if (skipped.length) console.log(`  SKIP (exists): ${skipped.join(', ')}`);
  if (merged.length) {
    for (const m of merged) console.log(`  MERGE (no duplicate): ${m.seed} -> ${m.existing}`);
  }
  if (toInsert.length === 0) {
    console.log('  INSERT: none (all default categories present).');
    return;
  }

  console.log(`  INSERT (${toInsert.length}):`);
  for (const cat of toInsert) {
    console.log(`    - ${cat.id} | ${cat.en} | ${cat.kn} | icon=${cat.iconKey} | sort=${cat.sortOrder} | showOnHome=${cat.showOnHome}`);
  }

  if (!shouldApply) {
    console.log('[seed-categories] Dry-run complete. Re-run with --apply to write missing categories.');
    return;
  }

  const nowIso = new Date().toISOString();
  const batch = db.batch();
  for (const cat of toInsert) {
    const ref = db.collection('categories').doc(cat.id);
    batch.create(ref, {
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
  await batch.commit();
  console.log(`[seed-categories] Successfully inserted ${toInsert.length} missing categories.`);
}

main().catch((err) => {
  console.error('[seed-categories] ERROR:', err instanceof Error ? err.message : err);
  process.exit(1);
});
