import { initializeApp, getApps, cert, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

function sanitizePrivateKey(raw?: string): string | undefined {
  if (!raw) return undefined;
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1);
  }
  return cleaned
    .replace(/\\\\n/g, '\n')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n');
}

interface ParsedServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

function parseServiceAccountFromJsonEnv(): ParsedServiceAccount | null {
  const rawBlob =
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() ||
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim() ||
    '';
  if (!rawBlob) return null;

  const candidates = [rawBlob];
  if (!rawBlob.startsWith('{')) {
    try {
      candidates.push(Buffer.from(rawBlob, 'base64').toString('utf8'));
    } catch {
      // ignore invalid base64
    }
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as {
        project_id?: string;
        projectId?: string;
        client_email?: string;
        clientEmail?: string;
        private_key?: string;
        privateKey?: string;
      };
      const projectId = (parsed.project_id || parsed.projectId || '').trim();
      const clientEmail = (parsed.client_email || parsed.clientEmail || '').trim();
      const privateKey = sanitizePrivateKey(parsed.private_key || parsed.privateKey);
      if (projectId && clientEmail && privateKey) {
        return { projectId, clientEmail, privateKey };
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

function resolveExplicitServiceAccount(): ParsedServiceAccount | null {
  const jsonAccount = parseServiceAccountFromJsonEnv();
  if (jsonAccount) return jsonAccount;

  const projectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ||
    '';
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim() || '';
  const privateKey = sanitizePrivateKey(process.env.FIREBASE_PRIVATE_KEY);
  if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }
  return null;
}

const isNextBuildPhase = process.env.NEXT_PHASE === 'phase-production-build';
const firestoreEmulatorHost = process.env.FIRESTORE_EMULATOR_HOST?.trim() || '';
const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim() || '';
const isLocalEmulatorHost = (host: string) => /^(127\.0\.0\.1|localhost):\d+$/.test(host);

if (
  (firestoreEmulatorHost && !isLocalEmulatorHost(firestoreEmulatorHost)) ||
  (authEmulatorHost && !isLocalEmulatorHost(authEmulatorHost))
) {
  throw new Error(
    'UNSAFE_EMULATOR_HOST: Firebase emulator hosts must point to 127.0.0.1 or localhost.'
  );
}

const isEmulatorMode = Boolean(firestoreEmulatorHost || authEmulatorHost);
const serviceAccount = isEmulatorMode ? null : resolveExplicitServiceAccount();
const hasAdcOrEmulator = Boolean(
  process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() || isEmulatorMode
);
export const isFirebaseAdminConfigured = Boolean(serviceAccount || hasAdcOrEmulator);

let adminApp: App;
if (!getApps().length) {
  if (isEmulatorMode) {
    const projectId =
      process.env.FIREBASE_PROJECT_ID?.trim() ||
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ||
      'demo-hylodirect';
    adminApp = initializeApp({ projectId });
  } else if (serviceAccount) {
    adminApp = initializeApp({
      credential: cert({
        projectId: serviceAccount.projectId,
        clientEmail: serviceAccount.clientEmail,
        privateKey: serviceAccount.privateKey,
      }),
    });
  } else {
    const projectId =
      process.env.FIREBASE_PROJECT_ID?.trim() ||
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ||
      'hylodirect-unconfigured';
    adminApp = initializeApp({ projectId });
  }
} else {
  adminApp = getApps()[0]!;
}

function createFailFastProxy<T extends object>(target: T, serviceName: string): T {
  const shouldFailFast =
    !isNextBuildPhase &&
    !isFirebaseAdminConfigured &&
    process.env.NODE_ENV === 'production';
  if (!shouldFailFast) return target;

  return new Proxy(target, {
    get(obj, prop, receiver) {
      if (prop === 'then' || prop === Symbol.toStringTag) {
        return Reflect.get(obj, prop, receiver);
      }
      const val = Reflect.get(obj, prop, receiver);
      if (typeof val === 'function') {
        return () => {
          throw new Error(
            `FIREBASE_ADMIN_UNCONFIGURED: ${serviceName}.${String(prop)} called without service account credentials.`
          );
        };
      }
      return val;
    },
  });
}

export const adminAuth: Auth = createFailFastProxy(getAuth(adminApp), 'adminAuth');
export const adminDb: Firestore = createFailFastProxy(getFirestore(adminApp), 'adminDb');
