'use client';

import { useState } from 'react';
import { CheckCircle2, Database, Loader2, RotateCcw, Trash2 } from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { apiFetch } from '@/lib/api/client';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';

interface TestDataSeederBarProps {
  onSeeded?: () => void;
}

type SeedPreset = 'minimal' | 'standard' | 'large';

export function TestDataSeederBar({ onSeeded }: TestDataSeederBarProps) {
  const { user } = useAuthSession();
  const [preset, setPreset] = useState<SeedPreset>('standard');
  const [minProducts, setMinProducts] = useState<number>(10);
  const [busy, setBusy] = useState<'seed' | 'reset' | 'wipe' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runAction = async (action: 'seed' | 'reset' | 'wipe') => {
    setBusy(action);
    setMessage(null);
    setError(null);
    try {
      if (!user) {
        setError('Please sign in as Super Admin first.');
        return;
      }
      const res = await apiFetch('/api/v1/admin/seed-test-data', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action,
          preset,
          minProductsBeforeSubmission: minProducts,
        }),
      });

      const rawText = await res.text();
      let data: { error?: string; message?: string; summary?: string } = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          setError(`Server returned non-JSON (${res.status}): ${rawText.slice(0, 120)}`);
          return;
        }
      }

      if (!res.ok) {
        setError(data.error || `Request failed with HTTP ${res.status}.`);
        return;
      }

      setMessage(
        data.summary ||
          data.message ||
          (action === 'wipe'
            ? 'Test data wiped.'
            : 'Comprehensive test data seeded successfully.')
      );
      onSeeded?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A8A]" />
          <div>
            <p className="text-xs font-extrabold text-slate-900">
              Comprehensive QA Test Data Seeder (Non-Production Only)
            </p>
            <p className="text-[11px] text-slate-500">
              Seeds 6 Admin roles, 5 Customers, 15+ Store Owner lifecycle states (Draft, GST/Non-GST,
              Submitted, Review, Changes, Approved, Rejected, Suspended), Master SKUs, SKU Sync Queue,
              Orders &amp; Notifications. See <code className="rounded bg-slate-100 px-1">docs/TEST_DATA_AND_REALTIME_SCENARIOS.md</code>.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <BrandedSelectField
            aria-label="Seed volume preset"
            value={preset}
            onChange={(value) => setPreset(value as SeedPreset)}
            disabled={busy !== null}
            title="Seed volume preset"
            options={[
              { value: 'minimal', label: 'Minimal Preset' },
              { value: 'standard', label: 'Standard Preset' },
              { value: 'large', label: 'Large Preset' },
            ]}
            className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800"
          />

          <label className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700">
            <span>Min SKUs:</span>
            <input
              type="number"
              min={1}
              max={50}
              value={minProducts}
              onChange={(e) => setMinProducts(Math.max(1, Math.min(50, Number(e.target.value) || 10)))}
              disabled={busy !== null}
              className="w-11 bg-transparent text-center font-bold text-slate-900 outline-none"
            />
          </label>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => runAction('seed')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3 py-1.5 text-xs font-bold text-[#F59E0B] hover:bg-[#1E3A8A]/95 disabled:opacity-50"
          >
            {busy === 'seed' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Seed Data
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => runAction('reset')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {busy === 'reset' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" />
            )}
            Reset &amp; Seed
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
          <span className="break-words">{message}</span>
        </div>
      )}

      {error && <p className="mt-2 text-[11px] font-semibold text-rose-600">{error}</p>}
    </div>
  );
}
