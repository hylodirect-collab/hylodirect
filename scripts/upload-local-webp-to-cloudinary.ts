/**
 * HyloDirect Local `.webp` Catalog Image Batch Uploader (CR-14).
 *
 * Safe by default: runs in --dry-run mode unless --apply is explicitly passed.
 * Local `.webp` files are NEVER deleted unless --prune-local is explicitly passed.
 *
 * Usage:
 *   npx tsx scripts/upload-local-webp-to-cloudinary.ts                      # dry-run (default)
 *   npx tsx scripts/upload-local-webp-to-cloudinary.ts --limit=20           # staged dry-run preview
 *   npx tsx scripts/upload-local-webp-to-cloudinary.ts --apply --limit=20 --concurrency=4
 *   npx tsx scripts/upload-local-webp-to-cloudinary.ts --apply --concurrency=4
 *   npx tsx scripts/upload-local-webp-to-cloudinary.ts --apply --prune-local # delete only verified uploads
 *
 * Flags:
 *   --dry-run                Read-only scan; zero uploads, Firestore writes, or deletions (default)
 *   --apply                  Write backup manifest to scripts/backups/, upload to Cloudinary, update Firestore
 *   --limit=N                Cap number of pending local `.webp` files processed in this run
 *   --concurrency=N          Parallel Cloudinary uploads (default: 4, clamped 1..8)
 *   --dir=<relative-path>    Relative folder to scan (default: public/assets/products)
 *   --prune-local            Explicitly delete local `.webp` files ONLY after verified HTTPS upload
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

interface CloudinaryCreds {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

interface LocalWebpEntry {
  absPath: string;
  relFromPublic: string; // e.g. /assets/products/detail/foo.webp
  relFromDir: string; // e.g. detail/foo.webp
  publicId: string; // e.g. hylodirect/catalog/detail/foo
  byteLength: number;
}

interface ManifestEntry {
  localPath: string;
  cloudinaryUrl: string;
  masterItemIds: string[];
  storeItemIds: string[];
}

function loadEnvLocal(): void {
  const envPath = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    let v = trimmed.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) process.env[k] = v;
  }
}

function resolveCloudinaryCreds(): CloudinaryCreds | null {
  const rawUrl = (process.env.CLOUDINARY_URL || '').trim();
  if (rawUrl.startsWith('cloudinary://')) {
    try {
      const u = new URL(rawUrl);
      const apiKey = decodeURIComponent(u.username || '').trim();
      const apiSecret = decodeURIComponent(u.password || '').trim();
      const cloudName = (u.hostname || '').trim();
      if (cloudName && apiKey && apiSecret) return { cloudName, apiKey, apiSecret };
    } catch {
      // fall through
    }
  }
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
}

function hasFirebaseCreds(): boolean {
  if (
    process.env.GOOGLE_APPLICATION_CREDENTIALS &&
    fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)
  ) {
    return true;
  }
  if (
    process.env.FIREBASE_PROJECT_ID &&
    process.env.FIREBASE_CLIENT_EMAIL &&
    process.env.FIREBASE_PRIVATE_KEY
  ) {
    return true;
  }
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    return true;
  }
  return false;
}

function initAdminDb() {
  if (!getApps().length) {
    const projectId =
      process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
    if (projectId && clientEmail && privateKey) {
      initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
    } else {
      initializeApp();
    }
  }
  return getFirestore();
}

function slugifyPublicIdSegment(seg: string): string {
  return seg
    .replace(/\.webp$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

function walkWebpFiles(dirAbs: string, publicRoot: string, scanRoot: string): LocalWebpEntry[] {
  if (!fs.existsSync(dirAbs)) return [];
  const results: LocalWebpEntry[] = [];
  for (const dirent of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    const full = path.join(dirAbs, dirent.name);
    if (dirent.isDirectory()) {
      results.push(...walkWebpFiles(full, publicRoot, scanRoot));
    } else if (dirent.isFile() && /\.webp$/i.test(dirent.name)) {
      const stat = fs.statSync(full);
      const relFromPublic = `/${path.relative(publicRoot, full).split(path.sep).join('/')}`;
      const relFromDir = path.relative(scanRoot, full).split(path.sep).join('/');
      const segments = relFromDir
        .split('/')
        .map(slugifyPublicIdSegment)
        .filter(Boolean);
      const publicId = `hylodirect/catalog/${segments.join('/')}`;
      results.push({
        absPath: full,
        relFromPublic,
        relFromDir,
        publicId,
        byteLength: stat.size,
      });
    }
  }
  return results;
}

function normalizeLocalRef(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().split('?')[0].split('#')[0];
  if (!trimmed || /^https?:\/\//i.test(trimmed) || /^data:/i.test(trimmed)) return null;
  if (!/\.webp$/i.test(trimmed)) return null;
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

function isCloudinaryUrl(raw: unknown): boolean {
  return typeof raw === 'string' && /^https:\/\/res\.cloudinary\.com\//i.test(raw.trim());
}

function injectAutoFormatQuality(secureUrl: string): string {
  const marker = '/image/upload/';
  if (!secureUrl.includes(marker) || secureUrl.includes('/image/upload/f_auto,q_auto/')) {
    return secureUrl;
  }
  return secureUrl.replace(marker, `${marker}f_auto,q_auto/`);
}

function signCloudinary(params: Record<string, string>, apiSecret: string): string {
  const canonical = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return createHash('sha1').update(`${canonical}${apiSecret}`).digest('hex');
}

async function uploadWebpResumable(
  creds: CloudinaryCreds,
  entry: LocalWebpEntry
): Promise<string> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const paramsToSign: Record<string, string> = {
    overwrite: 'false',
    public_id: entry.publicId,
    timestamp,
  };
  const signature = signCloudinary(paramsToSign, creds.apiSecret);
  const buffer = fs.readFileSync(entry.absPath);
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: 'image/webp' }), path.basename(entry.absPath));
  form.append('api_key', creds.apiKey);
  form.append('timestamp', timestamp);
  form.append('public_id', entry.publicId);
  form.append('overwrite', 'false');
  form.append('signature', signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${creds.cloudName}/image/upload`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(25_000),
  });
  const json = (await res.json().catch(() => null)) as {
    secure_url?: string;
    error?: { message?: string };
  } | null;
  if (!res.ok || !json?.secure_url || !json.secure_url.startsWith('https://')) {
    throw new Error(json?.error?.message || `Cloudinary upload failed (HTTP ${res.status})`);
  }
  return injectAutoFormatQuality(json.secure_url);
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  let index = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index++];
      await worker(current);
    }
  });
  await Promise.all(runners);
}

function collectDocLocalRefs(docData: Record<string, unknown>): string[] {
  const refs = new Set<string>();
  for (const field of ['imageUrl', 'thumbnailUrl', 'detailImageUrl']) {
    const norm = normalizeLocalRef(docData[field]);
    if (norm) refs.add(norm);
  }
  if (Array.isArray(docData.images)) {
    for (const img of docData.images) {
      const norm = normalizeLocalRef(img);
      if (norm) refs.add(norm);
    }
  }
  return Array.from(refs);
}

function hasAnyCloudinaryRef(docData: Record<string, unknown>): boolean {
  if (isCloudinaryUrl(docData.imageUrl)) return true;
  if (Array.isArray(docData.images) && docData.images.some(isCloudinaryUrl)) return true;
  return false;
}

function writeManifest(entries: ManifestEntry[]): string {
  const backupDir = path.join(process.cwd(), 'scripts', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = path.join(backupDir, `webp-upload-${stamp}.json`);
  fs.writeFileSync(
    outPath,
    JSON.stringify({ createdAt: new Date().toISOString(), entries }, null, 2),
    'utf8'
  );
  return outPath;
}

async function main() {
  loadEnvLocal();
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const dryRun = !apply || args.includes('--dry-run');
  const pruneLocal = apply && args.includes('--prune-local');
  const dirArg = args.find((a) => a.startsWith('--dir='))?.split('=')[1]?.trim() || 'public/assets/products';
  const limitArg = args.find((a) => a.startsWith('--limit='))?.split('=')[1];
  const limit = limitArg ? Math.max(1, Math.min(5000, Math.floor(Number(limitArg)))) : undefined;
  const concArg = args.find((a) => a.startsWith('--concurrency='))?.split('=')[1];
  const concurrency = concArg ? Math.max(1, Math.min(8, Math.floor(Number(concArg)))) : 4;

  const publicRoot = path.join(process.cwd(), 'public');
  const scanRoot = path.join(process.cwd(), dirArg);
  const localFiles = walkWebpFiles(scanRoot, publicRoot, scanRoot);
  const localByPath = new Map<string, LocalWebpEntry>();
  for (const f of localFiles) localByPath.set(f.relFromPublic, f);

  if (!hasFirebaseCreds()) {
    console.log('\n=== Local WebP Cloudinary Upload Summary (DRY-RUN, NO FIREBASE CREDS) ===');
    console.log(`Scan folder          : ${dirArg}`);
    console.log(`Local .webp found    : ${localFiles.length}`);
    console.log(`Firebase Admin creds : Not configured locally (skipped Firestore match)`);
    return;
  }

  const creds = resolveCloudinaryCreds();
  if (apply && !creds) {
    console.error('[upload-local-webp] --apply requires CLOUDINARY_* credentials.');
    process.exit(1);
  }

  const db = initAdminDb();
  const [masterSnap, storeItemSnap] = await Promise.all([
    db.collection('master_items').get(),
    db.collection('store_items').get(),
  ]);

  let masterAlreadyCloudinary = 0;
  let storeAlreadyCloudinary = 0;
  const masterMatches = new Map<string, Set<string>>();
  const storeMatches = new Map<string, Set<string>>();
  const matchedMasterIds = new Set<string>();
  const matchedStoreIds = new Set<string>();

  for (const docSnap of masterSnap.docs) {
    const data = docSnap.data() as Record<string, unknown>;
    if (hasAnyCloudinaryRef(data)) masterAlreadyCloudinary++;
    for (const ref of collectDocLocalRefs(data)) {
      if (!localByPath.has(ref)) continue;
      matchedMasterIds.add(docSnap.id);
      const set = masterMatches.get(ref) || new Set<string>();
      set.add(docSnap.id);
      masterMatches.set(ref, set);
    }
  }

  for (const docSnap of storeItemSnap.docs) {
    const data = docSnap.data() as Record<string, unknown>;
    if (hasAnyCloudinaryRef(data)) storeAlreadyCloudinary++;
    for (const ref of collectDocLocalRefs(data)) {
      if (!localByPath.has(ref)) continue;
      matchedStoreIds.add(docSnap.id);
      const set = storeMatches.get(ref) || new Set<string>();
      set.add(docSnap.id);
      storeMatches.set(ref, set);
    }
  }

  const matchedLocalPaths = new Set<string>([
    ...masterMatches.keys(),
    ...storeMatches.keys(),
  ]);
  const unmatchedLocal = localFiles.filter((f) => !matchedLocalPaths.has(f.relFromPublic));
  const pendingAll = localFiles.filter((f) => matchedLocalPaths.has(f.relFromPublic));
  const pendingBatch = limit ? pendingAll.slice(0, limit) : pendingAll;

  if (dryRun) {
    console.log('\n=== Local WebP Cloudinary Upload Summary (DRY-RUN) ===');
    console.log(`Scan folder                 : ${dirArg}`);
    console.log(`Local .webp files found     : ${localFiles.length}`);
    console.log(`Already on Cloudinary (M/S) : ${masterAlreadyCloudinary} master / ${storeAlreadyCloudinary} store`);
    console.log(`Pending matched local files : ${pendingAll.length}${limit ? ` (batch limit: ${pendingBatch.length})` : ''}`);
    console.log(`Matched master_items docs   : ${matchedMasterIds.size}`);
    console.log(`Matched store_items docs    : ${matchedStoreIds.size}`);
    console.log(`Unmatched local .webp files : ${unmatchedLocal.length}`);
    console.log(`Uploaded / updated          : 0 (dry-run)`);
    console.log(`Skipped / failed            : 0`);
    return;
  }

  const uploadedUrls = new Map<string, string>();
  let skippedOrFailed = 0;

  await runWithConcurrency(pendingBatch, concurrency, async (entry) => {
    try {
      const url = await uploadWebpResumable(creds!, entry);
      uploadedUrls.set(entry.relFromPublic, url);
    } catch (err) {
      skippedOrFailed++;
      console.warn(
        `[skip failed] ${entry.relFromPublic}:`,
        err instanceof Error ? err.message : err
      );
    }
  });

  const manifestEntries: ManifestEntry[] = [];
  for (const [localPath, cloudinaryUrl] of uploadedUrls.entries()) {
    manifestEntries.push({
      localPath,
      cloudinaryUrl,
      masterItemIds: Array.from(masterMatches.get(localPath) || []),
      storeItemIds: Array.from(storeMatches.get(localPath) || []),
    });
  }

  const manifestPath = writeManifest(manifestEntries);
  console.log(`[upload-local-webp] Backup manifest written: ${manifestPath}`);

  const replaceRefs = (data: Record<string, unknown>): { changed: boolean; patch: Record<string, unknown> } => {
    let changed = false;
    const patch: Record<string, unknown> = {};
    for (const field of ['imageUrl', 'thumbnailUrl', 'detailImageUrl']) {
      const norm = normalizeLocalRef(data[field]);
      if (norm && uploadedUrls.has(norm)) {
        patch[field] = uploadedUrls.get(norm);
        changed = true;
      }
    }
    if (Array.isArray(data.images)) {
      let arrChanged = false;
      const nextImages = data.images.map((item) => {
        const norm = normalizeLocalRef(item);
        if (norm && uploadedUrls.has(norm)) {
          arrChanged = true;
          return uploadedUrls.get(norm);
        }
        return item;
      });
      if (arrChanged) {
        patch.images = nextImages;
        changed = true;
      }
    }
    return { changed, patch };
  };

  let updatedDocs = 0;
  const nowIso = new Date().toISOString();

  for (const docSnap of masterSnap.docs) {
    if (!matchedMasterIds.has(docSnap.id)) continue;
    const { changed, patch } = replaceRefs(docSnap.data() as Record<string, unknown>);
    if (!changed) continue;
    await docSnap.ref.set(
      { ...patch, imageSource: 'cloudinary', hasVerifiedImage: true, updatedAt: nowIso },
      { merge: true }
    );
    updatedDocs++;
  }

  for (const docSnap of storeItemSnap.docs) {
    if (!matchedStoreIds.has(docSnap.id)) continue;
    const { changed, patch } = replaceRefs(docSnap.data() as Record<string, unknown>);
    if (!changed) continue;
    await docSnap.ref.set(
      { ...patch, hasVerifiedImage: true, updatedAt: nowIso },
      { merge: true }
    );
    updatedDocs++;
  }

  let prunedLocal = 0;
  if (pruneLocal) {
    for (const localPath of uploadedUrls.keys()) {
      const entry = localByPath.get(localPath);
      if (!entry) continue;
      try {
        fs.unlinkSync(entry.absPath);
        prunedLocal++;
      } catch (err) {
        console.warn(`[prune failed] ${entry.absPath}:`, err);
      }
    }
  }

  console.log('\n=== Local WebP Cloudinary Upload Summary (APPLY) ===');
  console.log(`Scan folder                 : ${dirArg}`);
  console.log(`Local .webp files found     : ${localFiles.length}`);
  console.log(`Already on Cloudinary (M/S) : ${masterAlreadyCloudinary} master / ${storeAlreadyCloudinary} store`);
  console.log(`Matched master_items docs   : ${matchedMasterIds.size}`);
  console.log(`Matched store_items docs    : ${matchedStoreIds.size}`);
  console.log(`Unmatched local .webp files : ${unmatchedLocal.length}`);
  console.log(`Uploaded assets             : ${uploadedUrls.size}`);
  console.log(`Updated Firestore docs      : ${updatedDocs}`);
  console.log(`Skipped / failed            : ${skippedOrFailed}`);
  if (pruneLocal) {
    console.log(`Local files pruned          : ${prunedLocal}`);
  }
}

main().catch((err) => {
  console.error('[upload-local-webp] fatal:', err);
  process.exit(1);
});
