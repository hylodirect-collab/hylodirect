/**
 * Local full-lifecycle E2E runner (CR-51).
 *
 * Safety:
 * - Launches Firebase Emulators (auth:9099, firestore:8080) with project `demo-hylodirect`.
 * - Overrides any `.env.local` production credentials with emulator-only env vars.
 * - Seeds deterministic generic demo data via `scripts/seed-e2e-emulator.ts`.
 * - Starts local Next.js dev server on http://localhost:3000.
 * - Runs `tests/e2e/full-lifecycle.spec.ts` and tears everything down cleanly.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const PROJECT_ID = 'demo-hylodirect';
const AUTH_HOST = '127.0.0.1:9099';
const FS_HOST = '127.0.0.1:8080';
const APP_URL = 'http://localhost:3000';

function findJavaBinDir() {
  if (process.env.JAVA_HOME && fs.existsSync(path.join(process.env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'))) {
    return path.join(process.env.JAVA_HOME, 'bin');
  }
  const onPath = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['java'], { stdio: 'pipe', encoding: 'utf8' });
  if (onPath.status === 0 && onPath.stdout.trim()) {
    return path.dirname(onPath.stdout.trim().split(/\r?\n/)[0]);
  }
  if (process.platform === 'win32') {
    const roots = [
      'C:\\Program Files\\Eclipse Adoptium',
      'C:\\Program Files\\Java',
      'C:\\Program Files\\Microsoft',
      'C:\\Program Files\\Android\\Android Studio\\jbr',
    ];
    for (const root of roots) {
      if (!fs.existsSync(root)) continue;
      if (fs.existsSync(path.join(root, 'bin', 'java.exe'))) return path.join(root, 'bin');
      for (const entry of fs.readdirSync(root)) {
        const bin = path.join(root, entry, 'bin');
        if (fs.existsSync(path.join(bin, 'java.exe'))) return bin;
      }
    }
  }
  return null;
}

function waitForPort(host, port, timeoutMs = 120_000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const sock = net.connect({ host, port });
      sock.once('connect', () => {
        sock.destroy();
        resolve();
      });
      sock.once('error', () => {
        sock.destroy();
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timed out waiting for ${host}:${port}`));
        } else {
          setTimeout(attempt, 400);
        }
      });
    };
    attempt();
  });
}

async function waitForHttp(url, timeoutMs = 60_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 600));
  }
  throw new Error(`Timed out waiting for HTTP ${url}`);
}

function buildEmulatorEnv(javaBinDir) {
  const env = { ...process.env };
  // Never pass production service-account secrets to emulator processes
  delete env.FIREBASE_CLIENT_EMAIL;
  delete env.FIREBASE_PRIVATE_KEY;
  delete env.FIREBASE_SERVICE_ACCOUNT_JSON;
  delete env.FIREBASE_SERVICE_ACCOUNT_KEY;
  delete env.GOOGLE_APPLICATION_CREDENTIALS;

  env.FIREBASE_PROJECT_ID = PROJECT_ID;
  env.GCLOUD_PROJECT = PROJECT_ID;
  env.FIRESTORE_EMULATOR_HOST = FS_HOST;
  env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
  env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS = 'true';
  env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
  env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = PROJECT_ID;
  env.NEXT_PUBLIC_FIREBASE_API_KEY = 'demo-api-key';
  env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = `${PROJECT_ID}.firebaseapp.com`;
  env.NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY = '';
  env.BASE_URL = APP_URL;

  if (javaBinDir) {
    env.JAVA_HOME = path.dirname(javaBinDir);
    env.PATH = `${javaBinDir}${path.delimiter}${env.PATH || ''}`;
  }
  return env;
}

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore
    }
  }
}

function spawnBin(cmd, args, env) {
  return spawn(cmd, args, {
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
}

async function main() {
  const javaBinDir = findJavaBinDir();
  if (!javaBinDir) {
    console.error('[e2e:local] Java 17+ was not found on this machine. Install Eclipse Temurin JDK 21 and retry.');
    process.exit(1);
  }
  console.log(`[e2e:local] Using Java from: ${javaBinDir}`);
  const env = buildEmulatorEnv(javaBinDir);

  let emulatorsProc = null;
  let serverProc = null;

  try {
    emulatorsProc = spawnBin(
      'firebase',
      ['emulators:start', '--only', 'auth,firestore', '--project', PROJECT_ID],
      env
    );

    await Promise.all([waitForPort('127.0.0.1', 9099), waitForPort('127.0.0.1', 8080)]);
    console.log('[e2e:local] Firebase Auth & Firestore emulators ready.');

    const seedRes = spawnSync(
      process.execPath,
      ['scripts/seed-e2e-emulator.ts'],
      { env, stdio: 'inherit' }
    );
    if (seedRes.status !== 0) {
      throw new Error(`Emulator seed failed with exit code ${seedRes.status}`);
    }

    serverProc = spawnBin(
      'node',
      ['node_modules/next/dist/bin/next', 'dev', '-p', '3000'],
      env
    );
    await waitForHttp(`${APP_URL}/en`, 90_000);
    console.log('[e2e:local] Local Next.js server ready on http://localhost:3000.');

    const pwArgs = [
      'playwright',
      'test',
      'tests/e2e/full-lifecycle.spec.ts',
      '--workers=1',
      '--reporter=list',
      ...process.argv.slice(2),
    ];
    const pwRes = spawnSync('npx', pwArgs, {
      env,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    process.exitCode = pwRes.status ?? 1;
  } finally {
    killTree(serverProc);
    killTree(emulatorsProc);
  }
}

main().catch((err) => {
  console.error('[e2e:local] ERROR:', err instanceof Error ? err.message : err);
  process.exit(1);
});
