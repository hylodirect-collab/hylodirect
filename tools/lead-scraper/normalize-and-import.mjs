#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');
const require = createRequire(path.join(repoRoot, 'package.json'));

const DEFAULT_NATIONAL_CHAIN_BLOCKLIST = [
  'reliance fresh',
  'reliance smart',
  'jiomart',
  'dmart',
  'd-mart',
  'more megastore',
  'spencer',
  'apollo pharmacy',
  'medplus',
  'domino',
  'pizza hut',
  'kfc',
  'mcdonald',
  'blinkit',
  'zepto',
  'instamart',
  'bigbasket',
  'amazon',
  'flipkart',
];

function parseArgs(argv) {
  const args = {
    town: '',
    input: '',
    dryRun: false,
    incremental: false,
    noWebsiteOnly: false,
    minRating: 0,
  };
  for (const arg of argv) {
    if (arg.startsWith('--town=')) args.town = arg.slice(7).trim().toLowerCase();
    else if (arg.startsWith('--input=')) args.input = arg.slice(8).trim();
    else if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--incremental') args.incremental = true;
    else if (arg === '--no-website') args.noWebsiteOnly = true;
    else if (arg.startsWith('--min-rating=')) args.minRating = Number(arg.slice(13)) || 0;
  }
  return args;
}

function parseCsvLine(line) {
  const cells = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells;
}

function readLeadRecords(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (!raw) return [];
  if (filePath.endsWith('.jsonl') || filePath.endsWith('.ndjson')) {
    return raw
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  }
  if (filePath.endsWith('.json')) {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  }

  // CSV parser supporting multiline-free gosom CSV output
  const lines = raw.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    const rec = {};
    for (let j = 0; j < headers.length; j++) {
      rec[headers[j]] = values[j] ?? '';
    }
    rows.push(rec);
  }
  return rows;
}

export function normalizeIndianPhoneE164(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0091')) digits = digits.slice(4);
  else if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return '';
  return `+91${digits}`;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function mapCategoryToVertical(categoryText, titleText) {
  const s = `${categoryText || ''} ${titleText || ''}`.toLowerCase();
  if (/pharmacy|medical|chemist|clinic|health|drug|ayurved|ಮೆಡಿಕಲ್/.test(s)) return 'pharmacy_health';
  if (/bakery|dairy|milk|sweet|cake|ice cream|ಬೇಕರಿ|ಹಾಲು/.test(s)) return 'dairy_bakery';
  if (/hotel|tiffin|restaurant|cafe|darshini|tea|snack|mess|ಹೋಟೆಲ್/.test(s)) return 'hotels_tiffins';
  if (/vegetable|fruit|produce|organic|farm|ತರಕಾರಿ|ಹಣ್ಣು/.test(s)) return 'farm_fresh';
  if (/hardware|electric|plumb|paint|cement|tool|ಹಾರ್ಡ್/.test(s)) return 'hardware_electricals';
  if (/stationery|book|xerox|print|school|ಸ್ಟೇಷನರಿ/.test(s)) return 'stationery_books';
  if (/kirana|grocery|provision|supermarket|rice|grain|ಕಿರಾಣಿ|ದಿನಸಿ/.test(s)) return 'kirana_groceries';
  return 'home_general';
}

function deriveLeadId(placeId, phoneE164, name, address) {
  const seed = placeId
    ? `place:${placeId}`
    : `fallback:${phoneE164}:${String(name || '').toLowerCase()}:${String(address || '').toLowerCase()}`;
  return `lead_${crypto.createHash('sha1').update(seed).digest('hex').slice(0, 20)}`;
}

async function collectProjectedDocs(colRef, selectFields) {
  const docs = [];
  let lastDoc = null;
  while (true) {
    let q = colRef.select(...selectFields).limit(50);
    if (lastDoc) q = q.startAfter(lastDoc);
    const snap = await q.get();
    if (snap.empty) break;
    docs.push(...snap.docs);
    lastDoc = snap.docs[snap.docs.length - 1];
    if (snap.size < 50) break;
  }
  return docs;
}

function initFirebaseAdmin() {
  const { initializeApp, getApps, cert } = require('firebase-admin/app');
  const { getFirestore } = require('firebase-admin/firestore');
  if (!getApps().length) {
    const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim()?.replace(/\\n/g, '\n');
    if (projectId && clientEmail && privateKey) {
      initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
    } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      initializeApp();
    } else {
      throw new Error(
        'Missing Firebase Admin credentials. Set FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY or GOOGLE_APPLICATION_CREDENTIALS.'
      );
    }
  }
  return getFirestore();
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.town) {
    console.error(
      'Usage: node normalize-and-import.mjs --town=<town> [--input=<file>] [--dry-run] [--incremental] [--no-website] [--min-rating=4.0]'
    );
    process.exit(1);
  }

  const townPath = path.join(__dirname, 'towns', `${args.town}.json`);
  if (!fs.existsSync(townPath)) {
    console.error(`Town config not found: ${townPath}`);
    process.exit(1);
  }
  const town = JSON.parse(fs.readFileSync(townPath, 'utf8'));
  const cityId = String(town.city || args.town).trim().toLowerCase();
  const allowedPincodes = new Set((town.pincodes || []).map((p) => String(p).trim()));

  const inputPath = args.input
    ? path.resolve(args.input)
    : path.join(__dirname, 'data', 'leads', `${cityId}-raw.csv`);
  if (!fs.existsSync(inputPath)) {
    console.error(`Lead file not found: ${inputPath}`);
    process.exit(1);
  }

  const rawRows = readLeadRecords(inputPath);
  const normalized = [];
  const rejectedReasons = {
    noPhone: 0,
    closed: 0,
    nationalChain: 0,
    outsideRadiusOrPincode: 0,
    filteredByFlags: 0,
  };
  const seenKeys = new Set();

  for (const row of rawRows) {
    const status = String(row.status || row.business_status || row.businessStatus || '').toUpperCase();
    if (status === 'CLOSED_PERMANENTLY' || status === 'PERMANENTLY_CLOSED') {
      rejectedReasons.closed++;
      continue;
    }

    const name = String(row.title || row.name || '').trim();
    if (!name) continue;
    const lowerName = name.toLowerCase();
    if (DEFAULT_NATIONAL_CHAIN_BLOCKLIST.some((chain) => lowerName.includes(chain))) {
      rejectedReasons.nationalChain++;
      continue;
    }

    const phoneE164 = normalizeIndianPhoneE164(
      String(row.phone || row.nationalPhoneNumber || row.phone_number || '')
    );
    if (!phoneE164) {
      rejectedReasons.noPhone++;
      continue;
    }

    const address = String(row.address || row.complete_address || row.formattedAddress || '').trim();
    const pincodeMatch =
      String(row.pincode || row.postal_code || '').match(/\b\d{6}\b/)?.[0] ||
      address.match(/\b\d{6}\b/)?.[0] ||
      '';

    const lat = Number(row.latitude ?? row.lat);
    const lng = Number(row.longitude ?? row.lng ?? row.lon);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0;

    if (allowedPincodes.size > 0 && pincodeMatch && !allowedPincodes.has(pincodeMatch)) {
      rejectedReasons.outsideRadiusOrPincode++;
      continue;
    }
    if (
      hasCoords &&
      Number.isFinite(Number(town.lat)) &&
      Number.isFinite(Number(town.lng)) &&
      Number(town.radiusKm) > 0
    ) {
      const distKm = haversineKm(Number(town.lat), Number(town.lng), lat, lng);
      if (distKm > Number(town.radiusKm)) {
        rejectedReasons.outsideRadiusOrPincode++;
        continue;
      }
    }

    const website = String(row.website || row.web_site || '').trim();
    const rating = Number(row.review_rating ?? row.rating ?? 0) || 0;
    const reviewCount = Number(row.review_count ?? row.reviews ?? 0) || 0;
    const noWebsite = !website;

    if (args.noWebsiteOnly && !noWebsite) {
      rejectedReasons.filteredByFlags++;
      continue;
    }
    if (args.minRating > 0 && rating < args.minRating) {
      rejectedReasons.filteredByFlags++;
      continue;
    }

    const placeId = String(row.place_id || row.placeId || row.cid || '').trim();
    const googleMapsUrl = String(row.link || row.googleMapsUrl || row.url || '').trim();
    const categoryRaw = String(row.category || row.categories || row.main_category || '').trim();
    const vertical = mapCategoryToVertical(categoryRaw, name);
    const leadId = deriveLeadId(placeId, phoneE164, name, address);

    const dedupeKey = placeId || phoneE164;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    let priorityScore = 40;
    if (noWebsite) priorityScore += 25;
    if (rating >= 4.0) priorityScore += 20;
    if (reviewCount >= 15) priorityScore += 10;
    if (pincodeMatch && allowedPincodes.has(pincodeMatch)) priorityScore += 5;
    priorityScore = Math.min(100, priorityScore);

    normalized.push({
      id: leadId,
      city: cityId,
      placeId,
      name,
      categoryRaw,
      vertical,
      phoneE164,
      address,
      pincode: pincodeMatch || [...allowedPincodes][0] || '',
      lat: hasCoords ? Number(lat.toFixed(6)) : null,
      lng: hasCoords ? Number(lng.toFixed(6)) : null,
      googleMapsUrl,
      website,
      noWebsite,
      rating,
      reviewCount,
      isPriorityLead: noWebsite && rating >= 4.0,
      leadPriorityScore: priorityScore,
    });
  }

  console.log(`[normalizer] Raw rows: ${rawRows.length}, Valid unique leads: ${normalized.length}`);
  console.log('[normalizer] Filtered out:', rejectedReasons);

  if (args.dryRun) {
    console.log('[normalizer] --dry-run sample (top 5):');
    console.log(JSON.stringify(normalized.slice(0, 5), null, 2));
    return;
  }

  const db = initFirebaseAdmin();

  // Projected Spark-safe dedupe against live/existing stores
  const storeDocs = await collectProjectedDocs(db.collection('stores'), [
    'phone',
    'place.googlePlaceId',
    'place.phone',
    'place.normalizedPhone',
  ]);
  const livePlaceIds = new Set();
  const livePhones = new Set();
  for (const doc of storeDocs) {
    const d = doc.data();
    const gpId = String(d?.place?.googlePlaceId || '').trim();
    if (gpId) livePlaceIds.add(gpId);
    for (const candidate of [d?.phone, d?.place?.phone, d?.place?.normalizedPhone]) {
      const e164 = normalizeIndianPhoneE164(String(candidate || ''));
      if (e164) livePhones.add(e164);
    }
  }

  const existingLeadsMap = new Map();
  if (args.incremental) {
    const existingLeadDocs = await collectProjectedDocs(
      db.collection('seller_leads').where('city', '==', cityId),
      ['placeId', 'leadStatus', 'optedOut']
    );
    for (const doc of existingLeadDocs) {
      existingLeadsMap.set(doc.id, doc.data());
    }
  }

  let skippedExistingStore = 0;
  let skippedIncremental = 0;
  let upserted = 0;
  const nowIso = new Date().toISOString();

  const toWrite = [];
  for (const lead of normalized) {
    if ((lead.placeId && livePlaceIds.has(lead.placeId)) || livePhones.has(lead.phoneE164)) {
      skippedExistingStore++;
      continue;
    }
    const prev = existingLeadsMap.get(lead.id);
    if (
      prev &&
      (prev.optedOut === true ||
        ['contacted', 'interested', 'onboarding_started', 'converted', 'rejected'].includes(
          String(prev.leadStatus || '')
        ))
    ) {
      skippedIncremental++;
      continue;
    }
    toWrite.push(lead);
  }

  for (let i = 0; i < toWrite.length; i += 400) {
    const batch = db.batch();
    for (const lead of toWrite.slice(i, i + 400)) {
      const ref = db.collection('seller_leads').doc(lead.id);
      batch.set(
        ref,
        {
          ...lead,
          leadStatus: 'new',
          optedOut: false,
          outreachHistory: [],
          source: 'gosom_google_maps',
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );
      upserted++;
    }
    await batch.commit();
  }

  console.log(
    `[normalizer] Done! Upserted: ${upserted}, Skipped existing stores: ${skippedExistingStore}, Skipped active/opted-out incremental leads: ${skippedIncremental}`
  );
}

main().catch((err) => {
  console.error('[normalizer] Fatal error:', err);
  process.exit(1);
});
