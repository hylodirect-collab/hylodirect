'use client';

import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  HelpCircle,
  Search,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { HyloButtonLoader } from '@/components/common/HyloLoaders';
import { normalizePan, validatePan } from '@/lib/verification/indian-tax';

interface Props {
  locale: 'en' | 'kn';
  open: boolean;
  onClose: () => void;
  verifiedPhone?: string;
  initialPan?: string;
  onSelectGstin: (gstin: string) => void;
  onSwitchToNonGst: (prefillPan?: string) => void;
}

interface PanAssistResponse {
  method: 'pan';
  pan: string;
  entityType: string;
  providerConfigured: boolean;
  gstins: Array<{ gstin: string; stateName: string; status: string; legalName?: string }>;
  officialPortalUrl: string;
}

interface MobileAssistResponse {
  method: 'mobile';
  maskedMobile: string;
  matchedSavedGstin: string | null;
  officialPortalLoginUrl: string;
  supportsPublicMobileLookup: boolean;
}

export function GstinAssistanceDrawer({
  locale,
  open,
  onClose,
  verifiedPhone = '',
  initialPan = '',
  onSelectGstin,
  onSwitchToNonGst,
}: Props) {
  const isKn = locale === 'kn';
  const [tab, setTab] = useState<'pan' | 'mobile'>('pan');
  const [panInput, setPanInput] = useState(() => normalizePan(initialPan));
  const [mobileInput, setMobileInput] = useState(() => verifiedPhone);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [panResult, setPanResult] = useState<PanAssistResponse | null>(null);
  const [mobileResult, setMobileResult] = useState<MobileAssistResponse | null>(null);

  useEffect(() => {
    if (!open || !verifiedPhone || mobileInput) return;
    let active = true;
    queueMicrotask(() => {
      if (active) setMobileInput(verifiedPhone);
    });
    return () => {
      active = false;
    };
  }, [open, verifiedPhone, mobileInput]);

  if (!open) return null;

  const panCheck = validatePan(panInput);

  const handlePanLookup = async () => {
    setBusy(true);
    setError(null);
    setPanResult(null);
    try {
      const res = await apiFetch('/api/v1/seller/verification/gstin-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method: 'pan', pan: panInput }),
      });
      const data = (await res.json().catch(() => null)) as (PanAssistResponse & { error?: string }) | null;
      if (!res.ok || !data) {
        throw new Error(data?.error || 'Could not look up GSTIN with PAN.');
      }
      setPanResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete PAN lookup.');
    } finally {
      setBusy(false);
    }
  };

  const handleMobileLookup = async () => {
    setBusy(true);
    setError(null);
    setMobileResult(null);
    try {
      const res = await apiFetch('/api/v1/seller/verification/gstin-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method: 'mobile', mobile: mobileInput || verifiedPhone }),
      });
      const data = (await res.json().catch(() => null)) as (MobileAssistResponse & { error?: string }) | null;
      if (!res.ok || !data) {
        throw new Error(data?.error || 'Could not check mobile GSTIN options.');
      }
      setMobileResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check mobile options.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gstin-assist-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        className="max-h-[90svh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-[#F59E0B]">
              <HelpCircle className="h-5 w-5" />
            </div>
            <div>
              <h3 id="gstin-assist-title" className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                {isKn ? 'ನಿಮ್ಮ GSTIN ಹುಡುಕಲು ಸಹಾಯ' : 'Find Your GSTIN Easily'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {isKn
                  ? 'ನೋಂದಣಿ ಬಿಡದೆ PAN ಅಥವಾ ಮೊಬೈಲ್ ಮಾರ್ಗದರ್ಶನದಿಂದ ಹುಡುಕಿ.'
                  : 'Quick ways to locate your 15-digit GSTIN without leaving onboarding.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => {
              setTab('pan');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition ${
              tab === 'pan' ? 'bg-white dark:bg-slate-900 text-[#1E3A8A] dark:text-blue-300 shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            {isKn ? 'PAN ಮೂಲಕ ಹುಡುಕಿ' : 'Find using PAN'}
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('mobile');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition ${
              tab === 'mobile' ? 'bg-white dark:bg-slate-900 text-[#1E3A8A] dark:text-blue-300 shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            {isKn ? 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯಿಂದ' : 'Using Mobile Number'}
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-800 dark:text-rose-300">
            {error}
          </p>
        )}

        {tab === 'pan' ? (
          <div className="mt-4 space-y-3">
            <div>
              <label htmlFor="assist-pan-input" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isKn ? '10-ಅಂಕಿಯ PAN ಸಂಖ್ಯೆ ನಮೂದಿಸಿ' : 'Enter your 10-character PAN'}
              </label>
              <div className="flex gap-2">
                <input
                  id="assist-pan-input"
                  type="text"
                  maxLength={10}
                  value={panInput}
                  onChange={(e) => setPanInput(normalizePan(e.target.value))}
                  placeholder="ABCDE1234F"
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 font-mono text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
                />
                <button
                  type="button"
                  disabled={!panCheck.valid || busy}
                  onClick={() => void handlePanLookup()}
                  className="rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#14295F] disabled:opacity-50"
                >
                  {busy ? <HyloButtonLoader label={isKn ? 'ಹುಡುಕುತ್ತಿದೆ' : 'Checking'} /> : isKn ? 'ಹುಡುಕಿ' : 'Check'}
                </button>
              </div>
              {panCheck.valid && (
                <p className="mt-1 text-xs font-semibold text-[#10B981]">
                  {isKn ? 'ಮಾನ್ಯ PAN' : 'Valid PAN'} · {panCheck.entityType}
                </p>
              )}
            </div>

            {panResult && (
              <div className="space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-3.5 text-xs">
                {panResult.gstins.length > 0 ? (
                  <>
                    <p className="font-bold text-slate-900 dark:text-slate-100">
                      {isKn ? 'ಈ PAN ಗೆ ಲಿಂಕ್ ಆದ GSTIN ಗಳು:' : 'GSTINs linked to this PAN:'}
                    </p>
                    {panResult.gstins.map((item) => (
                      <button
                        key={item.gstin}
                        type="button"
                        onClick={() => {
                          onSelectGstin(item.gstin);
                          onClose();
                        }}
                        className="flex w-full items-center justify-between rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-white dark:bg-slate-900 p-3 text-left transition hover:border-[#10B981]"
                      >
                        <div>
                          <p className="font-mono text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300">{item.gstin}</p>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {[item.legalName, item.stateName, item.status].filter(Boolean).join(' • ')}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[#10B981] px-2.5 py-1 text-xs font-bold text-white">
                          {isKn ? 'ಬಳಸಿ' : 'Use'}
                          <ArrowRight className="h-3 w-3" />
                        </span>
                      </button>
                    ))}
                  </>
                ) : (
                  <>
                    <p className="font-bold text-slate-900 dark:text-slate-100">
                      {isKn
                        ? 'ಅಧಿಕೃತ GST ಪೋರ್ಟಲ್‌ನಲ್ಲಿ PAN ಮೂಲಕ GSTIN ನೋಡಿ:'
                        : 'Look up your GSTIN directly on the official GST portal:'}
                    </p>
                    <ol className="list-inside list-decimal space-y-1 text-slate-600 dark:text-slate-300">
                      <li>
                        {isKn
                          ? `ನಿಮ್ಮ PAN (${panResult.pan}) ಅನ್ನು ನಕಲಿಸಿ.`
                          : `Copy your PAN (${panResult.pan}).`}
                      </li>
                      <li>
                        {isKn
                          ? 'ಅಧಿಕೃತ GST "Search Taxpayer by PAN" ಪುಟವನ್ನು ತೆರೆಯಿರಿ ಮತ್ತು ನಿಮ್ಮ GSTIN ನಕಲಿಸಿ.'
                          : 'Open the official GST "Search Taxpayer by PAN" page and copy your 15-digit GSTIN.'}
                      </li>
                      <li>
                        {isKn
                          ? 'ಇಲ್ಲಿಗೆ ಹಿಂತಿರುಗಿ GSTIN ನಮೂದಿಸಿ.'
                          : 'Come right back to this tab and paste it — your progress stays saved.'}
                      </li>
                    </ol>
                    <a
                      href={panResult.officialPortalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 px-3 py-2 font-bold text-[#1E3A8A] dark:text-blue-300 ring-1 ring-slate-200 dark:ring-slate-700 hover:bg-blue-50 dark:hover:bg-blue-900/45"
                    >
                      {isKn ? 'ಅಧಿಕೃತ GST ಪೋರ್ಟಲ್ ತೆರೆಯಿರಿ' : 'Open GST Portal Search by PAN'}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div>
              <label htmlFor="assist-mobile-input" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isKn ? 'ನಿಮ್ಮ GST ನೋಂದಾಯಿತ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ' : 'Mobile Number Registered with GST'}
              </label>
              <div className="flex gap-2">
                <input
                  id="assist-mobile-input"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={mobileInput}
                  onChange={(e) => setMobileInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="9845012345"
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleMobileLookup()}
                  className="rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#14295F] disabled:opacity-50"
                >
                  {busy ? <HyloButtonLoader label={isKn ? 'ಪರಿಶೀಲಿಸುತ್ತಿದೆ' : 'Checking'} /> : isKn ? 'ಪರಿಶೀಲಿಸಿ' : 'Check'}
                </button>
              </div>
            </div>

            {mobileResult && (
              <div className="space-y-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-3.5 text-xs text-slate-700 dark:text-slate-300">
                {mobileResult.matchedSavedGstin ? (
                  <div className="flex items-center justify-between rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-white dark:bg-slate-900 p-3">
                    <div>
                      <p className="text-xs font-bold text-[#10B981]">
                        {isKn ? 'ನಿಮ್ಮ ಉಳಿಸಿದ ಖಾತೆಯಲ್ಲಿ ಕಂಡುಬಂದಿದೆ:' : 'Found in your saved seller profile:'}
                      </p>
                      <p className="font-mono text-sm font-extrabold text-slate-900 dark:text-slate-100">
                        {mobileResult.matchedSavedGstin}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectGstin(mobileResult.matchedSavedGstin!);
                        onClose();
                      }}
                      className="rounded-lg bg-[#10B981] px-3 py-1.5 font-bold text-white"
                    >
                      {isKn ? 'ಬಳಸಿ' : 'Use'}
                    </button>
                  </div>
                ) : (
                  <>
                    <p className="font-bold text-slate-900 dark:text-slate-100">
                      {isKn
                        ? 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯಿಂದ GSTIN ಹುಡುಕುವ ಸುರಕ್ಷಿತ ವಿಧಾನ:'
                        : 'How to find GSTIN using your registered mobile number:'}
                    </p>
                    <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                      {isKn
                        ? 'ತೆರಿಗೆ ಗೌಪ್ಯತೆಯ ಕಾರಣ ಕೇವಲ ಫೋನ್ ಸಂಖ್ಯೆಯಿಂದ ಸಾರ್ವಜನಿಕವಾಗಿ GSTIN ಸಿಗುವುದಿಲ್ಲ. ಆದರೆ ನೀವು:'
                        : 'For taxpayer privacy, public GST portals do not expose GSTIN from a phone number alone. You can quickly locate it by:'}
                    </p>
                    <ul className="list-inside list-disc space-y-1 text-slate-600 dark:text-slate-300">
                      <li>
                        {isKn
                          ? 'ನಿಮ್ಮ SMS ಅಥವಾ ಇಮೇಲ್‌ನಲ್ಲಿ "GSTIN" ಅಥವಾ "gst.gov.in" ಹುಡುಕಿ.'
                          : 'Searching your SMS / Email inbox for "GSTIN" or "gst.gov.in".'}
                      </li>
                      <li>
                        {isKn
                          ? 'ಯಾವುದೇ ಇನ್‌ವಾಯ್ಸ್ ಅಥವಾ GST ಪ್ರಮಾಣಪತ್ರದ ಮೇಲ್ಭಾಗವನ್ನು ನೋಡಿ.'
                          : 'Checking the top of any recent tax invoice or GST registration certificate.'}
                      </li>
                      <li>
                        {isKn
                          ? 'GST ಪೋರ್ಟಲ್‌ಗೆ ಲಾಗಿನ್ ಆಗಿ ಪ್ರೊಫೈಲ್‌ನಲ್ಲಿ ನೋಡಿ.'
                          : 'Signing in to the official GST portal with your GST credentials.'}
                      </li>
                    </ul>
                    <a
                      href={mobileResult.officialPortalLoginUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 px-3 py-2 font-bold text-[#1E3A8A] dark:text-blue-300 ring-1 ring-slate-200 dark:ring-slate-700 hover:bg-blue-50 dark:hover:bg-blue-900/45"
                    >
                      {isKn ? 'GST ಪೋರ್ಟಲ್ ಲಾಗಿನ್ ತೆರೆಯಿರಿ' : 'Open GST Portal Login'}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-4">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
            <span>
              {isKn ? 'GST ನೋಂದಣಿ ಇಲ್ಲವೇ?' : 'Not registered for GST?'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              onSwitchToNonGst(panCheck.valid ? panCheck.pan : undefined);
              onClose();
            }}
            className="text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:underline"
          >
            {isKn ? 'PAN ಮೂಲಕ ನೋಂದಣಿಗೆ ಬದಲಿಸಿ →' : 'Switch to PAN-based registration →'}
          </button>
        </div>
      </div>
    </div>
  );
}
