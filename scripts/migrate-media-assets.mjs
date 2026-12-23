#!/usr/bin/env node
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { FieldPath, FieldValue, getFirestore } from 'firebase-admin/firestore';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const stripBase64 = args.includes('--strip-base64');
const limitArg = args.find((a) => a.startsWith('--limit='));
const cursorArg = args.find((a) => a.startsWith('--cursor='));
const limit = Math.min(50, Math.max(1, Number(limitArg?.split('=')[1] || 20)));
const startCursor = cursorArg ? cursorArg.split('=')[1] : '';

function loadEnvLocal() {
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

function getCloudinaryCreds() {
  const rawUrl = (process.env.CLOUDINARY_URL || '').trim();
  if (rawUrl.startsWith('cloudinary://')) {
    const u = new URL(rawUrl);
    if (u.hostname && u.username && u.password) {
      return {
        cloudName: u.hostname,
        apiKey: decodeURIComponent(u.username),
        apiSecret: decodeURIComponent(u.password),
      };
    }
  }
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
}

function initAdminFirestore() {
  loadEnvLocal();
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

function signCloudinary(params, apiSecret) {
  const base = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return createHash('sha1').update(`${base}${apiSecret}`).digest('hex');
}

async function uploadBufferToCloudinary(creds, assetId, base64Data, mimeType) {
  const buffer = Buffer.from(base64Data, 'base64');
  const timestamp = String(Math.floor(Date.now() / 1000));
  const folder = 'hylodirect/legacy';
  const signature = signCloudinary({ folder, public_id: assetId, timestamp }, creds.apiSecret);
  const body = new FormData();
  body.append('file', new Blob([buffer], { type: mimeType || 'image/webp' }), `${assetId}.webp`);
  body.append('api_key', creds.apiKey);
  body.append('timestamp', timestamp);
  body.append('folder', folder);
  body.append('public_id', assetId);
  body.append('signature', signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/image/upload`, {
    method: 'POST',
    body,
  });
  if (!res.ok) {
    throw new Error(`Cloudinary HTTP ${res.status}`);
  }
  const json = await res.json();
  const url = String(json.secure_url || '');
  if (!url) throw new Error('Cloudinary missing secure_url');
  const thumbUrl = url.replace('/image/upload/', '/image/upload/w_240,c_limit,f_auto,q_auto/');
  return { url, thumbUrl, publicId: String(json.public_id || `${folder}/${assetId}`) };
}

async function main() {
  const db = initAdminFirestore();
  const creds = getCloudinaryCreds();
  if (!dryRun && !creds) {
    throw new Error('Configure CLOUDINARY_* env vars before running live migration (or pass --dry-run).');
  }

  let q = db.collection('media_assets').orderBy(FieldPath.documentId()).limit(limit);
  if (startCursor) {
    const cSnap = await db.collection('media_assets').doc(startCursor).get();
    if (cSnap.exists) q = q.startAfter(cSnap);
  }

  const snap = await q.get();
  if (snap.empty) {
    console.log(JSON.stringify({ processed: 0, migrated: 0, nextCursor: null }));
    return;
  }

  let migrated = 0;
  let stripped = 0;
  for (const doc of snap.docs) {
    const data = doc.data();
    const existingMigratedUrl = typeof data.migratedUrl === 'string' ? data.migratedUrl : '';
    const detailBase64 = typeof data.detailBase64 === 'string' ? data.detailBase64 : '';

    if (dryRun) {
      console.log(`[dry-run] asset=${doc.id} hasMigrated=${Boolean(existingMigratedUrl)} hasBase64=${Boolean(detailBase64)}`);
      continue;
    }

    if (!existingMigratedUrl && detailBase64) {
      const uploaded = await uploadBufferToCloudinary(creds, doc.id, detailBase64, data.mimeType);
      await doc.ref.set(
        {
          migratedUrl: uploaded.url,
          migratedThumbUrl: uploaded.thumbUrl,
          cloudinaryPublicId: uploaded.publicId,
          migratedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      migrated++;
    } else if (stripBase64 && existingMigratedUrl && detailBase64) {
      await doc.ref.update({
        detailBase64: FieldValue.delete(),
        thumbBase64: FieldValue.delete(),
        base64StrippedAt: new Date().toISOString(),
      });
      stripped++;
    }
  }

  const lastDoc = snap.docs[snap.docs.length - 1];
  console.log(
    JSON.stringify({
      processed: snap.size,
      migrated,
      stripped,
      nextCursor: snap.size === limit ? lastDoc.id : null,
      dryRun,
    })
  );
}

main().catch((err) => {
  console.error('[migrate-media-assets] failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
