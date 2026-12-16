'use client';

import { useState } from 'react';
import { CheckCircle2, Database, Loader2, Trash2 } from 'lucide-react';
import { clientAuth } from '@/lib/firebase/client';

interface TestDataSeederBarProps {
  onSeeded?: () => void;
}

export function TestDataSeederBar({ onSeeded }: TestDataSeederBarProps) {
  const [busy, setBusy] = useState<'seed' | 'wipe' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runAction = async (action: 'seed' | 'wipe') => {
    setBusy(action);
    setMessage(null);
    setError(null);
    try {
      const user = clientAuth.currentUser;
      if (!user) {
        setError('Please sign in as Admin first.');
        return;
      }
      const token = await user.getIdToken();
      const res = await fetch('/api/v1/admin/seed-test-data', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Operation failed.');
        return;
      }
      if (action === 'seed') {
        setMessage(
          'Seeded! Customer: customer.test@hylodirect.in | Store Owner: store.test@hylodirect.in | Password: Test@1234'
        );
      } else {
        setMessage(data.message || 'Test data wiped.');
      }
      onSeeded?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-[#1E3A8A]" />
          <div>
            <p className="text-xs font-extrabold text-slate-900">QA Test Data Seeder</p>
            <p className="text-[11px] text-slate-500">
              Seeds Customer + Store Owner accounts, test kirana, 5 items, 2 offers &amp; 1 sample order.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => runAction('seed')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3 py-1.5 text-xs font-bold text-[#F59E0B] hover:bg-[#1E3A8A]/95 disabled:opacity-50"
          >
            {busy === 'seed' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Seed Test Data
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => runAction('wipe')}
            className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
          >
            {busy === 'wipe' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
            Wipe
          </button>
        </div>
      </div>

      {message && (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10B981]" />
          <span className="break-all">{message}</span>
        </div>
      )}

      {error && (
        <p className="mt-2 text-[11px] font-semibold text-rose-600">{error}</p>
      )}
    </div>
  );
}
