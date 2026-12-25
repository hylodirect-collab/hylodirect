/**
 * HyloDirect Phase 1 Master Library & Store Inventory Remediation Script.
 *
 * Safe by default: runs in --dry-run mode unless --apply is explicitly passed.
 *
 * Usage:
 *   node scripts/remediate-phase1.ts                              # dry-run (default)
 *   node scripts/remediate-phase1.ts --dry-run --use-gcloud         # dry-run via gcloud REST
 *   node scripts/remediate-phase1.ts --apply                        # archive test data + backfill barcodes
 *   node scripts/remediate-phase1.ts --apply --mode=delete          # hard-delete quarantined test docs after backup
 *
 * Options:
 *   --dry-run                Preview actions without mutating Firestore (default)
 *   --apply                  Write backup JSON, then execute planned mutations
 *   --mode=archive|delete    Quarantine action for test/e2e docs (default: archive)
 *   --env-file=<path>        Env file path for firebase-admin creds (default: .env.local)
 *   --backup-out=<path>      Safety backup JSON output path
 *   --project=<projectId>    GCP/Firebase project ID (for --use-gcloud fallback)
 *   --use-gcloud             Use Firestore REST API with `gcloud auth print-access-token`
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

type DocData = Record<string, unknown>;
type FirestoreLike = {
  collection(name: string): {
    get(): Promise<{ docs: Array<{ id: string; data(): DocData }> }>;
    doc(id: string): unknown;
  };
  batch(): {
    set(ref: unknown, data: DocData, opts?: { merge?: boolean }): void;
    delete(ref: unknown): void;
    commit(): Promise<unknown>;
  };
};
type StoredDoc = { id: string; data: DocData };
type QuarantineMode = 'archive' | 'delete';

interface CliOptions {
  apply: boolean;
  dryRun: boolean;
  mode: QuarantineMode;
  envFile: string;
  backupOut: string;
  projectId: string;
  useGcloud: boolean;
}

interface MislinkedItemReport {
  storeItemId: string;
  storeItemNameEn: string;
  storeItemBrand: string;
  storeItemUnit: string;
  storeItemMrp: number | null;
  storeItemBarcode: string;
  isTestData: boolean;
  currentMasterItemId: string;
  currentMasterNameEn: string;
  currentMasterUnit: string;
  currentMasterSuggestedMrp: number | null;
  reason: string;
  suggestedFix: string;
}

interface ConflictReport {
  testMasterItemId: string;
  testMasterNameEn: string;
  referencingStoreItemIds: string[];
}

interface BarcodeBackfillItem {
  docId: string;
  nameEn: string;
  code: string;
  length: number;
}

interface FlaggedBarcodeItem {
  docId: string;
  nameEn: string;
  extractedCode: string;
  reason: string;
}

const REMEDIATION_BATCH_TAG = 'phase1-remediation-v1';

// Explicitly skipped & flagged per audit specification
const EXPLICITLY_FLAGGED_BARCODE_IDS = new Map<string, string>([
  [
    'in-0000101403187',
    'GS1 Mod-10 check digit failed (extracted "0000101403187") — requires manual barcode/pack verification.',
  ],
]);

// Known mislinked store_items surfaced by the read-only catalog audit (held for manual sign-off)
const KNOWN_MISLINKED_STORE_ITEMS = new Map<string, string>([
  [
    '0OGPNTqoEtYMvU1OgVtedJUUiai1_custom-genuinely-new-millet-mix',
    'Moderation overwrite mismatch: title/unit set to Haldiram Khatta Meetha Mixture 180 g (master MRP ₹45), while brand="SiridhanyaCo", barcode="8908882200501", mrp=₹180 belong to Shiggaon Heritage 9-Millet Health Mix. Manual sign-off: delete with test data OR restore millet-mix fields and link to a new dedicated master_items doc.',
  ],
  [
    '4fyqWijU09OTP8LxAx5nnOOPu4l1_custom-coldpress-sesame-oil-synced',
    'Cross-product/pack mismatch: Chekko Cold Pressed Sesame Oil 500 ml (MRP ₹240, barcode="8909991100029") is linked to seed-master-sunpure-oil-1l (Sunpure Refined Sunflower Oil 1 L, MRP ₹160). Manual sign-off: delete with test data OR unlink and create a dedicated sesame oil master_items doc.',
  ],
]);

function parseArgs(argv: string[]): CliOptions {
  const getVal = (prefix: string): string | undefined => {
    const hit = argv.find((a) => a.startsWith(prefix));
    return hit ? hit.slice(prefix.length) : undefined;
  };

  const apply = argv.includes('--apply');
  const dryRun = !apply || argv.includes('--dry-run');
  const rawMode = (getVal('--mode=') || 'archive').toLowerCase();
  if (rawMode !== 'archive' && rawMode !== 'delete') {
    throw new Error(`Invalid --mode="${rawMode}". Use --mode=archive or --mode=delete.`);
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const defaultBackup = path.join('scripts', 'backups', `remediate-phase1-${timestamp}.json`);

  return {
    apply: apply && !argv.includes('--dry-run'),
    dryRun,
    mode: rawMode,
    envFile: getVal('--env-file=') || '.env.local',
    backupOut: getVal('--backup-out=') || defaultBackup,
    projectId: getVal('--project=') || '',
    useGcloud: argv.includes('--use-gcloud'),
  };
}

function loadEnvFile(envFile: string): void {
  if (!fs.existsSync(envFile)) return;
  const content = fs.readFileSync(envFile, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    const key = match[1];
    if (process.env[key] !== undefined && process.env[key] !== '') continue;
    let val = match[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

function hasAdminSdkEnv(): boolean {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
    return true;
  }
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS && fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)) {
    return true;
  }
  const hasExplicitCert = Boolean(
    (process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) &&
      process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY
  );
  return hasExplicitCert;
}

async function initAdminDb(): Promise<FirestoreLike> {
  const { cert, getApps, initializeApp } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  if (!getApps().length) {
    const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
    if (rawJson) {
      const parsed = JSON.parse(rawJson.startsWith('{') ? rawJson : Buffer.from(rawJson, 'base64').toString('utf8'));
      initializeApp({
        credential: cert({
          projectId: parsed.project_id || parsed.projectId,
          clientEmail: parsed.client_email || parsed.clientEmail,
          privateKey: String(parsed.private_key || parsed.privateKey || '').replace(/\\n/g, '\n'),
        }),
      });
    } else if (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
      initializeApp({
        credential: cert({
          projectId: process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
          privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
        }),
      });
    } else {
      initializeApp();
    }
  }
  return getFirestore() as unknown as FirestoreLike;
}

function decodeRestValue(val: Record<string, unknown>): unknown {
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    const arr = (val.arrayValue as { values?: Array<Record<string, unknown>> } | undefined)?.values || [];
    return arr.map((item) => decodeRestValue(item));
  }
  if ('mapValue' in val) {
    const fields = (val.mapValue as { fields?: Record<string, Record<string, unknown>> } | undefined)?.fields || {};
    const out: DocData = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeRestValue(v);
    }
    return out;
  }
  return val;
}

function encodeRestValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => encodeRestValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(val as DocData)) {
      fields[k] = encodeRestValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

interface DataAdapter {
  backendLabel: string;
  projectId: string;
  listCollection(collection: string): Promise<StoredDoc[]>;
  patchDoc(collection: string, id: string, updates: DocData): Promise<void>;
  deleteDoc(collection: string, id: string): Promise<void>;
  flush(): Promise<void>;
}

function createAdminAdapter(db: FirestoreLike, projectId: string): DataAdapter {
  let batch = db.batch();
  let pendingOps = 0;

  async function flushIfNeeded(force = false): Promise<void> {
    if (pendingOps >= 400 || (force && pendingOps > 0)) {
      await batch.commit();
      batch = db.batch();
      pendingOps = 0;
    }
  }

  return {
    backendLabel: 'firebase-admin',
    projectId,
    async listCollection(collection: string): Promise<StoredDoc[]> {
      const snap = await db.collection(collection).get();
      return snap.docs.map((d) => ({ id: d.id, data: d.data() as DocData }));
    },
    async patchDoc(collection: string, id: string, updates: DocData): Promise<void> {
      batch.set(db.collection(collection).doc(id), updates, { merge: true });
      pendingOps++;
      await flushIfNeeded(false);
    },
    async deleteDoc(collection: string, id: string): Promise<void> {
      batch.delete(db.collection(collection).doc(id));
      pendingOps++;
      await flushIfNeeded(false);
    },
    async flush(): Promise<void> {
      await flushIfNeeded(true);
    },
  };
}

function createGcloudRestAdapter(projectId: string): DataAdapter {
  const token = execFileSync('gcloud', ['auth', 'print-access-token', '--quiet'], {
    encoding: 'utf8',
  }).trim();
  if (!token) {
    throw new Error('Could not obtain access token from gcloud CLI.');
  }

  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
  const authHeaders = {
    Authorization: `Bearer ${token}`,
    'X-Goog-User-Project': projectId,
    'Content-Type': 'application/json',
  };

  return {
    backendLabel: 'gcloud-firestore-rest',
    projectId,
    async listCollection(collection: string): Promise<StoredDoc[]> {
      const docs: StoredDoc[] = [];
      let pageToken: string | undefined;
      while (true) {
        const qs = new URLSearchParams({ pageSize: '300' });
        if (pageToken) qs.set('pageToken', pageToken);
        const res = await fetch(`${baseUrl}/${encodeURIComponent(collection)}?${qs.toString()}`, {
          method: 'GET',
          headers: authHeaders,
        });
        if (!res.ok) {
          throw new Error(`Firestore REST GET ${collection} failed (HTTP ${res.status})`);
        }
        const json = (await res.json()) as {
          documents?: Array<{ name: string; fields?: Record<string, Record<string, unknown>> }>;
          nextPageToken?: string;
        };
        for (const doc of json.documents || []) {
          const id = doc.name.split('/').pop() || '';
          const data: DocData = {};
          for (const [k, v] of Object.entries(doc.fields || {})) {
            data[k] = decodeRestValue(v);
          }
          docs.push({ id, data });
        }
        pageToken = json.nextPageToken;
        if (!pageToken) break;
      }
      return docs;
    },
    async patchDoc(collection: string, id: string, updates: DocData): Promise<void> {
      const qs = new URLSearchParams();
      for (const key of Object.keys(updates)) {
        qs.append('updateMask.fieldPaths', key);
      }
      const fields: Record<string, Record<string, unknown>> = {};
      for (const [k, v] of Object.entries(updates)) {
        fields[k] = encodeRestValue(v);
      }
      const res = await fetch(
        `${baseUrl}/${encodeURIComponent(collection)}/${encodeURIComponent(id)}?${qs.toString()}`,
        {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify({ fields }),
        }
      );
      if (!res.ok) {
        throw new Error(`Firestore REST PATCH ${collection}/${id} failed (HTTP ${res.status})`);
      }
    },
    async deleteDoc(collection: string, id: string): Promise<void> {
      const res = await fetch(`${baseUrl}/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      if (!res.ok) {
        throw new Error(`Firestore REST DELETE ${collection}/${id} failed (HTTP ${res.status})`);
      }
    },
    async flush(): Promise<void> {
      // REST requests are executed immediately.
    },
  };
}

function getNameEn(data: DocData): string {
  const name = data.name as { en?: unknown } | undefined;
  return String(name?.en || data.nameEn || '').trim();
}

function isTestOrE2eDoc(id: string, data: DocData): boolean {
  return data.isTestData === true || id.startsWith('e2e-');
}

function isValidGs1CheckDigit(code: string): boolean {
  if (!/^\d+$/.test(code) || ![8, 12, 13].includes(code.length)) return false;
  const digits = code.split('').map(Number);
  const check = digits[digits.length - 1];
  const body = digits.slice(0, -1).reverse();
  const sum = body.reduce((acc, d, idx) => acc + d * (idx % 2 === 0 ? 3 : 1), 0);
  const expected = (10 - (sum % 10)) % 10;
  return expected === check;
}

function extractNumericPrice(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

async function run(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  loadEnvFile(opts.envFile);

  const resolvedProjectId =
    opts.projectId ||
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    'hylodirect-ea078';

  let adapter: DataAdapter;
  if (!opts.useGcloud && hasAdminSdkEnv()) {
    adapter = createAdminAdapter(await initAdminDb(), resolvedProjectId);
  } else if (opts.useGcloud || opts.dryRun) {
    adapter = createGcloudRestAdapter(resolvedProjectId);
  } else {
    throw new Error(
      `No Firebase Admin credentials found in ${opts.envFile} or env. Provide credentials or pass --use-gcloud explicitly.`
    );
  }

  console.log(
    `[remediate-phase1] Mode=${opts.apply ? `APPLY (${opts.mode})` : 'DRY-RUN'} | Backend=${adapter.backendLabel} | Project=${adapter.projectId}`
  );

  const [masterDocs, storeDocs] = await Promise.all([
    adapter.listCollection('master_items'),
    adapter.listCollection('store_items'),
  ]);

  const masterMap = new Map<string, StoredDoc>(masterDocs.map((d) => [d.id, d]));

  // 1. Identify test/e2e docs in master_items and store_items
  const testMasterDocs = masterDocs.filter((d) => isTestOrE2eDoc(d.id, d.data));
  const testMasterIds = new Set(testMasterDocs.map((d) => d.id));
  const testStoreDocs = storeDocs.filter((d) => isTestOrE2eDoc(d.id, d.data));

  // 2. Detect the 2 known mislinked store_items (+ any dynamic >20% MRP mismatch vs master)
  const mislinkedReports: MislinkedItemReport[] = [];
  const mislinkedStoreIds = new Set<string>();

  for (const s of storeDocs) {
    const currentMasterId = String(s.data.masterItemId || '').trim();
    const linkedMaster = masterMap.get(currentMasterId);
    const sMrp = extractNumericPrice(s.data.mrp);
    const mMrp = linkedMaster ? extractNumericPrice(linkedMaster.data.suggestedMrp) : null;
    const isKnown = KNOWN_MISLINKED_STORE_ITEMS.has(s.id);
    const hasLargeMrpMismatch = Boolean(
      sMrp !== null && mMrp !== null && mMrp > 0 && Math.abs(sMrp - mMrp) / mMrp > 0.2
    );

    if (isKnown || hasLargeMrpMismatch) {
      mislinkedStoreIds.add(s.id);
      const reason = isKnown
        ? `Known audit mismatch (store MRP ₹${sMrp ?? 'N/A'} vs master suggestedMrp ₹${mMrp ?? 'N/A'})`
        : `Dynamic >20% MRP mismatch (store MRP ₹${sMrp ?? 'N/A'} vs master suggestedMrp ₹${mMrp ?? 'N/A'})`;
      const suggestedFix =
        KNOWN_MISLINKED_STORE_ITEMS.get(s.id) ||
        'Verify product title, unit, barcode, and relink to matching master_items doc (do NOT auto-modify).';

      mislinkedReports.push({
        storeItemId: s.id,
        storeItemNameEn: getNameEn(s.data),
        storeItemBrand: String(s.data.brand || ''),
        storeItemUnit: String(s.data.unit || ''),
        storeItemMrp: sMrp,
        storeItemBarcode: String(s.data.barcode || ''),
        isTestData: isTestOrE2eDoc(s.id, s.data),
        currentMasterItemId: currentMasterId,
        currentMasterNameEn: linkedMaster ? getNameEn(linkedMaster.data) : '<MISSING_MASTER>',
        currentMasterUnit: linkedMaster ? String(linkedMaster.data.unit || '') : '',
        currentMasterSuggestedMrp: mMrp,
        reason,
        suggestedFix,
      });
    }
  }

  // 3. Conflict check: verify NO non-test store_items reference a test/e2e master_items doc
  const conflictsByMasterId = new Map<string, string[]>();
  for (const s of storeDocs) {
    if (isTestOrE2eDoc(s.id, s.data)) continue;
    const mid = String(s.data.masterItemId || '').trim();
    if (testMasterIds.has(mid)) {
      const list = conflictsByMasterId.get(mid) || [];
      list.push(s.id);
      conflictsByMasterId.set(mid, list);
    }
  }

  const conflicts: ConflictReport[] = Array.from(conflictsByMasterId.entries()).map(
    ([testMasterItemId, referencingStoreItemIds]) => ({
      testMasterItemId,
      testMasterNameEn: getNameEn(masterMap.get(testMasterItemId)?.data || {}),
      referencingStoreItemIds,
    })
  );
  const conflictedMasterIds = new Set(conflicts.map((c) => c.testMasterItemId));

  // Docs actually eligible for quarantine (skip conflicted masters & hold mislinked store_items for manual review)
  const masterToQuarantine = testMasterDocs.filter((d) => !conflictedMasterIds.has(d.id));
  const storeToQuarantine = testStoreDocs.filter((d) => !mislinkedStoreIds.has(d.id));
  const heldMislinkedTestStores = testStoreDocs.filter((d) => mislinkedStoreIds.has(d.id));

  // 4. Barcode backfill plan for non-test master_items matching in-<code>
  const barcodeBackfills: BarcodeBackfillItem[] = [];
  const flaggedBarcodes: FlaggedBarcodeItem[] = [];

  for (const m of masterDocs) {
    if (isTestOrE2eDoc(m.id, m.data)) continue;
    if (!m.id.startsWith('in-')) continue;

    const existingBarcode = m.data.barcode;
    const hasBarcode =
      existingBarcode !== undefined &&
      existingBarcode !== null &&
      String(existingBarcode).trim() !== '';
    if (hasBarcode) continue;

    const extractedCode = m.id.slice(3).trim();
    const explicitFlagReason = EXPLICITLY_FLAGGED_BARCODE_IDS.get(m.id);
    if (explicitFlagReason) {
      flaggedBarcodes.push({
        docId: m.id,
        nameEn: getNameEn(m.data),
        extractedCode,
        reason: explicitFlagReason,
      });
      continue;
    }

    if (!/^\d+$/.test(extractedCode) || ![8, 12, 13].includes(extractedCode.length)) {
      flaggedBarcodes.push({
        docId: m.id,
        nameEn: getNameEn(m.data),
        extractedCode,
        reason: `Extracted code "${extractedCode}" is not a valid GS1 digit length (8, 12, or 13).`,
      });
      continue;
    }

    if (!isValidGs1CheckDigit(extractedCode)) {
      flaggedBarcodes.push({
        docId: m.id,
        nameEn: getNameEn(m.data),
        extractedCode,
        reason: `Extracted code "${extractedCode}" failed GS1 Mod-10 check digit validation.`,
      });
      continue;
    }

    barcodeBackfills.push({
      docId: m.id,
      nameEn: getNameEn(m.data),
      code: String(extractedCode),
      length: extractedCode.length,
    });
  }

  // 5. Write safety backup JSON BEFORE any mutation
  const nowIso = new Date().toISOString();
  const backupPayload = {
    meta: {
      script: 'scripts/remediate-phase1.ts',
      batch: REMEDIATION_BATCH_TAG,
      projectId: adapter.projectId,
      backend: adapter.backendLabel,
      mode: opts.apply ? `apply:${opts.mode}` : 'dry-run',
      generatedAt: nowIso,
    },
    counts: {
      scannedMasterItems: masterDocs.length,
      scannedStoreItems: storeDocs.length,
      testMasterItemsFound: testMasterDocs.length,
      testStoreItemsFound: testStoreDocs.length,
      masterItemsToQuarantine: masterToQuarantine.length,
      storeItemsToQuarantine: storeToQuarantine.length,
      conflictsSkipped: conflicts.length,
      mislinkedStoreItemsHeldForManualReview: mislinkedReports.length,
      barcodesToBackfill: barcodeBackfills.length,
      barcodesFlaggedForManualReview: flaggedBarcodes.length,
    },
    conflicts,
    mislinkedStoreItems: mislinkedReports,
    flaggedBarcodes,
    plannedActions: {
      quarantineMasterItems: masterToQuarantine.map((d) => ({
        id: d.id,
        action: opts.mode,
        snapshot: d.data,
      })),
      quarantineStoreItems: storeToQuarantine.map((d) => ({
        id: d.id,
        action: opts.mode,
        snapshot: d.data,
      })),
      barcodeBackfills: barcodeBackfills.map((b) => ({
        id: b.docId,
        action: 'set-barcode-string',
        nextBarcode: b.code,
        snapshot: masterMap.get(b.docId)?.data || {},
      })),
    },
  };

  const backupAbsPath = path.resolve(opts.backupOut);
  fs.mkdirSync(path.dirname(backupAbsPath), { recursive: true });
  fs.writeFileSync(backupAbsPath, JSON.stringify(backupPayload, null, 2), 'utf8');

  // 6. Execute mutations ONLY when --apply is explicitly passed
  let appliedQuarantineMaster = 0;
  let appliedQuarantineStore = 0;
  let appliedBarcodes = 0;

  if (opts.apply) {
    for (const m of masterToQuarantine) {
      if (opts.mode === 'delete') {
        await adapter.deleteDoc('master_items', m.id);
      } else {
        await adapter.patchDoc('master_items', m.id, {
          isDeleted: true,
          isActive: false,
          quarantinedAt: nowIso,
          quarantineReason: m.id.startsWith('e2e-') ? 'e2e_test_artifact' : 'test_seed_data',
          remediationBatch: REMEDIATION_BATCH_TAG,
          updatedAt: nowIso,
        });
      }
      appliedQuarantineMaster++;
    }

    for (const s of storeToQuarantine) {
      if (opts.mode === 'delete') {
        await adapter.deleteDoc('store_items', s.id);
      } else {
        await adapter.patchDoc('store_items', s.id, {
          isDeleted: true,
          isAvailable: false,
          quarantinedAt: nowIso,
          quarantineReason: s.id.startsWith('e2e-') ? 'e2e_test_artifact' : 'test_seed_data',
          remediationBatch: REMEDIATION_BATCH_TAG,
          updatedAt: nowIso,
        });
      }
      appliedQuarantineStore++;
    }

    for (const b of barcodeBackfills) {
      await adapter.patchDoc('master_items', b.docId, {
        barcode: String(b.code),
        remediationBatch: REMEDIATION_BATCH_TAG,
        updatedAt: nowIso,
      });
      appliedBarcodes++;
    }

    await adapter.flush();
  }

  // 7. Compact summary output
  console.log('\n=== Phase 1 Remediation Summary ===');
  console.log(`Scanned master_items: ${masterDocs.length} | store_items: ${storeDocs.length}`);
  console.log(
    `Quarantine master_items (${opts.mode}): ${masterToQuarantine.length} (found=${testMasterDocs.length}, conflictsSkipped=${conflicts.length})`
  );
  console.log(
    `Quarantine store_items (${opts.mode}): ${storeToQuarantine.length} (found=${testStoreDocs.length}, heldMislinked=${heldMislinkedTestStores.length})`
  );
  console.log(`Barcodes to backfill (string GS1): ${barcodeBackfills.length}`);
  console.log(`Barcodes skipped & flagged: ${flaggedBarcodes.length}`);
  console.log(`Mislinked store_items (manual sign-off, NOT modified): ${mislinkedReports.length}`);
  console.log(`Safety backup written: ${backupAbsPath}`);

  if (conflicts.length > 0) {
    console.log('\n--- Conflicts Skipped (non-test store_items referencing test master_items) ---');
    for (const c of conflicts) {
      console.log(`  ${c.testMasterItemId} (${c.testMasterNameEn}) <- ${c.referencingStoreItemIds.join(', ')}`);
    }
  }

  if (flaggedBarcodes.length > 0) {
    console.log('\n--- Flagged Barcodes (Skipped) ---');
    for (const f of flaggedBarcodes) {
      console.log(`  ${f.docId} | "${f.nameEn}" | code="${f.extractedCode}" | ${f.reason}`);
    }
  }

  if (mislinkedReports.length > 0) {
    console.log('\n--- Mislinked store_items (Manual Sign-Off Required; NOT auto-modified) ---');
    for (const r of mislinkedReports) {
      console.log(`  ID: ${r.storeItemId} (isTestData=${r.isTestData})`);
      console.log(`    Store item: "${r.storeItemNameEn}" | brand="${r.storeItemBrand}" | unit="${r.storeItemUnit}" | mrp=₹${r.storeItemMrp ?? 'N/A'} | barcode="${r.storeItemBarcode}"`);
      console.log(`    Current masterItemId: ${r.currentMasterItemId} ("${r.currentMasterNameEn}", ${r.currentMasterUnit}, suggestedMrp=₹${r.currentMasterSuggestedMrp ?? 'N/A'})`);
      console.log(`    Suggested fix: ${r.suggestedFix}`);
    }
  }

  if (opts.apply) {
    console.log(
      `\n[APPLIED] master_items quarantined=${appliedQuarantineMaster}, store_items quarantined=${appliedQuarantineStore}, barcodes backfilled=${appliedBarcodes}`
    );
  } else {
    console.log('\n[DRY-RUN] Zero Firestore documents were modified.');
    console.log('Review the backup JSON, then run with --apply to execute.');
  }
}

run().catch((err: unknown) => {
  console.error('[remediate-phase1] ERROR:', err instanceof Error ? err.message : err);
  process.exit(1);
});
