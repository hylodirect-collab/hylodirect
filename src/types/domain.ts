export type UserRole = 'customer' | 'vendor' | 'runner' | 'admin';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  approvalStatus: 'APPROVED' | 'PENDING_APPROVAL';
  cityId: string;
  lateCancelCount: number;
  codRestricted: boolean;
  walletBalance: number;
  createdAt: string;
}