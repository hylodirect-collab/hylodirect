/**
 * Shared safety guard & idempotent writer helpers for HyloDirect seed CLI scripts.
 */

export function parseSeedCliFlags(argv = process.argv.slice(2)) {
  const force = argv.includes('--force');
  const preserveExisting = !force || argv.includes('--preserve-existing');
  const dryRun = argv.includes('--dry-run');
  const allowProd = argv.includes('--allow-prod');
  return { force, preserveExisting, dryRun, allowProd };
}

export function assertSeedScriptEnvironment(flags) {
  const env = (process.env.APP_ENV || process.env.VERCEL_ENV || process.env.NODE_ENV || 'development')
    .trim()
    .toLowerCase();
  if (env === 'production' && !flags.allowProd) {
    throw new Error(
      'Seed script refused under production environment. Pass --allow-prod only when intentionally seeding staging/pilot.'
    );
  }
}

export async function commitSeedOpsSafely(db, ops, flags) {
  let skippedExisting = 0;
  let written = 0;
  const CHUNK_SIZE = 50;

  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    let toWrite = chunk;
    if (flags.preserveExisting && chunk.length > 0) {
      const snaps = await db.getAll(...chunk.map((op) => op.ref));
      const existsSet = new Set(snaps.filter((s) => s.exists).map((s) => s.id));
      toWrite = chunk.filter((op) => !existsSet.has(op.ref.id));
      skippedExisting += chunk.length - toWrite.length;
    }

    if (flags.dryRun) {
      written += toWrite.length;
      continue;
    }

    if (toWrite.length > 0) {
      const batch = db.batch();
      for (const op of toWrite) {
        batch.set(op.ref, op.data, { merge: true });
      }
      await batch.commit();
      written += toWrite.length;
    }
  }

  return { written, skippedExisting };
}
