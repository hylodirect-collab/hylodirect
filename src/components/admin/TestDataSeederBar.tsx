'use client';

import { useState } from 'react';
import { useLocale } from 'next-intl';
import { CheckCircle2, ChevronDown, Database, Loader2, RotateCcw, Trash2 } from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { apiFetch } from '@/lib/api/client';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { HoldToConfirmButton } from '@/components/ui/glass-controls';

interface TestDataSeederBarProps {
  onSeeded?: () => void;
}

type SeedPreset = 'minimal' | 'standard' | 'large';

export function TestDataSeederBar({ onSeeded }: TestDataSeederBarProps) {
  const { user } = useAuthSession();
  const isKn = useLocale() === 'kn';
  const [preset, setPreset] = useState<SeedPreset>('standard');
  const [minProducts, setMinProducts] = useState<number>(10);
  const [expanded, setExpanded] = useState(false);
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
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="flex min-h-[48px] w-full items-center justify-between gap-2 px-4 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800 rounded-2xl"
      >
        <span className="flex min-w-0 items-center gap-2">
          <Database className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
          <span className="truncate text-xs font-extrabold text-slate-900 dark:text-slate-100">
            QA / Developer Tools
          </span>
          <span className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-500 dark:text-slate-400">
            Non-Production
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {expanded && (
        <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 px-4 pt-3 pb-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Seeds 6 Admin roles, 5 Customers, 15+ Store Owner lifecycle states (Draft, GST/Non-GST,
            Submitted, Review, Changes, Approved, Rejected, Suspended), Master SKUs, SKU Sync Queue,
            Orders &amp; Notifications. See <code className="rounded bg-slate-100 dark:bg-slate-800 px-1">docs/TEST_DATA_AND_REALTIME_SCENARIOS.md</code>.
          </p>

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
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
            />

            <label className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>Min SKUs:</span>
              <input
                type="number"
                min={1}
                max={50}
                value={minProducts}
                onChange={(e) => setMinProducts(Math.max(1, Math.min(50, Number(e.target.value) || 10)))}
                disabled={busy !== null}
                className="w-11 bg-transparent text-center font-bold text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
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

            <HoldToConfirmButton
              disabled={busy !== null}
              busy={busy === 'reset'}
              onConfirm={() => runAction('reset')}
              label={isKn ? 'ಮರುಹೊಂದಿಸಿ ಮತ್ತು ಬೀಜ ಬಿತ್ತಿರಿ' : 'Reset & Seed'}
              holdingLabel={isKn ? 'ಮರುಹೊಂದಿಸಲು ಹಿಡಿದುಕೊಳ್ಳಿ' : 'Keep holding to reset'}
              busyLabel={isKn ? 'ಮರುಹೊಂದಿಸಲಾಗುತ್ತಿದೆ…' : 'Resetting…'}
              assistiveConfirmPrompt={isKn ? 'QA ಡೇಟಾವನ್ನು ಮರುಹೊಂದಿಸಿ ತುಂಬಬೇಕೇ?' : 'Reset and reseed QA test data?'}
              ariaLabel={
                isKn
                  ? 'QA ಪರೀಕ್ಷಾ ಡೇಟಾವನ್ನು ಮರುಹೊಂದಿಸಿ ಮತ್ತೆ ತುಂಬಲು ಒತ್ತಿ ಹಿಡಿಯಿರಿ'
                  : 'Press and hold to reset and reseed QA test data'
              }
              locale={isKn ? 'kn' : 'en'}
              icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
              variant="neutral"
              className="px-2.5 py-1.5"
            />

            <HoldToConfirmButton
              disabled={busy !== null}
              busy={busy === 'wipe'}
              onConfirm={() => runAction('wipe')}
              label={isKn ? 'ಅಳಿಸಿ' : 'Wipe'}
              holdingLabel={isKn ? 'ಅಳಿಸಲು ಹಿಡಿದುಕೊಳ್ಳಿ' : 'Keep holding to wipe'}
              busyLabel={isKn ? 'ಅಳಿಸಲಾಗುತ್ತಿದೆ…' : 'Wiping…'}
              assistiveConfirmPrompt={isKn ? 'QA ಪರೀಕ್ಷಾ ಡೇಟಾವನ್ನು ಅಳಿಸಬೇಕೇ?' : 'Wipe QA test data?'}
              ariaLabel={isKn ? 'QA ಪರೀಕ್ಷಾ ಡೇಟಾವನ್ನು ಅಳಿಸಲು ಒತ್ತಿ ಹಿಡಿಯಿರಿ' : 'Press and hold to wipe QA test data'}
              locale={isKn ? 'kn' : 'en'}
              icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
              className="px-2.5 py-1.5"
            />
          </div>

          {message && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10B981]" />
              <span className="break-words">{message}</span>
            </div>
          )}

          {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
        </div>
      )}
    </div>
  );
}
