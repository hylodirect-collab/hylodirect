/**
 * HyloDirect Phase 2 Safe Batch Catalog Image Uploader (Cloudinary + Firestore).
 *
 * Safe by default: runs in --dry-run mode unless --apply is explicitly passed.
 * Zero extra packages: uses firebase-admin + Node built-in crypto/fetch/FormData.
 *
 * Usage:
 *   node scripts/catalog-images/upload.ts                                    # dry-run (default)
 *   node scripts/catalog-images/upload.ts --input scripts/catalog-images/review --limit 5 --apply
 *   node scripts/catalog-images/upload.ts --batch-size 25 --apply            # full approved batch
 *   node scripts/catalog-images/upload.ts --force --apply                    # re-upload existing Cloudinary URLs
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

interface ApprovedItem {
  masterItemId: string;
  nameEn?: string;
  brand?: string;
  barcode?: string;
  packSize?: string;
  sourceApi?: string;
  cloudinaryFolder?: string;
  heroPath?: string;
  backPath?: string;
}

interface CliOptions {
  input: string;
  apply: boolean;
  dryRun: boolean;
  batchSize: number;
  limit: number | null;
  force: boolean;
}

interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

interface ReportEntry {
  masterItemId: string;
  status: 'dry_run' | 'uploaded' | 'skipped' | 'error';
  reason?: string;
  previousImageUrl: string;
  previousImages: string[];
  newImageUrl?: string;
  newImages?: string[];
  cloudinaryFolder?: string;
  heroFile?: string;
  backFile?: string;
}

const CATALOG_IMAGES_DIR = path.resolve('scripts', 'catalog-images');
const DEFAULT_INPUT_DIR = path.join(CATALOG_IMAGES_DIR, 'review');

// Minimal .env.local / .env loader (matches export-master-items.mjs; never prints secret values)
function loadEnvFiles(): void {
  for (const envFile of ['.env.local', '.env']) {
    if (!fs.existsSync(envFile)) continue;
    for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m || process.env[m[1]]) continue;
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}

function parseArgs(argv: string[]): CliOptions {
  const getVal = (flag: string): string | undefined => {
    const eq = argv.find((a) => a.startsWith(`${flag}=`));
    if (eq) return eq.slice(flag.length + 1);
    const idx = argv.indexOf(flag);
    if (idx !== -1 && argv[idx + 1] && !argv[idx + 1].startsWith('--')) {
      return argv[idx + 1];
    }
    return undefined;
  };

  const apply = argv.includes('--apply');
  const dryRun = !apply || argv.includes('--dry-run');
  const rawBatch = Number(getVal('--batch-size') ?? '25');
  const rawLimit = getVal('--limit');
  const parsedLimit = rawLimit !== undefined ? Number(rawLimit) : null;

  return {
    input: getVal('--input') || DEFAULT_INPUT_DIR,
    apply: apply && !argv.includes('--dry-run'),
    dryRun,
    batchSize: Number.isFinite(rawBatch) && rawBatch >= 1 ? Math.floor(rawBatch) : 25,
    limit:
      parsedLimit !== null && Number.isFinite(parsedLimit) && parsedLimit >= 1
        ? Math.floor(parsedLimit)
        : null,
    force: argv.includes('--force'),
  };
}

function resolveCloudinaryCredentials(): CloudinaryCredentials | null {
  const cloudinaryUrl = (process.env.CLOUDINARY_URL || '').trim();
  if (cloudinaryUrl.startsWith('cloudinary://')) {
    try {
      const parsed = new URL(cloudinaryUrl);
      const apiKey = decodeURIComponent(parsed.username || '').trim();
      const apiSecret = decodeURIComponent(parsed.password || '').trim();
      const cloudName = (parsed.hostname || '').trim();
      if (cloudName && apiKey && apiSecret) {
        return { cloudName, apiKey, apiSecret };
      }
    } catch {
      // fall through to explicit env variables
    }
  }

  const cloudName = (
    process.env.CLOUDINARY_CLOUD_NAME ||
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ||
    ''
  ).trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
  if (cloudName && apiKey && apiSecret) {
    return { cloudName, apiKey, apiSecret };
  }
  return null;
}

function signCloudinaryParams(params: Record<string, string>, apiSecret: string): string {
  const canonical = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1').update(`${canonical}${apiSecret}`).digest('hex');
}

function buildDeliveryUrl(secureUrl: string): string {
  const marker = '/image/upload/';
  if (!secureUrl.includes(marker)) return secureUrl;
  const idx = secureUrl.indexOf(marker);
  const prefix = secureUrl.slice(0, idx + marker.length);
  const rest = secureUrl.slice(idx + marker.length);
  if (rest.startsWith('f_auto,q_auto/')) return secureUrl;
  return `${prefix}f_auto,q_auto/${rest}`;
}

function sanitizeFolder(raw: string | undefined, masterItemId: string): string {
  const fallback = `hylodirect/master-catalog/${masterItemId}`;
  const candidate = String(raw || '').trim().replace(/^\/+|\/+$/g, '');
  if (!candidate || candidate.includes('..') || !/^hylodirect\/[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)*$/i.test(candidate)) {
    return fallback;
  }
  return candidate;
}

function resolveLocalImagePath(relOrAbs: string | undefined): string | null {
  if (!relOrAbs || !relOrAbs.trim()) return null;
  const cleaned = relOrAbs.trim();
  if (path.isAbsolute(cleaned)) return cleaned;
  return path.resolve(CATALOG_IMAGES_DIR, cleaned);
}

function loadApprovedItems(inputPath: string): { items: ApprovedItem[]; sourceFiles: string[] } {
  const absInput = path.resolve(inputPath);
  if (!fs.existsSync(absInput)) {
    throw new Error(`Input path not found: ${absInput}`);
  }

  const stat = fs.statSync(absInput);
  const files = stat.isDirectory()
    ? fs
        .readdirSync(absInput)
        .filter((f) => /^approved.*\.json$/i.test(f))
        .sort()
        .map((f) => path.join(absInput, f))
    : [absInput];

  if (files.length === 0) {
    throw new Error(`No approved*.json files found in ${absInput}`);
  }

  const byId = new Map<string, ApprovedItem>();
  for (const file of files) {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as
      | ApprovedItem[]
      | { items?: ApprovedItem[] };
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.items) ? parsed.items : [];
    for (const row of list) {
      const id = String(row?.masterItemId || '').trim();
      if (!id || id.includes('/')) continue;
      if (!byId.has(id)) {
        byId.set(id, { ...row, masterItemId: id });
      }
    }
  }

  return { items: Array.from(byId.values()), sourceFiles: files };
}

function initFirestore(): FirebaseFirestore.Firestore {
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    'hylodirect-ea078';

  if (!getApps().length) {
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
    const saRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.FIREBASE_SERVICE_ACCOUNT_KEY;

    if (saRaw) {
      const decoded = saRaw.trim().startsWith('{')
        ? saRaw
        : Buffer.from(saRaw, 'base64').toString('utf8');
      initializeApp({ credential: cert(JSON.parse(decoded)), projectId });
    } else if (clientEmail && privateKey) {
      initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), projectId });
    } else {
      initializeApp({ credential: applicationDefault(), projectId });
    }
  }

  return getFirestore();
}

async function uploadToCloudinary(
  creds: CloudinaryCredentials,
  filePath: string,
  folder: string,
  publicId: '1_hero' | '2_back'
): Promise<string> {
  const buffer = fs.readFileSync(filePath);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const paramsToSign: Record<string, string> = {
    folder,
    format: 'webp',
    invalidate: 'true',
    overwrite: 'true',
    public_id: publicId,
    timestamp,
  };
  const signature = signCloudinaryParams(paramsToSign, creds.apiSecret);

  const formData = new FormData();
  formData.append('file', new Blob([new Uint8Array(buffer)], { type: 'image/webp' }), `${publicId}.webp`);
  formData.append('api_key', creds.apiKey);
  formData.append('timestamp', timestamp);
  formData.append('folder', folder);
  formData.append('public_id', publicId);
  formData.append('format', 'webp');
  formData.append('overwrite', 'true');
  formData.append('invalidate', 'true');
  formData.append('signature', signature);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/image/upload`,
    { method: 'POST', body: formData }
  );
  if (!res.ok) {
    throw new Error(`Cloudinary upload failed for ${folder}/${publicId} (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { secure_url?: string };
  if (!data.secure_url) {
    throw new Error(`Cloudinary returned no secure_url for ${folder}/${publicId}`);
  }
  return buildDeliveryUrl(data.secure_url);
}

function getTodayDateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

async function main(): Promise<void> {
  loadEnvFiles();
  const opts = parseArgs(process.argv.slice(2));
  const { items: allItems, sourceFiles } = loadApprovedItems(opts.input);
  const items = opts.limit ? allItems.slice(0, opts.limit) : allItems;

  const creds = resolveCloudinaryCredentials();
  if (opts.apply && !creds) {
    throw new Error(
      'Missing Cloudinary credentials. Set CLOUDINARY_URL or CLOUDINARY_CLOUD_NAME + CLOUDINARY_API_KEY + CLOUDINARY_API_SECRET in .env.local.'
    );
  }
  const previewCloudName =
    creds?.cloudName || process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || '<cloud-name>';

  const db = initFirestore();
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    'hylodirect-ea078';

  console.log(
    `[upload] Mode=${opts.apply ? 'APPLY' : 'DRY-RUN'} | Project=${projectId} | Files=${sourceFiles.length} | Deduplicated=${allItems.length} | Selected=${items.length} | BatchSize=${opts.batchSize} | Force=${opts.force}`
  );

  const reportEntries: ReportEntry[] = [];
  const counts = { dry_run: 0, uploaded: 0, skipped: 0, error: 0 };
  const nowIso = new Date().toISOString();

  for (let start = 0; start < items.length; start += opts.batchSize) {
    const chunk = items.slice(start, start + opts.batchSize);
    const refs = chunk.map((item) => db.collection('master_items').doc(item.masterItemId));
    const snaps = await db.getAll(...refs);

    for (let idx = 0; idx < chunk.length; idx++) {
      const item = chunk[idx];
      const snap = snaps[idx];
      const id = item.masterItemId;

      if (!snap.exists) {
        reportEntries.push({
          masterItemId: id,
          status: 'skipped',
          reason: 'master_items doc not found in Firestore',
          previousImageUrl: '',
          previousImages: [],
        });
        counts.skipped++;
        continue;
      }

      const data = snap.data() || {};
      const previousImageUrl = String(data.imageUrl || '').trim();
      const previousImages = Array.isArray(data.images)
        ? data.images.filter((u): u is string => typeof u === 'string')
        : [];

      if (!opts.force && previousImageUrl.includes('res.cloudinary.com')) {
        reportEntries.push({
          masterItemId: id,
          status: 'skipped',
          reason: 'already on res.cloudinary.com (use --force to re-upload)',
          previousImageUrl,
          previousImages,
        });
        counts.skipped++;
        continue;
      }

      const heroAbs = resolveLocalImagePath(item.heroPath || `studio/${id}_1_hero.webp`);
      if (!heroAbs || !fs.existsSync(heroAbs)) {
        reportEntries.push({
          masterItemId: id,
          status: 'skipped',
          reason: `missing local hero file (${item.heroPath || `studio/${id}_1_hero.webp`})`,
          previousImageUrl,
          previousImages,
          heroFile: heroAbs || '',
        });
        counts.skipped++;
        continue;
      }

      const backCandidate = item.backPath ? resolveLocalImagePath(item.backPath) : null;
      const backAbs = backCandidate && fs.existsSync(backCandidate) ? backCandidate : null;
      const folder = sanitizeFolder(item.cloudinaryFolder, id);

      if (!opts.apply) {
        const previewHero = `https://res.cloudinary.com/${previewCloudName}/image/upload/f_auto,q_auto/${folder}/1_hero.webp`;
        const previewImages = backAbs
          ? [
              previewHero,
              `https://res.cloudinary.com/${previewCloudName}/image/upload/f_auto,q_auto/${folder}/2_back.webp`,
            ]
          : [previewHero];
        reportEntries.push({
          masterItemId: id,
          status: 'dry_run',
          previousImageUrl,
          previousImages,
          newImageUrl: previewHero,
          newImages: previewImages,
          cloudinaryFolder: folder,
          heroFile: path.relative(process.cwd(), heroAbs),
          ...(backAbs ? { backFile: path.relative(process.cwd(), backAbs) } : {}),
        });
        counts.dry_run++;
        continue;
      }

      try {
        const heroUrl = await uploadToCloudinary(creds!, heroAbs, folder, '1_hero');
        const newImages = [heroUrl];
        if (backAbs) {
          const backUrl = await uploadToCloudinary(creds!, backAbs, folder, '2_back');
          newImages.push(backUrl);
        }

        await snap.ref.set(
          {
            imageUrl: heroUrl,
            images: newImages,
            imageSource: 'studio_pipeline',
            imagesUpdatedAt: nowIso,
          },
          { merge: true }
        );

        reportEntries.push({
          masterItemId: id,
          status: 'uploaded',
          previousImageUrl,
          previousImages,
          newImageUrl: heroUrl,
          newImages,
          cloudinaryFolder: folder,
          heroFile: path.relative(process.cwd(), heroAbs),
          ...(backAbs ? { backFile: path.relative(process.cwd(), backAbs) } : {}),
        });
        counts.uploaded++;
      } catch (err) {
        reportEntries.push({
          masterItemId: id,
          status: 'error',
          reason: err instanceof Error ? err.message : String(err),
          previousImageUrl,
          previousImages,
          cloudinaryFolder: folder,
        });
        counts.error++;
      }
    }

    const doneSoFar = Math.min(start + chunk.length, items.length);
    console.log(`[upload] Batch ${Math.floor(start / opts.batchSize) + 1} complete (${doneSoFar}/${items.length})`);
  }

  const reportDir = path.resolve('scripts', 'reports');
  fs.mkdirSync(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, `catalog-upload-${getTodayDateStamp()}.json`);
  fs.writeFileSync(
    reportPath,
    JSON.stringify(
      {
        generatedAt: nowIso,
        projectId,
        mode: opts.apply ? 'apply' : 'dry-run',
        force: opts.force,
        sourceFiles: sourceFiles.map((f) => path.relative(process.cwd(), f)),
        counts,
        entries: reportEntries,
      },
      null,
      2
    ),
    'utf8'
  );

  console.log(`[upload] Summary: ${JSON.stringify(counts)}`);
  console.log(`[upload] Rollback report: ${reportPath}`);
  if (opts.dryRun) {
    console.log('[upload] DRY-RUN complete — zero Cloudinary uploads and zero Firestore writes.');
  }
  if (counts.error > 0) {
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  console.error('[upload] ERROR:', err instanceof Error ? err.message : err);
  process.exit(1);
});
