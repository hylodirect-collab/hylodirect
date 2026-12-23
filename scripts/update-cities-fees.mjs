#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const allowProd = args.includes('--allow-prod');
const cityArg = args.find((a) => a.startsWith('--city='))?.split('=')[1] || 'shiggaon';
const feeArg = args.find((a) => a.startsWith('--fee='))?.split('=')[1];
const autoCancelArg = args.find((a) => a.startsWith('--auto-cancel='))?.split('=')[1];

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

loadEnvLocal();
if (process.env.NODE_ENV === 'production' && !allowProd) {
  console.error('[update-cities-fees] Refusing execution with NODE_ENV=production without --allow-prod.');
  process.exit(1);
}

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

const db = getFirestore();
const cityId = cityArg.trim().toLowerCase();
const ref = db.collection('cities').doc(cityId);
const snap = await ref.get();
if (!snap.exists) {
  console.error(`[update-cities-fees] City "${cityId}" not found.`);
  process.exit(1);
}

const patch = {
  updatedAt: new Date().toISOString(),
};
if (feeArg !== undefined) {
  const fee = Math.max(0, Math.min(500, Number(feeArg)));
  if (!Number.isFinite(fee)) {
    console.error('[update-cities-fees] Invalid --fee value.');
    process.exit(1);
  }
  patch.systemDeliveryFee = fee;
}
if (autoCancelArg !== undefined) {
  const mins = Math.max(5, Math.min(60, Math.floor(Number(autoCancelArg))));
  if (!Number.isFinite(mins)) {
    console.error('[update-cities-fees] Invalid --auto-cancel value.');
    process.exit(1);
  }
  patch.autoCancelMinutes = mins;
}

if (dryRun) {
  console.log('[update-cities-fees] Dry run:', { cityId, patch });
} else {
  await ref.set(patch, { merge: true });
  await db
    .collection('platform_settings')
    .doc('public_config_meta')
    .set({ version: String(Date.now()), updatedAt: new Date().toISOString(), reason: `cli_city_${cityId}` }, { merge: true });
  console.log('[update-cities-fees] Updated city rules:', { cityId, patch });
}
