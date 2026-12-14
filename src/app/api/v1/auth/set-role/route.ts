import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { UserRole } from '@/types/domain';

const ALLOWED_SIGNUP_ROLES: UserRole[] = ['customer', 'vendor'];

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const idToken = authHeader.split('Bearer ')[1];
    const decoded = await adminAuth.verifyIdToken(idToken);
    const { requestedRole } = (await req.json()) as { requestedRole?: UserRole };

    const userRef = adminDb.collection('users').doc(decoded.uid);
    const existingSnap = await userRef.get();

    if (existingSnap.exists) {
      const existingData = existingSnap.data()!;
      await adminAuth.setCustomUserClaims(decoded.uid, {
        role: existingData.role,
        approvalStatus: existingData.approvalStatus,
      });
      return NextResponse.json({
        role: existingData.role,
        approvalStatus: existingData.approvalStatus,
      });
    }

    const role: UserRole =
      requestedRole && ALLOWED_SIGNUP_ROLES.includes(requestedRole)
        ? requestedRole
        : 'customer';

    const approvalStatus = role === 'vendor' ? 'PENDING_APPROVAL' : 'APPROVED';

    await adminAuth.setCustomUserClaims(decoded.uid, { role, approvalStatus });

    await userRef.set({
      uid: decoded.uid,
      email: decoded.email ?? '',
      displayName: decoded.name ?? decoded.email?.split('@')[0] ?? 'User',
      role,
      approvalStatus,
      cityId: 'shiggaon',
      lateCancelCount: 0,
      codRestricted: false,
      walletBalance: 0,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ role, approvalStatus });
  } catch (error) {
    console.error('set-role error:', error);
    return NextResponse.json({ error: 'Failed to assign role' }, { status: 500 });
  }
}