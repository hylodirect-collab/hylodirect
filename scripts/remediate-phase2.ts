/**
 * HyloDirect Phase 2 Master Library Remediation Script.
 *
 * Safe by default: runs in --dry-run mode unless --apply is explicitly passed.
 *
 * Tasks:
 *   1. Recategorize misplaced OpenFoodFacts / curated / orphan items into proper HyloDirect categories.
 *   2. Deduplicate exact + near-duplicate Master Library pairs (active + archived seed-master-* overlaps),
 *      keeping the richest doc (active > GS1 barcode > Cloudinary/real photo > Kannada > curated MRP)
 *      and promoting any valid GS1 barcode from the loser before deleting the duplicate doc directly.
 *   3. Backfill optional fields where derivable: brand, packSize, comparisonQuery, and mrpVerified: false
 *      for formula-guessed OpenFoodFacts MRPs.
 *   4. Normalize existing res.cloudinary.com URLs with f_auto,q_auto + imagePublicId, and export
 *      missing/placeholder image SKUs to JSON & CSV for upload follow-up.
 *
 * Usage:
 *   node scripts/remediate-phase2.ts                                 # dry-run (default)
 *   node scripts/remediate-phase2.ts --dry-run --use-gcloud          # dry-run via gcloud REST
 *   node scripts/remediate-phase2.ts --apply                         # execute via firebase-admin (.env.local)
 *   node scripts/remediate-phase2.ts --apply --use-gcloud            # execute via gcloud REST
 *
 * Options:
 *   --dry-run                Preview all changes without mutating Firestore (default)
 *   --apply                  Write backup JSON + missing-image report, then execute mutations
 *   --env-file=<path>        Env file path for firebase-admin creds (default: .env.local)
 *   --project=<projectId>    GCP/Firebase project ID (default: env or hylodirect-ea078)
 *   --backup-out=<path>      Safety backup JSON path
 *   --report-prefix=<path>   Missing-image export prefix (writes <prefix>.json and <prefix>.csv)
 *   --use-gcloud             Use Firestore REST API with `gcloud auth print-access-token`
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

type DocData = Record<string, unknown>;
type StoredDoc = { id: string; data: DocData };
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

interface CliOptions {
  apply: boolean;
  dryRun: boolean;
  envFile: string;
  projectId: string;
  backupOut: string;
  reportPrefix: string;
  useGcloud: boolean;
}

interface ManifestInfo {
  items?: Record<string, { slug?: string; source?: string; medium?: string }>;
}

const REMEDIATION_BATCH_TAG = 'phase2-remediation-v1';

// Canonical brand patterns (ordered longest/most-specific first)
const BRAND_PATTERNS: Array<{ re: RegExp; canonical: string }> = [
  { re: /^parachute\s+advansed\b/i, canonical: 'Parachute Advansed' },
  { re: /^parachute\b/i, canonical: 'Parachute' },
  { re: /^tata\s+sampann\b/i, canonical: 'Tata Sampann' },
  { re: /^tata\s+tea\b/i, canonical: 'Tata Tea' },
  { re: /^tata\b/i, canonical: 'Tata' },
  { re: /^brooke\s+bond\b/i, canonical: 'Brooke Bond' },
  { re: /^dr\.?\s*oetker\s+funfoods\b/i, canonical: 'Dr. Oetker Funfoods' },
  { re: /^dr\.?\s*oetker\b/i, canonical: 'Dr. Oetker' },
  { re: /^head\s*&\s*shoulders\b/i, canonical: 'Head & Shoulders' },
  { re: /^clinic\s+plus\b/i, canonical: 'Clinic Plus' },
  { re: /^mysore\s+sandal\b/i, canonical: 'Mysore Sandal' },
  { re: /^surf\s+excel\b/i, canonical: 'Surf Excel' },
  { re: /^good\s+knight\b/i, canonical: 'Good Knight' },
  { re: /^all\s+out\b/i, canonical: 'All Out' },
  { re: /^gold\s+winner\b/i, canonical: 'Gold Winner' },
  { re: /^yellow\s+diamond\b/i, canonical: 'Yellow Diamond' },
  { re: /^balaji\s+wafers\b/i, canonical: 'Balaji Wafers' },
  { re: /^dmart\s+premia\b/i, canonical: 'DMart Premia' },
  { re: /^dehaat\s+honest\s+farms\b/i, canonical: 'DeHaat Honest Farms' },
  { re: /^the\s+whole\s+truth\b/i, canonical: 'The Whole Truth' },
  { re: /^yoga\s+bar\b/i, canonical: 'Yoga Bar' },
  { re: /^ching'?s\s+secret\b/i, canonical: "Ching's Secret" },
  { re: /^good\s+life\b/i, canonical: 'Good Life' },
  { re: /^dhani\s+pure\b/i, canonical: 'Dhani Pure' },
  { re: /^my\s*fitness\b/i, canonical: 'MyFitness' },
  { re: /^aashirvaad\b/i, canonical: 'Aashirvaad' },
  { re: /^haldiram'?s?\b/i, canonical: "Haldiram's" },
  { re: /^britannia\b/i, canonical: 'Britannia' },
  { re: /^parle-g\b/i, canonical: 'Parle-G' },
  { re: /^parle\b/i, canonical: 'Parle' },
  { re: /^sunfeast\b/i, canonical: 'Sunfeast' },
  { re: /^maggie?\b/i, canonical: 'Maggi' },
  { re: /^yippee\b/i, canonical: 'YiPPee!' },
  { re: /^bambino\b/i, canonical: 'Bambino' },
  { re: /^nandini\b/i, canonical: 'Nandini' },
  { re: /^amul\b/i, canonical: 'Amul' },
  { re: /^sunpure\b/i, canonical: 'Sunpure' },
  { re: /^fortune\b/i, canonical: 'Fortune' },
  { re: /^saffola\b/i, canonical: 'Saffola' },
  { re: /^cargill\s+gemini\b/i, canonical: 'Gemini' },
  { re: /^sundrop\b/i, canonical: 'Sundrop' },
  { re: /^disano\b/i, canonical: 'DiSano' },
  { re: /^veeba\b/i, canonical: 'Veeba' },
  { re: /^alpino\b/i, canonical: 'Alpino' },
  { re: /^pintola\b/i, canonical: 'Pintola' },
  { re: /^nutrela\b/i, canonical: 'Nutrela' },
  { re: /^mtr\b/i, canonical: 'MTR' },
  { re: /^l\.?g\.?\b/i, canonical: 'LG' },
  { re: /^bru\b/i, canonical: 'Bru' },
  { re: /^cothas\b/i, canonical: 'Cothas' },
  { re: /^kissan\b/i, canonical: 'Kissan' },
  { re: /^lay'?s\b/i, canonical: "Lay's" },
  { re: /^kurkure\b/i, canonical: 'Kurkure' },
  { re: /^mortein\b/i, canonical: 'Mortein' },
  { re: /^hit\b/i, canonical: 'HIT' },
  { re: /^bajaj\b/i, canonical: 'Bajaj' },
  { re: /^dove\b/i, canonical: 'Dove' },
  { re: /^patanjali\b/i, canonical: 'Patanjali' },
  { re: /^rin\b/i, canonical: 'Rin' },
  { re: /^vim\b/i, canonical: 'Vim' },
  { re: /^lifebuoy\b/i, canonical: 'Lifebuoy' },
  { re: /^santoor\b/i, canonical: 'Santoor' },
  { re: /^colgate\b/i, canonical: 'Colgate' },
  { re: /^lizol\b/i, canonical: 'Lizol' },
  { re: /^cycle\b/i, canonical: 'Cycle' },
  { re: /^mangaldeep\b/i, canonical: 'Mangaldeep' },
  { re: /^whisper\b/i, canonical: 'Whisper' },
  { re: /^stayfree\b/i, canonical: 'Stayfree' },
  { re: /^pampers\b/i, canonical: 'Pampers' },
  { re: /^eveready\b/i, canonical: 'Eveready' },
  { re: /^suhana\b/i, canonical: 'Suhana' },
  { re: /^everest\b/i, canonical: 'Everest' },
  { re: /^catch\b/i, canonical: 'Catch' },
  { re: /^aachi\b/i, canonical: 'Aachi' },
  { re: /^daawat\b/i, canonical: 'Daawat' },
  { re: /^hapima\b/i, canonical: 'Hapima' },
  { re: /^snapin\b/i, canonical: 'Snapin' },
  { re: /^rajesh\b/i, canonical: 'Rajesh' },
  { re: /^sakthi\b/i, canonical: 'Sakthi' },
  { re: /^vedaka\b/i, canonical: 'Vedaka' },
  { re: /^popular\b/i, canonical: 'Popular' },
  { re: /^hallmark\b/i, canonical: 'Hallmark' },
  { re: /^chitale\b/i, canonical: 'Chitale' },
  { re: /^chocolove\b/i, canonical: 'Chocolove' },
  { re: /^keyafood\b|^keya\b/i, canonical: 'Keya' },
  { re: /^choice\s+more\b/i, canonical: 'More Choice' },
  { re: /^more\b/i, canonical: 'More' },
  { re: /^on1y\b/i, canonical: 'On1y' },
  { re: /^dnv\b/i, canonical: 'DNV' },
  { re: /^navdurga\b/i, canonical: 'Navdurga' },
  { re: /^samadhan\b/i, canonical: 'Samadhan' },
  { re: /^gm\b/i, canonical: 'GM' },
  { re: /^kilrr\b/i, canonical: 'Kilrr' },
  { re: /^jk\b/i, canonical: 'JK' },
  { re: /^ra\b/i, canonical: 'RA' },
  { re: /^hyloharvest\b/i, canonical: 'HyloHarvest' },
  { re: /^malnadfarms\b/i, canonical: 'MalnadFarms' },
];

// Explicit near-duplicate & exact-duplicate pairs verified from the live catalog audit.
// Each pair is dynamically scored so the richest surviving doc is kept and the loser deleted directly.
const EXPLICIT_DUPLICATE_PAIRS: Array<[string, string, string]> = [
  // 7 Exact duplicate groups
  ['aashirvaad-shudh-chakki-atta-5-kg', 'seed-master-aashirvaad-atta-5kg', 'exact_name_unit'],
  ['brooke-bond-red-label-tea-250-g', 'seed-master-red-label-250g', 'exact_name_unit'],
  ['maggi-2-minute-masala-noodles-280-g', 'maggi-2-minute-masala-noodles-280-g-4-pack', 'exact_name_unit'],
  ['nandini-pure-cow-ghee-200-ml', 'seed-master-nandini-ghee-200ml', 'exact_name_unit'],
  ['nandini-pure-cow-ghee-500-ml', 'seed-master-nandini-ghee-500ml', 'exact_name_unit'],
  ['sunpure-refined-sunflower-oil-1-l', 'seed-master-sunpure-oil-1l', 'exact_name_unit'],
  ['surf-excel-easy-wash-detergent-1-kg', 'seed-master-surf-excel-1kg', 'exact_name_unit'],
  // 14 Near-duplicate groups from audit
  ['byadagi-whole-red-chilli-250-g', 'seed-master-byadagi-chilli-250g', 'near_duplicate'],
  ['cothas-filter-coffee-powder-200-g', 'seed-master-cothas-coffee-200g', 'near_duplicate'],
  ['mtr-sambar-powder-200-g', 'seed-master-mtr-sambar-200g', 'near_duplicate'],
  ['nandini-fresh-curd-200-g', 'nandini-fresh-curd-pouch-200-g', 'near_duplicate'],
  ['nandini-fresh-curd-500-g', 'seed-master-nandini-curd-500g', 'near_duplicate'],
  ['nandini-toned-milk-blue-500-ml', 'seed-master-nandini-milk-500ml', 'near_duplicate'],
  ['parachute-100-pure-coconut-oil-1-l', 'parachute-coconut-oil-1-l', 'near_duplicate'],
  ['parachute-100-pure-coconut-oil-100-ml', 'parachute-coconut-oil-100-ml', 'near_duplicate'],
  ['parachute-100-pure-coconut-oil-250-ml', 'parachute-coconut-oil-250-ml', 'near_duplicate'],
  ['parachute-100-pure-coconut-oil-500-ml', 'parachute-coconut-oil-500-ml', 'near_duplicate'],
  ['sunpure-refined-sunflower-oil-5-l', 'seed-master-sunpure-oil-5l', 'near_duplicate'],
  ['tata-sampann-toor-dal-1-kg', 'seed-master-toor-dal-1kg', 'near_duplicate'],
  ['farm-fresh-eggs-6-pcs', 'farm-fresh-eggs-6-pack-6-pcs', 'near_duplicate'],
  ['lg-asafoetida-hing-powder-50-g', 'in-0840222000149', 'near_duplicate'],
  // Bonus OFF EAN-8 duplicate spotted during post-Phase-1 review
  ['in-89080153', 'in-89080672', 'off_duplicate_6g'],
];

function parseArgs(argv: string[]): CliOptions {
  const getVal = (prefix: string): string | undefined => {
    const hit = argv.find((a) => a.startsWith(prefix));
    return hit ? hit.slice(prefix.length) : undefined;
  };
  const apply = argv.includes('--apply');
  const dryRun = !apply || argv.includes('--dry-run');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

  return {
    apply: apply && !argv.includes('--dry-run'),
    dryRun,
    envFile: getVal('--env-file=') || '.env.local',
    projectId: getVal('--project=') || '',
    backupOut: getVal('--backup-out=') || path.join('scripts', 'backups', `remediate-phase2-${timestamp}.json`),
    reportPrefix: getVal('--report-prefix=') || path.join('scripts', 'reports', 'missing-images-phase2'),
    useGcloud: argv.includes('--use-gcloud'),
  };
}

function loadEnvFile(envFile: string): void {
  if (!fs.existsSync(envFile)) return;
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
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

function hasAdminSdkEnv(): boolean {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.FIREBASE_SERVICE_ACCOUNT_KEY) return true;
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS && fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)) {
    return true;
  }
  return Boolean(
    (process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) &&
      process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY
  );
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
    for (const [k, v] of Object.entries(fields)) out[k] = decodeRestValue(v);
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
  if (Array.isArray(val)) return { arrayValue: { values: val.map((item) => encodeRestValue(item)) } };
  if (typeof val === 'object') {
    const fields: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(val as DocData)) fields[k] = encodeRestValue(v);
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
  const token = execFileSync('gcloud', ['auth', 'print-access-token', '--quiet'], { encoding: 'utf8' }).trim();
  if (!token) throw new Error('Could not obtain access token from gcloud CLI.');
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
  const headers = {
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
          headers,
        });
        if (!res.ok) throw new Error(`Firestore REST GET ${collection} failed (HTTP ${res.status})`);
        const json = (await res.json()) as {
          documents?: Array<{ name: string; fields?: Record<string, Record<string, unknown>> }>;
          nextPageToken?: string;
        };
        for (const doc of json.documents || []) {
          const id = doc.name.split('/').pop() || '';
          const data: DocData = {};
          for (const [k, v] of Object.entries(doc.fields || {})) data[k] = decodeRestValue(v);
          docs.push({ id, data });
        }
        pageToken = json.nextPageToken;
        if (!pageToken) break;
      }
      return docs;
    },
    async patchDoc(collection: string, id: string, updates: DocData): Promise<void> {
      const qs = new URLSearchParams();
      for (const k of Object.keys(updates)) qs.append('updateMask.fieldPaths', k);
      const fields: Record<string, Record<string, unknown>> = {};
      for (const [k, v] of Object.entries(updates)) fields[k] = encodeRestValue(v);
      const res = await fetch(
        `${baseUrl}/${encodeURIComponent(collection)}/${encodeURIComponent(id)}?${qs.toString()}`,
        { method: 'PATCH', headers, body: JSON.stringify({ fields }) }
      );
      if (!res.ok) throw new Error(`Firestore REST PATCH ${collection}/${id} failed (HTTP ${res.status})`);
    },
    async deleteDoc(collection: string, id: string): Promise<void> {
      const res = await fetch(`${baseUrl}/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      if (!res.ok) throw new Error(`Firestore REST DELETE ${collection}/${id} failed (HTTP ${res.status})`);
    },
    async flush(): Promise<void> {
      // executed immediately
    },
  };
}

function getNameEn(data: DocData): string {
  const n = data.name as { en?: unknown } | undefined;
  return String(n?.en || data.nameEn || '').trim();
}

function getNameKn(data: DocData): string {
  const n = data.name as { kn?: unknown } | undefined;
  return String(n?.kn || data.nameKn || '').trim();
}

function hasKannadaScript(s: string): boolean {
  return /[\u0C80-\u0CFF]/.test(s);
}

function isValidGs1CheckDigit(code: unknown): boolean {
  if (typeof code !== 'string' || !/^\d+$/.test(code) || ![8, 12, 13].includes(code.length)) return false;
  const digits = code.split('').map(Number);
  const check = digits[digits.length - 1];
  const body = digits.slice(0, -1).reverse();
  const sum = body.reduce((acc, d, idx) => acc + d * (idx % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

function loadManifest(): Record<string, { slug?: string; source?: string; medium?: string }> {
  const manifestPath = path.join(process.cwd(), 'public', 'assets', 'products', 'manifest.json');
  if (!fs.existsSync(manifestPath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as ManifestInfo;
    return parsed.items || {};
  } catch {
    return {};
  }
}

function resolveTargetCategory(id: string, data: DocData): string | null {
  const current = String(data.categoryId || '').trim();
  const en = getNameEn(data).toLowerCase();

  // Orphan category fix
  if (current === 'groceries-kirana' || id === 'loose-masala-jar-200-g') {
    return 'spices-masalas';
  }
  // Agarbatti/pooja misfiled in home-personal-care
  if (current === 'home-personal-care' && /agarbatti|incense|camphor|pooja/.test(en)) {
    return 'pooja-daily-needs';
  }

  // Misplaced OpenFoodFacts items in dals-pulses
  if (current === 'dals-pulses') {
    if (/peanut\s+butter|peanui\s+butter/.test(en)) return 'sauces-pickles-instant';
    if (/edible\s+oil|refined\s+oil|cargill\s+gemini/.test(en)) return 'oils-ghee';
    if (/besan\b/.test(en)) return 'rice-atta-grains';
    if (
      /parle\s+moong\s+dal|haldiram.*moong\s+dal|salted\s+peanuts|yellow\s+diamond\s+moong\s+dal|balaji\s+wafers|papdi\s+gathiya/.test(
        en
      )
    ) {
      return 'tea-coffee-snacks';
    }
  }

  // Misplaced OpenFoodFacts items in spices-masalas
  if (current === 'spices-masalas') {
    if (/dark\s+chocolate|chocolove|bakarwadi|bhujia\s+sev|bhujiya\s+sev/.test(en)) {
      return 'tea-coffee-snacks';
    }
    if (/biryani\s+kit|fried\s+rice\s+mix/.test(en)) {
      return 'sauces-pickles-instant';
    }
    if (/chyawanprash/.test(en)) {
      return 'home-personal-care';
    }
  }

  return null;
}

function normalizePackSize(rawUnit: string): string {
  const clean = rawUnit.trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  // Leave bare numeric strings untouched (ambiguous unit like "924", "18", "870")
  if (/^\d+$/.test(clean)) return '';
  return clean
    .replace(/(\d+(?:\.\d+)?)\s*(grams?|grms?|gms?|gm|g)\b/gi, '$1 g')
    .replace(/(\d+(?:\.\d+)?)\s*(kilograms?|kgs?|kg)\b/gi, '$1 kg')
    .replace(/(\d+(?:\.\d+)?)\s*(millilitres?|milliliters?|mls?|ml)\b/gi, '$1 ml')
    .replace(/(\d+(?:\.\d+)?)\s*(litres?|liters?|ltrs?|ltr|l)\b/gi, '$1 L')
    .replace(/\b(pack\s+of\s+(\d+))\b/gi, 'Pack of $2')
    .replace(/\s+/g, ' ')
    .trim();
}

function deriveBrand(data: DocData): string {
  const existing = String(data.brand || '').trim();
  if (existing) return existing;
  const en = getNameEn(data).trim();
  for (const bp of BRAND_PATTERNS) {
    if (bp.re.test(en)) return bp.canonical;
  }
  return '';
}

function buildComparisonQuery(brand: string, rawNameEn: string, packSize: string): string {
  let title = rawNameEn
    // Remove embedded 8-13 digit barcodes
    .replace(/\b\d{8,13}\b/g, ' ')
    // Remove trailing weight already duplicated in packSize
    .replace(/\s*[-–]\s*\d+(?:\.\d+)?\s*(?:g|gm|gms|kg|ml|l)\b/gi, ' ')
    // Fix common duplicate/typo prefixes
    .replace(/^L\.G\.\s+LG\b/i, 'LG')
    .replace(/^Saffola\s+SAFOLA\b/i, 'Saffola')
    .replace(/^Haldiram's\s+Haldiram\b/i, "Haldiram's")
    .replace(/^Haldiram's\s+Halirams\b/i, "Haldiram's")
    .replace(/^Keyafood\s+Keya\b/i, 'Keya')
    .replace(/^Choice\s+More\s+Choice\b/i, 'More Choice')
    .replace(/^Cargill\s+Gemini\b/i, 'Gemini')
    .replace(/^Maggie\b/i, 'Maggi')
    .replace(/\bPeanui\b/gi, 'Peanut')
    .replace(/\bmasal\b/gi, 'Masala')
    .replace(/\bpower\b/gi, 'Powder')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip parenthetical pack duplicates if packSize covers them
  title = title.replace(/\s*\((?:Single|Pack of \d+|\d+\s*Pack)\)\s*/gi, ' ').replace(/\s+/g, ' ').trim();

  const parts: string[] = [];
  if (brand && !title.toLowerCase().startsWith(brand.toLowerCase())) {
    parts.push(brand);
  }
  parts.push(title);

  const normalizedPack = packSize && !/^1\s*pack$/i.test(packSize) ? packSize : '';
  if (normalizedPack) {
    const compactPack = normalizedPack.toLowerCase().replace(/[^a-z0-9]/g, '');
    const compactTitle = parts.join(' ').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!compactTitle.includes(compactPack)) {
      parts.push(normalizedPack);
    }
  }

  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function normalizeCloudinaryUrl(url: string): { nextUrl: string; publicId: string; changed: boolean } | null {
  const clean = url.trim();
  if (!clean.includes('res.cloudinary.com') || !clean.includes('/image/upload/')) return null;

  const marker = '/image/upload/';
  const idx = clean.indexOf(marker);
  const prefix = clean.slice(0, idx + marker.length);
  const rest = clean.slice(idx + marker.length);

  // Check if first segment is already a transformation list
  const segments = rest.split('/');
  const firstSeg = segments[0] || '';
  const looksLikeTransform =
    /^(?:[a-z]{1,2}_[^/]+)(?:,[a-z]{1,2}_[^/]+)*$/.test(firstSeg) && !/^v\d+$/.test(firstSeg);

  let nextUrl = clean;
  if (!looksLikeTransform) {
    nextUrl = `${prefix}f_auto,q_auto/${rest}`;
  } else if (!firstSeg.includes('f_auto') || !firstSeg.includes('q_auto')) {
    const parts = firstSeg.split(',');
    if (!parts.includes('f_auto')) parts.push('f_auto');
    if (!parts.includes('q_auto')) parts.push('q_auto');
    segments[0] = parts.join(',');
    nextUrl = `${prefix}${segments.join('/')}`;
  }

  // Extract Cloudinary public_id (strip transformation segment, version v12345, and extension)
  const restAfterUpload = nextUrl.slice(idx + marker.length).split('/');
  let pathStart = 0;
  if (restAfterUpload[pathStart] && !/^v\d+$/.test(restAfterUpload[pathStart]) && restAfterUpload[pathStart].includes('_') && restAfterUpload[pathStart].includes(',')) {
    pathStart++;
  }
  if (restAfterUpload[pathStart] && /^v\d+$/.test(restAfterUpload[pathStart])) {
    pathStart++;
  }
  const publicId = restAfterUpload
    .slice(pathStart)
    .join('/')
    .replace(/\?.*$/, '')
    .replace(/\.[a-z0-9]{2,5}$/i, '');

  return { nextUrl, publicId, changed: nextUrl !== clean };
}

function classifyImageSource(
  id: string,
  url: string,
  manifest: Record<string, { slug?: string; source?: string; medium?: string }>
): 'cloudinary' | 'openfoodfacts_webp' | 'studio_webp' | 'placeholder' {
  const clean = url.trim();
  if (!clean) return 'placeholder';
  if (clean.includes('res.cloudinary.com')) return 'cloudinary';
  if (
    clean.startsWith('/assets/placeholders/') ||
    clean.startsWith('/assets/illustrations/') ||
    clean === '/icon-512.png' ||
    clean === '/icon-192.png' ||
    clean.startsWith('/api/v1/media/')
  ) {
    return 'placeholder';
  }
  if (clean.startsWith('/assets/products/')) {
    const m = manifest[id];
    if (m?.source === 'openfoodfacts_webp') return 'openfoodfacts_webp';
    return 'studio_webp';
  }
  return 'placeholder';
}

function scoreMasterWinner(doc: StoredDoc, manifest: Record<string, { source?: string }>): number {
  const d = doc.data;
  let score = 0;
  if (d.isDeleted !== true) score += 1000;
  if (d.isTestData !== true && !doc.id.startsWith('e2e-')) score += 500;
  if (d.source === 'curated-ka') score += 220;
  else if (d.source === 'openfoodfacts-in') score += 20;
  if (hasKannadaScript(getNameKn(d))) score += 120;
  if (isValidGs1CheckDigit(d.barcode)) score += 100;
  const img = String(d.imageUrl || '').trim();
  if (img.includes('res.cloudinary.com')) score += 150;
  else if (manifest[doc.id]?.source === 'openfoodfacts_webp') score += 80;
  else if (img.startsWith('/assets/products/')) score += 40;
  score += Math.min(20, Math.floor(getNameEn(d).length / 4));
  return score;
}

function csvEscape(v: unknown): string {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function run(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  loadEnvFile(opts.envFile);

  const projectId =
    opts.projectId ||
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    'hylodirect-ea078';

  let adapter: DataAdapter;
  if (!opts.useGcloud && hasAdminSdkEnv()) {
    adapter = createAdminAdapter(await initAdminDb(), projectId);
  } else if (opts.useGcloud || opts.dryRun) {
    adapter = createGcloudRestAdapter(projectId);
  } else {
    throw new Error(
      `No Firebase Admin credentials found in ${opts.envFile} or env. Provide credentials or pass --use-gcloud.`
    );
  }

  console.log(
    `[remediate-phase2] Mode=${opts.apply ? 'APPLY' : 'DRY-RUN'} | Backend=${adapter.backendLabel} | Project=${adapter.projectId}`
  );

  const manifest = loadManifest();
  const [masterDocs, storeDocs, categoryDocs] = await Promise.all([
    adapter.listCollection('master_items'),
    adapter.listCollection('store_items'),
    adapter.listCollection('categories'),
  ]);
  const validCategories = new Set(categoryDocs.map((c) => c.id));
  const masterMap = new Map<string, StoredDoc>(masterDocs.map((d) => [d.id, d]));

  // 1. Resolve Duplicate Pairs (keep richest winner, delete loser directly)
  const deleteIds = new Set<string>();
  const loserToWinner = new Map<string, string>();
  const promotedBarcodes = new Map<string, string>();
  const dedupPlan: Array<{
    reason: string;
    winnerId: string;
    loserId: string;
    loserIsDeleted: boolean;
    promotedBarcode: string | null;
  }> = [];

  for (const [idA, idB, reason] of EXPLICIT_DUPLICATE_PAIRS) {
    const docA = masterMap.get(idA);
    const docB = masterMap.get(idB);
    if (!docA || !docB) continue;
    if (deleteIds.has(idA) || deleteIds.has(idB)) continue;

    const scoreA = scoreMasterWinner(docA, manifest);
    const scoreB = scoreMasterWinner(docB, manifest);
    const winner = scoreA >= scoreB ? docA : docB;
    const loser = scoreA >= scoreB ? docB : docA;

    let promotedBc: string | null = null;
    if (!isValidGs1CheckDigit(winner.data.barcode) && isValidGs1CheckDigit(loser.data.barcode)) {
      promotedBc = String(loser.data.barcode);
      promotedBarcodes.set(winner.id, promotedBc);
    }

    deleteIds.add(loser.id);
    loserToWinner.set(loser.id, winner.id);
    dedupPlan.push({
      reason,
      winnerId: winner.id,
      loserId: loser.id,
      loserIsDeleted: loser.data.isDeleted === true,
      promotedBarcode: promotedBc,
    });
  }

  // Check store_items references to any losing duplicate master_items (skip held mislinked test items)
  const storeRepoints: Array<{ storeItemId: string; fromMasterId: string; toMasterId: string }> = [];
  for (const s of storeDocs) {
    if (s.data.isDeleted === true) continue;
    if (s.id === '4fyqWijU09OTP8LxAx5nnOOPu4l1_custom-coldpress-sesame-oil-synced') continue;
    const mid = String(s.data.masterItemId || '');
    const nextMid = loserToWinner.get(mid);
    if (nextMid) {
      storeRepoints.push({ storeItemId: s.id, fromMasterId: mid, toMasterId: nextMid });
    }
  }

  // 2. Plan recategorizations, field enrichment, and Cloudinary URL normalization on surviving active master_items
  const nowIso = new Date().toISOString();
  const masterPatches: Array<{ id: string; updates: DocData; changes: string[] }> = [];
  const recatDetails: Array<{ id: string; nameEn: string; from: string; to: string }> = [];
  const cloudinaryNormalized: Array<{ id: string; before: string; after: string; publicId: string }> = [];
  const missingImageExport: Array<{
    id: string;
    nameEn: string;
    brand: string;
    categoryId: string;
    packSize: string;
    barcode: string;
    isDeleted: boolean;
    currentImageUrl: string;
    imageSource: string;
    priority: 'P1_MISSING_OR_PLACEHOLDER';
  }> = [];

  let brandEnrichedCount = 0;
  let packSizeEnrichedCount = 0;
  let comparisonQueryCount = 0;
  let mrpUnverifiedFlaggedCount = 0;
  let studioWebpCount = 0;
  let realOffPhotoCount = 0;
  let cloudinaryOkCount = 0;

  for (const doc of masterDocs) {
    if (deleteIds.has(doc.id)) continue;

    const d = doc.data;
    const isActiveDoc = d.isDeleted !== true;
    const updates: DocData = {};
    const changes: string[] = [];

    // Track missing/placeholder images even for archived non-deleted checks, prioritizing active docs
    const currentImg = String(d.imageUrl || '').trim();
    const imgSrc = classifyImageSource(doc.id, currentImg, manifest);
    if (isActiveDoc) {
      if (imgSrc === 'cloudinary') cloudinaryOkCount++;
      else if (imgSrc === 'openfoodfacts_webp') realOffPhotoCount++;
      else if (imgSrc === 'studio_webp') studioWebpCount++;
    }

    if (!isActiveDoc) {
      continue;
    }

    // Recategorization
    const nextCat = resolveTargetCategory(doc.id, d);
    if (nextCat && validCategories.has(nextCat) && nextCat !== d.categoryId) {
      updates.categoryId = nextCat;
      changes.push(`categoryId:${String(d.categoryId || '')}->${nextCat}`);
      recatDetails.push({
        id: doc.id,
        nameEn: getNameEn(d),
        from: String(d.categoryId || ''),
        to: nextCat,
      });
    }

    // Promoted GS1 barcode from deduplicated loser
    const promotedBc = promotedBarcodes.get(doc.id);
    if (promotedBc && d.barcode !== promotedBc) {
      updates.barcode = String(promotedBc);
      changes.push(`barcode_promoted:${promotedBc}`);
    }

    // Optional field enrichment: brand, packSize, comparisonQuery, mrpVerified
    const derivedBrand = deriveBrand(d);
    if (!String(d.brand || '').trim() && derivedBrand) {
      updates.brand = derivedBrand;
      changes.push('brand');
      brandEnrichedCount++;
    }

    const rawUnit = String(d.unit || '');
    const derivedPackSize = String(d.packSize || '').trim() || normalizePackSize(rawUnit);
    if (!String(d.packSize || '').trim() && derivedPackSize) {
      updates.packSize = derivedPackSize;
      changes.push('packSize');
      packSizeEnrichedCount++;
    }

    const finalBrand = String(updates.brand || d.brand || '').trim();
    const finalPackSize = String(updates.packSize || d.packSize || rawUnit).trim();
    const nextQuery = buildComparisonQuery(finalBrand, getNameEn(d), finalPackSize);
    if (nextQuery && d.comparisonQuery !== nextQuery) {
      updates.comparisonQuery = nextQuery;
      changes.push('comparisonQuery');
      comparisonQueryCount++;
    }

    if (d.source === 'openfoodfacts-in' && d.mrpVerified !== false) {
      updates.mrpVerified = false;
      changes.push('mrpVerified:false');
      mrpUnverifiedFlaggedCount++;
    }

    // Cloudinary normalization + imagePublicId
    const cloudNorm = normalizeCloudinaryUrl(currentImg);
    if (cloudNorm) {
      if (cloudNorm.changed) {
        updates.imageUrl = cloudNorm.nextUrl;
        changes.push('cloudinary_f_auto_q_auto');
      }
      if (cloudNorm.publicId && d.imagePublicId !== cloudNorm.publicId) {
        updates.imagePublicId = cloudNorm.publicId;
        changes.push('imagePublicId');
      }
      if (cloudNorm.changed || (cloudNorm.publicId && d.imagePublicId !== cloudNorm.publicId)) {
        cloudinaryNormalized.push({
          id: doc.id,
          before: currentImg,
          after: cloudNorm.nextUrl,
          publicId: cloudNorm.publicId,
        });
      }
    }

    if (d.imageSource !== imgSrc) {
      updates.imageSource = imgSrc;
      changes.push(`imageSource:${imgSrc}`);
    }

    if (imgSrc === 'placeholder') {
      missingImageExport.push({
        id: doc.id,
        nameEn: getNameEn(d),
        brand: finalBrand,
        categoryId: String(updates.categoryId || d.categoryId || ''),
        packSize: finalPackSize,
        barcode: String(updates.barcode || d.barcode || ''),
        isDeleted: false,
        currentImageUrl: currentImg,
        imageSource: imgSrc,
        priority: 'P1_MISSING_OR_PLACEHOLDER',
      });
    }

    if (Object.keys(updates).length > 0) {
      updates.remediationBatch = REMEDIATION_BATCH_TAG;
      updates.updatedAt = nowIso;
      masterPatches.push({ id: doc.id, updates, changes });
    }
  }

  // 3. Write missing/placeholder image SKUs export (JSON + CSV)
  const missingJsonPath = path.resolve(`${opts.reportPrefix}.json`);
  const missingCsvPath = path.resolve(`${opts.reportPrefix}.csv`);
  fs.mkdirSync(path.dirname(missingJsonPath), { recursive: true });
  fs.writeFileSync(
    missingJsonPath,
    JSON.stringify(
      {
        generatedAt: nowIso,
        projectId: adapter.projectId,
        summary: {
          activeMissingOrPlaceholder: missingImageExport.length,
          activeSyntheticStudioWebp: studioWebpCount,
          activeOpenFoodFactsRealPhoto: realOffPhotoCount,
          activeCloudinaryReady: cloudinaryOkCount,
        },
        items: missingImageExport,
      },
      null,
      2
    ),
    'utf8'
  );

  const csvHeaders = ['id', 'nameEn', 'brand', 'categoryId', 'packSize', 'barcode', 'currentImageUrl', 'priority'];
  const csvLines = [
    csvHeaders.join(','),
    ...missingImageExport.map((row) =>
      csvHeaders.map((h) => csvEscape((row as Record<string, unknown>)[h])).join(',')
    ),
  ];
  fs.writeFileSync(missingCsvPath, `${csvLines.join('\n')}\n`, 'utf8');

  // 4. Write safety backup JSON BEFORE any mutation
  const backupPath = path.resolve(opts.backupOut);
  fs.mkdirSync(path.dirname(backupPath), { recursive: true });
  fs.writeFileSync(
    backupPath,
    JSON.stringify(
      {
        meta: {
          script: 'scripts/remediate-phase2.ts',
          batch: REMEDIATION_BATCH_TAG,
          projectId: adapter.projectId,
          backend: adapter.backendLabel,
          mode: opts.apply ? 'apply' : 'dry-run',
          generatedAt: nowIso,
        },
        counts: {
          scannedMasterItems: masterDocs.length,
          scannedStoreItems: storeDocs.length,
          recategorized: recatDetails.length,
          duplicatesToDelete: dedupPlan.length,
          duplicatesActiveLosers: dedupPlan.filter((d) => !d.loserIsDeleted).length,
          duplicatesArchivedLosers: dedupPlan.filter((d) => d.loserIsDeleted).length,
          storeItemsToRepoint: storeRepoints.length,
          docsPatched: masterPatches.length,
          brandEnriched: brandEnrichedCount,
          packSizeEnriched: packSizeEnrichedCount,
          comparisonQueryGenerated: comparisonQueryCount,
          mrpVerifiedSetFalse: mrpUnverifiedFlaggedCount,
          cloudinaryUrlsNormalized: cloudinaryNormalized.length,
          missingOrPlaceholderExported: missingImageExport.length,
          activeSyntheticStudioWebp: studioWebpCount,
        },
        dedupPlan,
        storeRepoints,
        recatDetails,
        cloudinaryNormalized,
        deletedSnapshots: dedupPlan.map((d) => ({ id: d.loserId, snapshot: masterMap.get(d.loserId)?.data || {} })),
        patchedSnapshots: masterPatches.map((p) => ({
          id: p.id,
          updates: p.updates,
          before: masterMap.get(p.id)?.data || {},
        })),
      },
      null,
      2
    ),
    'utf8'
  );

  // 5. Apply mutations ONLY if --apply is explicitly passed
  let appliedPatches = 0;
  let appliedDeletes = 0;
  let appliedRepoints = 0;

  if (opts.apply) {
    for (const p of masterPatches) {
      await adapter.patchDoc('master_items', p.id, p.updates);
      appliedPatches++;
    }
    for (const rp of storeRepoints) {
      await adapter.patchDoc('store_items', rp.storeItemId, {
        masterItemId: rp.toMasterId,
        remediationBatch: REMEDIATION_BATCH_TAG,
        updatedAt: nowIso,
      });
      appliedRepoints++;
    }
    for (const d of dedupPlan) {
      await adapter.deleteDoc('master_items', d.loserId);
      appliedDeletes++;
    }
    await adapter.flush();
  }

  // 6. Summary Output
  const recatByTarget = new Map<string, number>();
  for (const r of recatDetails) recatByTarget.set(r.to, (recatByTarget.get(r.to) || 0) + 1);

  console.log('\n=== Phase 2 Remediation Summary ===');
  console.log(`Scanned master_items: ${masterDocs.length} | store_items: ${storeDocs.length}`);
  console.log(`Recategorized: ${recatDetails.length} -> ${JSON.stringify(Object.fromEntries(recatByTarget))}`);
  console.log(
    `Duplicates to delete directly: ${dedupPlan.length} (activeLosers=${dedupPlan.filter((d) => !d.loserIsDeleted).length}, archivedLosers=${dedupPlan.filter((d) => d.loserIsDeleted).length}, storeRepoints=${storeRepoints.length})`
  );
  console.log(
    `Fields enriched: brand=${brandEnrichedCount}, packSize=${packSizeEnrichedCount}, comparisonQuery=${comparisonQueryCount}, mrpVerified=false:${mrpUnverifiedFlaggedCount}`
  );
  console.log(`Cloudinary URLs normalized (f_auto,q_auto + imagePublicId): ${cloudinaryNormalized.length}`);
  console.log(`Total active docs to patch: ${masterPatches.length}`);
  console.log(
    `Image readiness (surviving active): cloudinary=${cloudinaryOkCount}, openfoodfacts_webp=${realOffPhotoCount}, studio_webp=${studioWebpCount}, missing/placeholder=${missingImageExport.length}`
  );
  console.log(`Safety backup: ${backupPath}`);
  console.log(`Missing-image exports: ${missingJsonPath}, ${missingCsvPath}`);

  if (dedupPlan.length > 0) {
    console.log('\n--- Duplicate Resolution Preview ---');
    for (const d of dedupPlan) {
      console.log(
        `  [${d.reason}] KEEP=${d.winnerId} | DELETE=${d.loserId} (archived=${d.loserIsDeleted})${d.promotedBarcode ? ` | PROMOTED_BC="${d.promotedBarcode}"` : ''}`
      );
    }
  }

  if (opts.apply) {
    console.log(
      `\n[APPLIED] master_items patched=${appliedPatches}, deleted=${appliedDeletes}, store_items repointed=${appliedRepoints}`
    );
  } else {
    console.log('\n[DRY-RUN] Zero Firestore documents were modified.');
    console.log('Review backup & reports, then run with --apply.');
  }
}

run().catch((err: unknown) => {
  console.error('[remediate-phase2] ERROR:', err instanceof Error ? err.message : err);
  process.exit(1);
});
