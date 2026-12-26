'use client';

import { Check, Palette, RotateCcw } from 'lucide-react';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import {
  CUSTOMER_BG_PRESETS,
  normalizeCustomerBgTheme,
  normalizeSellerBgTheme,
  SELLER_BG_PRESETS,
  type CanonicalCustomerBgTheme,
} from '@/lib/theme/smart-backgrounds';
import type { SellerBgTheme } from '@/types/platform';

interface SmartBackgroundSelectorProps {
  portal: 'customer' | 'seller';
  locale?: 'en' | 'kn';
}

/** Local-only (localStorage) smart background preset picker with Town/Platform Default fallback. */
export function SmartBackgroundSelector({
  portal,
  locale = 'en',
}: SmartBackgroundSelectorProps) {
  const isKn = locale === 'kn';
  const {
    config,
    customerBgOverride,
    sellerBgOverride,
    setCustomerBgOverride,
    setSellerBgOverride,
  } = usePublicConfig();

  const adminCustomerDefault = normalizeCustomerBgTheme(config.uiAppearance?.customerBgTheme);
  const adminSellerDefault = normalizeSellerBgTheme(config.uiAppearance?.sellerBgTheme);

  const activeId =
    portal === 'customer'
      ? customerBgOverride || adminCustomerDefault
      : sellerBgOverride || adminSellerDefault;

  const hasOverride = portal === 'customer' ? Boolean(customerBgOverride) : Boolean(sellerBgOverride);

  const presets = portal === 'customer' ? CUSTOMER_BG_PRESETS : SELLER_BG_PRESETS;

  return (
    <div className="hd-surface space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A]/10 dark:bg-blue-500/15 text-[#1E3A8A] dark:text-blue-300">
            <Palette className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-xs font-extrabold text-slate-950 dark:text-slate-50 sm:text-sm">
              {isKn ? 'ಸ್ಮಾರ್ಟ್ ಹಿನ್ನೆಲೆ ಶೈಲಿ' : 'Smart Background Theme'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {hasOverride
                ? isKn
                  ? 'ಈ ಸಾಧನದಲ್ಲಿ ನಿಮ್ಮ ವೈಯಕ್ತಿಕ ಆಯ್ಕೆ ಉಳಿಸಲಾಗಿದೆ'
                  : 'Saved on this device only (overrides town default)'
                : isKn
                  ? 'ಪ್ರಸ್ತುತ HyloDirect ಡೀಫಾಲ್ಟ್ ಬಳಸಲಾಗುತ್ತಿದೆ'
                  : 'Using HyloDirect town default'}
            </p>
          </div>
        </div>

        {hasOverride && (
          <button
            type="button"
            onClick={() =>
              portal === 'customer' ? setCustomerBgOverride(null) : setSellerBgOverride(null)
            }
            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{isKn ? 'ಡೀಫಾಲ್ಟ್ ಮರುಹೊಂದಿಸಿ' : 'Use Default'}</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {presets.map((preset) => {
          const isSelected = activeId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                if (portal === 'customer') {
                  setCustomerBgOverride(preset.id as CanonicalCustomerBgTheme);
                } else {
                  setSellerBgOverride(preset.id as SellerBgTheme);
                }
              }}
              aria-pressed={isSelected}
              className={`group flex min-h-[54px] items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                isSelected
                  ? 'border-[#1E3A8A] dark:border-blue-400 bg-blue-50/60 dark:bg-blue-950/40 ring-2 ring-[#1E3A8A]/20'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <span
                aria-hidden="true"
                style={{ background: preset.swatchGradient }}
                className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200/90 dark:border-slate-800 shadow-2xs"
              >
                {isSelected && (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#1E3A8A] text-white">
                    <Check className="h-2.5 w-2.5" />
                  </span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-extrabold text-slate-900 dark:text-slate-100">
                  {isKn ? preset.labelKn : preset.label}
                </span>
                <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                  {preset.id === (portal === 'customer' ? adminCustomerDefault : adminSellerDefault)
                    ? isKn
                      ? 'ಡೀಫಾಲ್ಟ್'
                      : 'Default'
                    : isKn
                      ? 'ಥೀಮ್'
                      : 'Preset'}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
