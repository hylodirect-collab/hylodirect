/**
 * HyloDirect Catalog Image Rollback Script (restores previous default master_items images).
 *
 * Safe by default: runs in --dry-run mode unless --apply is explicitly passed.
 * Never deletes Cloudinary assets unless --delete-cloudinary is explicitly passed with --apply.
 *
 * Usage:
 *   node scripts/catalog-images/rollback.ts                                # dry-run (default)
 *   node scripts/catalog-images/rollback.ts --report scripts/reports/catalog-upload-2026-12-27.json
 *   node scripts/catalog-images/rollback.ts --apply                        # restore Firestore only
 *   node scripts/catalog-images/rollback.ts --apply --delete-cloudinary    # restore + delete uploaded assets
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

interface UploadReportEntry {
  masterItemId: string;
  status: 'dry_run' | 'uploaded' | 'skipped' | 'error';
  reason?: string;
  previousImageUrl?: string;
  previousImages?: string[];
  newImageUrl?: string;
  newImages?: string[];
  cloudinaryFolder?: string;
  backFile?: string;
}

interface UploadReport {
  generatedAt?: string;
  projectId?: string;
  mode?: string;
  entries?: UploadReportEntry[];
}

interface CliOptions {
  reportPath: string | null;
  apply: boolean;
  dryRun: boolean;
  deleteCloudinary: boolean;
}

interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

interface RollbackResultEntry {
  masterItemId: string;
  status: 'dry_run' | 'restored' | 'skipped' | 'error';
  reason?: string;
  fromImageUrl: string;
  restoredImageUrl: string;
  cloudinaryDeleted?: string[];
  cloudinaryErrors?: string[];
}

const REPORTS_DIR = path.resolve('scripts', 'reports');
const BATCH_CHUNK_SIZE = 400;

// Minimal .env.local / .env loader (matches upload.ts; never prints secret values)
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
  return {
    reportPath: getVal('--report') || null,
    apply: apply && !argv.includes('--dry-run'),
    dryRun,
    deleteCloudinary: argv.includes('--delete-cloudinary'),
  };
}

function findLatestUploadReport(): string {
  if (!fs.existsSync(REPORTS_DIR)) {
    throw new Error(`Reports directory not found: ${REPORTS_DIR}`);
  }
  const matches = fs
    .readdirSync(REPORTS_DIR)
    .filter((f) => /^catalog-upload-.*\.json$/i.test(f))
    .sort();
  if (matches.length === 0) {
    throw new Error(`No catalog-upload-*.json reports found in ${REPORTS_DIR}`);
  }
  return path.join(REPORTS_DIR, matches[matches.length - 1]);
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
      // fall through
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

async function destroyCloudinaryAsset(
  creds: CloudinaryCredentials,
  publicId: string
): Promise<{ ok: boolean; result?: string; error?: string }> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const paramsToSign: Record<string, string> = {
    invalidate: 'true',
    public_id: publicId,
    timestamp,
  };
  const signature = signCloudinaryParams(paramsToSign, creds.apiSecret);

  const form = new FormData();
  form.append('public_id', publicId);
  form.append('invalidate', 'true');
  form.append('api_key', creds.apiKey);
  form.append('timestamp', timestamp);
  form.append('signature', signature);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/image/destroy`,
    { method: 'POST', body: form }
  );
  if (!res.ok) {
    return { ok: false, error: `HTTP ${res.status}` };
  }
  const body = (await res.json().catch(() => ({}))) as { result?: string };
  return { ok: body.result === 'ok' || body.result === 'not found', result: body.result };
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

async function main(): Promise<void> {
  loadEnvFiles();
  const opts = parseArgs(process.argv.slice(2));
  const reportFile = opts.reportPath ? path.resolve(opts.reportPath) : findLatestUploadReport();
  if (!fs.existsSync(reportFile)) {
    throw new Error(`Upload report not found: ${reportFile}`);
  }

  const report = JSON.parse(fs.readFileSync(reportFile, 'utf8')) as UploadReport;
  const allEntries = Array.isArray(report.entries) ? report.entries : [];

  const queued = allEntries.filter(
    (e) =>
      Boolean(e?.masterItemId) &&
      !String(e.masterItemId).includes('/') &&
      e.status === 'uploaded' &&
      typeof e.previousImageUrl === 'string' &&
      e.previousImageUrl.trim().length > 0
  );
  const skippedFromReport = allEntries.filter((e) => e.status === 'skipped');

  const cloudCreds = opts.apply && opts.deleteCloudinary ? resolveCloudinaryCredentials() : null;
  if (opts.apply && opts.deleteCloudinary && !cloudCreds) {
    throw new Error(
      'Missing Cloudinary credentials required for --delete-cloudinary (set CLOUDINARY_URL or CLOUDINARY_* in .env.local).'
    );
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    report.projectId ||
    'hylodirect-ea078';

  console.log(
    `[rollback] Mode=${opts.apply ? 'APPLY' : 'DRY-RUN'} | DeleteCloudinary=${opts.apply && opts.deleteCloudinary} | Report=${path.basename(reportFile)} | Queued=${queued.length} | SkippedInReport=${skippedFromReport.length}`
  );

  if (skippedFromReport.length > 0) {
    console.log(
      `[rollback] Note: ${skippedFromReport.length} item(s) had status="skipped" in report (e.g., earlier --limit 5 run already on Cloudinary): ${skippedFromReport
        .map((e) => e.masterItemId)
        .join(', ')}`
    );
  }

  if (opts.dryRun) {
    console.log('\n--- Sample Rollback Preview (first 5) ---');
    for (const item of queued.slice(0, 5)) {
      console.log(
        `  ${item.masterItemId}\n    new:      ${item.newImageUrl || '(unknown)'}\n    restored: ${item.previousImageUrl}`
      );
    }
    console.log(
      `\n[rollback] DRY-RUN complete: ${queued.length} master_items queued for restore. Zero writes executed.`
    );
    return;
  }

  const db = initFirestore();
  const nowIso = new Date().toISOString();
  const results: RollbackResultEntry[] = [];
  const counts = { restored: 0, skipped: 0, error: 0, cloudinaryDeleted: 0, cloudinaryErrors: 0 };

  for (let start = 0; start < queued.length; start += BATCH_CHUNK_SIZE) {
    const chunk = queued.slice(start, start + BATCH_CHUNK_SIZE);
    const batch = db.batch();

    for (const item of chunk) {
      const id = item.masterItemId;
      const prevUrl = String(item.previousImageUrl || '').trim();
      const prevImages = Array.isArray(item.previousImages)
        ? item.previousImages.filter((u): u is string => typeof u === 'string' && Boolean(u.trim()))
        : [];
      const ref = db.collection('master_items').doc(id);

      batch.update(ref, {
        imageUrl: prevUrl,
        images: prevImages.length > 0 ? prevImages : FieldValue.delete(),
        imageSource: 'rollback_default',
        imagesUpdatedAt: nowIso,
      });
    }

    try {
      await batch.commit();
      for (const item of chunk) {
        const entry: RollbackResultEntry = {
          masterItemId: item.masterItemId,
          status: 'restored',
          fromImageUrl: String(item.newImageUrl || ''),
          restoredImageUrl: String(item.previousImageUrl || ''),
        };

        if (opts.deleteCloudinary && cloudCreds) {
          const folder = String(
            item.cloudinaryFolder || `hylodirect/master-catalog/${item.masterItemId}`
          ).replace(/^\/+|\/+$/g, '');
          const publicIds = [`${folder}/1_hero`];
          if (item.backFile || (Array.isArray(item.newImages) && item.newImages.length > 1)) {
            publicIds.push(`${folder}/2_back`);
          }
          const deleted: string[] = [];
          const errors: string[] = [];
          for (const pid of publicIds) {
            const res = await destroyCloudinaryAsset(cloudCreds, pid);
            if (res.ok) {
              deleted.push(pid);
              counts.cloudinaryDeleted++;
            } else {
              errors.push(`${pid}: ${res.error || res.result || 'failed'}`);
              counts.cloudinaryErrors++;
            }
          }
          entry.cloudinaryDeleted = deleted;
          if (errors.length > 0) entry.cloudinaryErrors = errors;
        }

        results.push(entry);
        counts.restored++;
      }
      console.log(
        `[rollback] Batch ${Math.floor(start / BATCH_CHUNK_SIZE) + 1} committed (${Math.min(start + chunk.length, queued.length)}/${queued.length})`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      for (const item of chunk) {
        results.push({
          masterItemId: item.masterItemId,
          status: 'error',
          reason: msg,
          fromImageUrl: String(item.newImageUrl || ''),
          restoredImageUrl: String(item.previousImageUrl || ''),
        });
        counts.error++;
      }
    }
  }

  for (const skipped of skippedFromReport) {
    results.push({
      masterItemId: skipped.masterItemId,
      status: 'skipped',
      reason: skipped.reason || 'skipped in source upload report',
      fromImageUrl: String(skipped.newImageUrl || ''),
      restoredImageUrl: String(skipped.previousImageUrl || ''),
    });
    counts.skipped++;
  }

  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const outPath = path.join(REPORTS_DIR, `catalog-rollback-${nowIso.slice(0, 10)}.json`);
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        generatedAt: nowIso,
        projectId,
        sourceReport: path.relative(process.cwd(), reportFile),
        deleteCloudinary: opts.deleteCloudinary,
        counts,
        entries: results,
      },
      null,
      2
    ),
    'utf8'
  );

  console.log(`[rollback] Summary: ${JSON.stringify(counts)}`);
  console.log(`[rollback] Rollback report: ${outPath}`);
  if (counts.error > 0 || counts.cloudinaryErrors > 0) {
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  console.error('[rollback] ERROR:', err instanceof Error ? err.message : err);
  process.exit(1);
});
