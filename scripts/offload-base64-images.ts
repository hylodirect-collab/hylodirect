/**
 * HyloDirect Legacy Base64 Image Offload Script (CR-12).
 *
 * Safe by default: runs in --dry-run mode unless --apply is explicitly passed.
 *
 * Usage:
 *   npx tsx scripts/offload-base64-images.ts                                 # dry-run (default)
 *   npx tsx scripts/offload-base64-images.ts --collection=store_items --limit=25
 *   npx tsx scripts/offload-base64-images.ts --apply                         # backup + upload + update
 *   npx tsx scripts/offload-base64-images.ts --apply --collection=stores --limit=10
 *
 * Flags:
 *   --dry-run                Read-only scan; zero uploads or Firestore writes (default)
 *   --apply                  Write backup JSON to scripts/backups/, upload to Cloudinary, update Firestore
 *   --collection=<name>      Scan only a single collection
 *   --limit=<N>              Cap total docs scanned per collection
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const DEFAULT_COLLECTIONS = [
  'stores',
  'store_items',
  'master_items',
  'categories',
  'seller_banners',
  'service_businesses',
  'town_listings',
] as const;

interface CloudinaryCreds {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

interface Base64Finding {
  collection: string;
  docId: string;
  fieldPath: string;
  dataUrl: string;
  mimeType: string;
  base64Payload: string;
  byteLength: number;
}

interface BackupEntry {
  collection: string;
  docId: string;
  fieldPath: string;
  byteLength: number;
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
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS && fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)) {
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
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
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

function parseDataImageUrl(value: string): { mimeType: string; base64Payload: string; byteLength: number } | null {
  const match = /^\s*data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)\s*$/i.exec(value);
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  const base64Payload = match[2].replace(/\s+/g, '');
  if (base64Payload.length < 16) return null;
  const buf = Buffer.from(base64Payload, 'base64');
  if (buf.byteLength === 0) return null;
  return { mimeType, base64Payload, byteLength: buf.byteLength };
}

function collectBase64Findings(
  collection: string,
  docId: string,
  value: unknown,
  prefix = '',
  out: Base64Finding[] = [],
  depth = 0
): Base64Finding[] {
  if (depth > 6 || value === null || value === undefined) return out;
  if (typeof value === 'string') {
    if (/^\s*data:image\//i.test(value)) {
      const parsed = parseDataImageUrl(value);
      out.push({
        collection,
        docId,
        fieldPath: prefix || 'image',
        dataUrl: value,
        mimeType: parsed?.mimeType || 'invalid',
        base64Payload: parsed?.base64Payload || '',
        byteLength: parsed?.byteLength || Buffer.byteLength(value, 'utf8'),
      });
    }
    return out;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      collectBase64Findings(collection, docId, value[i], `${prefix}[${i}]`, out, depth + 1);
    }
    return out;
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const nextPrefix = prefix ? `${prefix}.${k}` : k;
      collectBase64Findings(collection, docId, v, nextPrefix, out, depth + 1);
    }
  }
  return out;
}

function signCloudinary(params: Record<string, string>, apiSecret: string): string {
  const canonical = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return createHash('sha1').update(`${canonical}${apiSecret}`).digest('hex');
}

function sanitizePublicIdSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 120) || 'img';
}

async function uploadToCloudinaryIdempotent(
  creds: CloudinaryCreds,
  finding: Base64Finding
): Promise<string> {
  const ext = finding.mimeType.includes('png')
    ? 'png'
    : finding.mimeType.includes('webp')
      ? 'webp'
      : 'jpg';
  const publicId = `hylodirect/migrated/${sanitizePublicIdSegment(finding.collection)}/${sanitizePublicIdSegment(finding.docId)}_${sanitizePublicIdSegment(finding.fieldPath)}`;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const paramsToSign: Record<string, string> = {
    overwrite: 'true',
    public_id: publicId,
    timestamp,
  };
  const signature = signCloudinary(paramsToSign, creds.apiSecret);

  const buffer = Buffer.from(finding.base64Payload, 'base64');
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: finding.mimeType }), `asset.${ext}`);
  form.append('api_key', creds.apiKey);
  form.append('timestamp', timestamp);
  form.append('public_id', publicId);
  form.append('overwrite', 'true');
  form.append('signature', signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${creds.cloudName}/image/upload`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => null)) as { secure_url?: string; error?: { message?: string } } | null;
  if (!res.ok || !json?.secure_url || !json.secure_url.startsWith('https://')) {
    throw new Error(json?.error?.message || `Cloudinary upload failed (HTTP ${res.status})`);
  }
  return json.secure_url;
}

function setNestedFieldValue(target: Record<string, unknown>, fieldPath: string, value: string): void {
  const tokens = fieldPath.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  if (tokens.length === 0) return;
  let cursor: Record<string, unknown> | unknown[] = target;
  for (let i = 0; i < tokens.length - 1; i++) {
    const token = tokens[i];
    const nextIsIndex = /^\d+$/.test(tokens[i + 1]);
    if (Array.isArray(cursor)) {
      const idx = Number(token);
      if (cursor[idx] === undefined || typeof cursor[idx] !== 'object') {
        cursor[idx] = nextIsIndex ? [] : {};
      }
      cursor = cursor[idx] as Record<string, unknown> | unknown[];
    } else {
      if (cursor[token] === undefined || typeof cursor[token] !== 'object') {
        cursor[token] = nextIsIndex ? [] : {};
      }
      cursor = cursor[token] as Record<string, unknown> | unknown[];
    }
  }
  const last = tokens[tokens.length - 1];
  if (Array.isArray(cursor)) cursor[Number(last)] = value;
  else cursor[last] = value;
}

function writeBackupFile(entries: BackupEntry[]): string {
  const backupDir = path.join(process.cwd(), 'scripts', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = path.join(backupDir, `base64-offload-${stamp}.json`);
  fs.writeFileSync(outPath, JSON.stringify({ createdAt: new Date().toISOString(), entries }, null, 2), 'utf8');
  return outPath;
}

async function main() {
  loadEnvLocal();
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const dryRun = !apply || args.includes('--dry-run');
  const collectionArg = args.find((a) => a.startsWith('--collection='))?.split('=')[1]?.trim();
  const limitArg = args.find((a) => a.startsWith('--limit='))?.split('=')[1];
  const limit = limitArg ? Math.max(1, Math.min(2000, Math.floor(Number(limitArg)))) : undefined;

  if (!hasFirebaseCreds()) {
    console.log('[offload-base64-images] No local Firebase Admin credentials found (.env.local / GOOGLE_APPLICATION_CREDENTIALS). Skipping scan.');
    return;
  }

  const creds = resolveCloudinaryCreds();
  if (apply && !creds) {
    console.error('[offload-base64-images] --apply requires CLOUDINARY_* credentials.');
    process.exit(1);
  }

  const db = initAdminDb();
  const collections = collectionArg ? [collectionArg] : [...DEFAULT_COLLECTIONS];
  let docsScanned = 0;
  let uploadedCount = 0;
  let skippedCount = 0;
  let totalBytes = 0;
  const allFindings: Base64Finding[] = [];

  for (const col of collections) {
    const queryRef = limit ? db.collection(col).limit(limit) : db.collection(col);
    const snap = await queryRef.get();
    docsScanned += snap.size;
    for (const docSnap of snap.docs) {
      const findings = collectBase64Findings(col, docSnap.id, docSnap.data());
      if (findings.length === 0) continue;
      for (const f of findings) {
        totalBytes += f.byteLength;
        allFindings.push(f);
      }
    }
  }

  if (dryRun || allFindings.length === 0) {
    console.log('\n=== Base64 Image Offload Summary (DRY-RUN) ===');
    console.log(`Collections scanned : ${collections.join(', ')}`);
    console.log(`Docs scanned        : ${docsScanned}`);
    console.log(`Base64 fields found : ${allFindings.length}`);
    console.log(`Total base64 bytes  : ${totalBytes.toLocaleString('en-IN')}`);
    console.log(`Uploaded / updated  : 0 (dry-run)`);
    console.log(`Skipped / failed    : 0`);
    return;
  }

  const backupPath = writeBackupFile(
    allFindings.map((f) => ({
      collection: f.collection,
      docId: f.docId,
      fieldPath: f.fieldPath,
      byteLength: f.byteLength,
    }))
  );
  console.log(`[offload-base64-images] Backup written: ${backupPath}`);

  // Group findings by doc so each Firestore doc is updated atomically once
  const byDoc = new Map<string, Base64Finding[]>();
  for (const f of allFindings) {
    const key = `${f.collection}::${f.docId}`;
    const list = byDoc.get(key) || [];
    list.push(f);
    byDoc.set(key, list);
  }

  for (const [key, docFindings] of byDoc.entries()) {
    const [col, docId] = key.split('::');
    const docRef = db.collection(col).doc(docId);
    const snap = await docRef.get();
    if (!snap.exists) {
      skippedCount += docFindings.length;
      continue;
    }
    const clone = JSON.parse(JSON.stringify(snap.data() || {})) as Record<string, unknown>;
    let docUpdated = false;
    for (const f of docFindings) {
      if (!f.base64Payload || f.mimeType === 'invalid') {
        console.warn(`[skip invalid] ${col}/${docId}.${f.fieldPath}`);
        skippedCount++;
        continue;
      }
      try {
        const secureUrl = await uploadToCloudinaryIdempotent(creds!, f);
        setNestedFieldValue(clone, f.fieldPath, secureUrl);
        uploadedCount++;
        docUpdated = true;
      } catch (err) {
        console.warn(
          `[skip failed] ${col}/${docId}.${f.fieldPath}:`,
          err instanceof Error ? err.message : err
        );
        skippedCount++;
      }
    }
    if (docUpdated) {
      clone.updatedAt = new Date().toISOString();
      await docRef.set(clone, { merge: true });
    }
  }

  console.log('\n=== Base64 Image Offload Summary (APPLY) ===');
  console.log(`Collections scanned : ${collections.join(', ')}`);
  console.log(`Docs scanned        : ${docsScanned}`);
  console.log(`Base64 fields found : ${allFindings.length}`);
  console.log(`Total bytes saved   : ${totalBytes.toLocaleString('en-IN')}`);
  console.log(`Uploaded / updated  : ${uploadedCount}`);
  console.log(`Skipped / failed    : ${skippedCount}`);
}

main().catch((err) => {
  console.error('[offload-base64-images] fatal:', err);
  process.exit(1);
});
