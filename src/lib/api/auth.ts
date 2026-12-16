import type { DecodedIdToken } from 'firebase-admin/auth';
import type { NextRequest } from 'next/server';
import { adminAuth } from '@/lib/firebase/admin';

export class ApiAuthenticationError extends Error {
  constructor(
    message: string,
    public readonly status = 401
  ) {
    super(message);
    this.name = 'ApiAuthenticationError';
  }
}

export async function requireApiIdentity(req: NextRequest): Promise<DecodedIdToken> {
  const authorization = req.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) {
    throw new ApiAuthenticationError('Unauthorized');
  }

  try {
    return await adminAuth.verifyIdToken(authorization.slice('Bearer '.length));
  } catch {
    throw new ApiAuthenticationError('Invalid or expired authentication token.');
  }
}

export function requireAdminRole(identity: DecodedIdToken): void {
  if (identity.role !== 'admin') {
    throw new ApiAuthenticationError('Forbidden', 403);
  }
}
