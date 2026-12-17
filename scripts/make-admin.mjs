import fs from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

// Parse .env.local without external dependencies
const envText = fs.readFileSync('.env.local', 'utf8');
for (const line of envText.split(/\r?\n/)) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match) {
    let val = match[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[match[1]] = val;
  }
}

initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
  }),
});

const email = process.argv[2];
const adminOnly = process.argv.includes('--admin-only');
if (!email) {
  console.error('Usage: node scripts/make-admin.mjs <email> [--admin-only]');
  process.exit(1);
}
const auth = getAuth();
const db = getFirestore();

const user = await auth.getUserByEmail(email);
const userRef = db.collection('users').doc(user.uid);
const userSnap = await userRef.get();
const existingData = userSnap.exists ? userSnap.data() || {} : {};
const existingRoles = Array.isArray(existingData.roles)
  ? existingData.roles.filter((r) => ['customer', 'vendor', 'runner', 'admin'].includes(r))
  : typeof existingData.role === 'string' && ['customer', 'vendor', 'runner', 'admin'].includes(existingData.role)
    ? [existingData.role]
    : ['customer'];

const nextRoles = adminOnly
  ? ['admin']
  : Array.from(new Set(['admin', ...existingRoles]));

await auth.setCustomUserClaims(user.uid, {
  ...(user.customClaims || {}),
  role: 'admin',
  roles: nextRoles,
  approvalStatus: 'APPROVED',
});
await userRef.set(
  {
    uid: user.uid,
    email: user.email || email,
    role: 'admin',
    roles: nextRoles,
    adminRole: existingData.adminRole || 'super_admin',
    approvalStatus: 'APPROVED',
    updatedAt: new Date().toISOString(),
  },
  { merge: true }
);

console.log(`[SUCCESS] ${email} (${user.uid}) is now a HyloDirect Admin! Roles: ${nextRoles.join(', ')}`);