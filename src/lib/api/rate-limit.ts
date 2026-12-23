import type { NextRequest } from 'next/server';
import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError } from '@/lib/api/auth';

export function getClientIp(req: NextRequest): string {
  const forwardedFor = req.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const first = forwardedFor.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  return realIp || 'unknown';
}

export async function enforceRateLimit(options: {
  scope: string;
  key: string;
  limit: number;
  windowMs: number;
  errorMessage: string;
}): Promise<void> {
  const docId = `${options.scope}_${createHash('sha256').update(options.key).digest('hex')}`;
  const ref = adminDb.collection('rate_limits').doc(docId);
  const now = Date.now();
  const expiresAt = Timestamp.fromMillis(now + Math.max(options.windowMs, 24 * 60 * 60 * 1000));

  const allowed = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() : null;
    const windowStart = typeof data?.windowStart === 'number' ? data.windowStart : 0;
    const count = typeof data?.count === 'number' ? data.count : 0;

    if (!snap.exists || now - windowStart >= options.windowMs) {
      tx.set(ref, {
        scope: options.scope,
        windowStart: now,
        count: 1,
        updatedAt: now,
        expiresAt,
      });
      return true;
    }

    if (count >= options.limit) {
      return false;
    }

    tx.update(ref, {
      count: count + 1,
      updatedAt: now,
      expiresAt,
    });
    return true;
  });

  if (!allowed) {
    throw new ApiAuthenticationError(options.errorMessage, 429, 'RATE_LIMITED');
  }
}
