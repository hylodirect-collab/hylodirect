'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AlertTriangle, ArrowLeft, RefreshCw } from 'lucide-react';
import { navigateSmartBack } from '@/lib/navigation/smart-back';

export default function AdminErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const params = useParams<{ locale?: string }>();
  const router = useRouter();
  const locale = params?.locale === 'kn' ? 'kn' : 'en';

  useEffect(() => {
    console.error('[AdminRouteError]', {
      route: `/${locale}/admin`,
      digest: error?.digest,
      message: error?.message,
    });
  }, [error, locale]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-10">
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-base font-extrabold text-slate-950">
          Admin view hit an unexpected error
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
          Reload this Admin section or return to the main Admin Console.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={() => navigateSmartBack(router, `/${locale}/admin`)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Admin</span>
          </button>
        </div>
        <div className="mt-3">
          <Link
            href={`/${locale}/admin`}
            className="text-xs font-bold text-[#1E3A8A] hover:underline"
          >
            Go to Admin Console
          </Link>
        </div>
      </div>
    </div>
  );
}
