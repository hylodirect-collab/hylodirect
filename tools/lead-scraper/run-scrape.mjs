#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const args = { town: '', printOnly: false, depth: 2, concurrency: 2 };
  for (const arg of argv) {
    if (arg.startsWith('--town=')) args.town = arg.slice('--town='.length).trim().toLowerCase();
    else if (arg === '--print-only' || arg === '--dry-run') args.printOnly = true;
    else if (arg.startsWith('--depth=')) args.depth = Math.max(1, Math.min(5, Number(arg.slice(8)) || 2));
    else if (arg.startsWith('--c=')) args.concurrency = Math.max(1, Math.min(4, Number(arg.slice(4)) || 2));
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.town) {
    console.error('Usage: node run-scrape.mjs --town=<town> [--print-only] [--depth=2] [--c=2]');
    process.exit(1);
  }

  const townPath = path.join(__dirname, 'towns', `${args.town}.json`);
  if (!fs.existsSync(townPath)) {
    console.error(`Town config not found: ${townPath}`);
    process.exit(1);
  }

  const town = JSON.parse(fs.readFileSync(townPath, 'utf8'));
  const queries = Array.isArray(town.queries)
    ? town.queries.map((q) => (typeof q === 'string' ? q : q?.query)).filter(Boolean)
    : [];

  if (queries.length === 0) {
    console.error(`No queries configured in ${townPath}`);
    process.exit(1);
  }

  const dataDir = path.join(__dirname, 'data');
  const leadsDir = path.join(dataDir, 'leads');
  fs.mkdirSync(leadsDir, { recursive: true });

  const queriesFile = path.join(dataDir, 'queries.txt');
  const outCsv = path.join(leadsDir, `${town.city || args.town}-raw.csv`);
  fs.writeFileSync(queriesFile, `${queries.join('\n')}\n`, 'utf8');

  const dockerArgs = [
    'run',
    '--rm',
    '-v',
    `${dataDir}:/data`,
    'gosom/google-maps-scraper:latest',
    '-input',
    '/data/queries.txt',
    '-results',
    `/data/leads/${path.basename(outCsv)}`,
    '-geo',
    `${town.lat},${town.lng}`,
    '-radius',
    String(Math.round((Number(town.radiusKm || 12)) * 1000)),
    '-depth',
    String(args.depth),
    '-c',
    String(args.concurrency),
    '-lang',
    'en',
    '-exit-on-inactivity',
    '3m',
  ];

  console.log(`[lead-scraper] Town: ${town.displayName || town.city} (${queries.length} queries)`);
  console.log(`[lead-scraper] Output: ${outCsv}`);
  console.log(`[lead-scraper] Docker command:\n  docker ${dockerArgs.join(' ')}`);

  if (args.printOnly) {
    console.log('[lead-scraper] --print-only enabled; skipping docker execution.');
    return;
  }

  const res = spawnSync('docker', dockerArgs, { stdio: 'inherit' });
  if (res.error) {
    console.error('[lead-scraper] Failed to launch docker:', res.error.message);
    process.exit(1);
  }
  process.exit(res.status ?? 0);
}

main();
