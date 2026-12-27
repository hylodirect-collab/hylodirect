import { Suspense } from 'react';
import { StoreOwnerAuthPortal } from '@/components/vendor/StoreOwnerAuthPortal';

export default function VendorOnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F5F7FB] dark:bg-slate-950 text-xs font-semibold text-slate-500 dark:text-slate-400">
          Loading Seller Onboarding...
        </div>
      }
    >
      <StoreOwnerAuthPortal forceOnboardingView />
    </Suspense>
  );
}
