import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

// 1. Load environment variables from .env.local (or --env-file=...) BEFORE importing Firebase modules
const args = process.argv.slice(2);
function getFlagValue(prefix) {
  const found = args.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : undefined;
}
function hasFlag(flag) {
  return args.includes(flag);
}

const envFile = getFlagValue('--env-file=') || '.env.local';
if (fs.existsSync(envFile)) {
  const envText = fs.readFileSync(envFile, 'utf8');
  for (const line of envText.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    if (process.env[match[1]] !== undefined && process.env[match[1]] !== '') continue;
    let val = match[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[match[1]] = val;
  }
}

// 2. Register in-process Node module hook for `@/*` TypeScript imports so CLI shares `src/lib/seeding/comprehensive-seeder.ts`
const projectRoot = process.cwd();
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const basePath = path.join(projectRoot, 'src', specifier.slice(2));
      for (const candidate of [`${basePath}.ts`, `${basePath}.tsx`, path.join(basePath, 'index.ts')]) {
        if (fs.existsSync(candidate)) {
          return { shortCircuit: true, url: pathToFileURL(candidate).href };
        }
      }
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL) {
      const parentDir = path.dirname(new URL(context.parentURL).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
      const basePath = path.resolve(parentDir, specifier);
      for (const candidate of [basePath, `${basePath}.ts`, `${basePath}.tsx`]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return { shortCircuit: true, url: pathToFileURL(candidate).href };
        }
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith('.ts') || url.endsWith('.tsx')) {
      const filePath = new URL(url);
      const source = fs.readFileSync(filePath, 'utf8');
      const transpiled = ts.transpileModule(source, {
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          esModuleInterop: true,
        },
        fileName: url,
      });
      return {
        format: 'module',
        shortCircuit: true,
        source: transpiled.outputText,
      };
    }
    return nextLoad(url, context);
  },
});

const command = (args.find((a) => !a.startsWith('-')) || 'seed').toLowerCase();
const preset = getFlagValue('--preset=');
const extraMasterItemsRaw = getFlagValue('--master-count=');
const extraApprovedStoresRaw = getFlagValue('--extra-stores=');
const ordersPerStoreRaw = getFlagValue('--orders-per-store=');
const minProductsRaw = getFlagValue('--min-products=');
const includeAuthUsers = hasFlag('--wipe-auth') || hasFlag('--include-auth');
const dryRun = hasFlag('--dry-run');
const jsonOutput = hasFlag('--json');
const force = hasFlag('--force');
const preserveExisting = !force || hasFlag('--preserve-existing');

if (hasFlag('--help') || hasFlag('-h')) {
  console.log(`
HyloDirect Comprehensive Test Data Seeder & Reset CLI
Usage:
  node scripts/seed-comprehensive.mjs [seed|reset|wipe] [options]

Commands:
  seed     Idempotently seed all non-production test accounts, stores, catalog, SKUs, orders, notifications & audit logs (default)
  wipe     Remove all documents marked isTestData=true across seeded collections
  reset    Wipe existing test data, then perform a fresh comprehensive seed

Options:
  --preset=minimal|standard|large   Volume preset (default: standard)
  --master-count=<N>                Additional bulk master items to seed
  --extra-stores=<N>                Additional approved/submitted stores to seed
  --orders-per-store=<N>            Orders per approved store
  --min-products=<N>                Configure global minProductsBeforeSubmission (default: 10)
  --wipe-auth                       Also delete synthetic *.test@hylodirect.in Firebase Auth users on wipe/reset
  --preserve-existing               Default safety mode: avoid destructive reset/wipe unless --force is set
  --force                           Explicitly allow destructive reset/wipe operations
  --dry-run                         Print summary without mutating Firestore or Firebase Auth
  --env-file=<path>                 Path to env file (default: .env.local)
  --json                            Print full JSON result including credentials
`);
  process.exit(0);
}

const seederMod = await import('../src/lib/seeding/comprehensive-seeder.ts');
const {
  assertNonProductionEnvironment,
  runComprehensiveSeed,
  wipeComprehensiveTestData,
} = seederMod;

try {
  const env = assertNonProductionEnvironment();
  console.log(`[hylodirect-seed] Environment guard passed (env=${env}, dryRun=${dryRun})`);

  const seedOptions = {
    ...(preset ? { preset } : {}),
    ...(extraMasterItemsRaw !== undefined ? { extraMasterItems: Number(extraMasterItemsRaw) } : {}),
    ...(extraApprovedStoresRaw !== undefined ? { extraApprovedStores: Number(extraApprovedStoresRaw) } : {}),
    ...(ordersPerStoreRaw !== undefined ? { ordersPerApprovedStore: Number(ordersPerStoreRaw) } : {}),
    ...(minProductsRaw !== undefined ? { minProductsBeforeSubmission: Number(minProductsRaw) } : {}),
    dryRun,
  };

  if (command === 'wipe') {
    if (!force && !dryRun) {
      throw new Error('Wipe is destructive. Re-run with --force (or --dry-run to preview).');
    }
    const res = await wipeComprehensiveTestData({ includeAuthUsers, dryRun });
    if (jsonOutput) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(`[hylodirect-seed] Wipe complete (${res.totalDeletedDocs} docs removed, ${res.deletedAuthUsers} auth users deleted):`);
      console.table(res.deletedDocsByCollection);
    }
    process.exit(0);
  }

  if (command === 'reset') {
    if (!force && !dryRun) {
      throw new Error('Reset wipes test data before re-seeding. Pass --force (or use default "seed" which preserves custom docs, or --dry-run).');
    }
    const wiped = await wipeComprehensiveTestData({ includeAuthUsers, dryRun });
    console.log(`[hylodirect-seed] Reset wiped ${wiped.totalDeletedDocs} docs (${wiped.deletedAuthUsers} auth users).`);
  } else if (command !== 'seed') {
    console.error(`[hylodirect-seed] Unknown command "${command}". Use seed, reset, or wipe.`);
    process.exit(1);
  }

  const res = await runComprehensiveSeed({ ...seedOptions, preserveExisting });
  if (jsonOutput) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    console.log(`[hylodirect-seed] Seed complete (preset=${res.preset}, minProducts=${res.minProductsBeforeSubmission}, preserveExisting=${preserveExisting}):`);
    console.table(res.counts);
    console.log(`[hylodirect-seed] Synthetic non-prod accounts provisioned (${res.credentials.length}). Pass --json in local dev to inspect full fixture payload.`);
  }
} catch (err) {
  console.error('[hylodirect-seed] ERROR:', err instanceof Error ? err.message : err);
  process.exit(1);
}
