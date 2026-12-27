'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
} from 'lucide-react';
import { HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { ProductImageUploader } from '@/components/common/ProductImageUploader';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { apiFetch } from '@/lib/api/client';
import {
  DEFAULT_STORE_THEME,
  getContrastRatio,
  getReadableForegroundHex,
  getStoreFontClass,
  normalizeStoreThemeConfig,
  resolveCanonicalThemePreset,
  STORE_HIGHLIGHT_BADGE_SUGGESTIONS,
  THEME_PRESETS,
} from '@/lib/store/theme-guardrails';
import {
  DISPLAY_TEMPLATES_META,
  normalizeDisplayTemplate,
  normalizeTemplateAccent,
  type StorefrontDisplayTemplate,
  type TemplateAccentToken,
} from '@/lib/store/display-templates';
import { getVerticalMeta, type StoreVerticalId } from '@/lib/store/verticals';
import type { StoreFontPreset, StoreLayoutTemplate, StoreThemeConfig } from '@/types/phase4';

interface Props {
  storeId: string;
  storeNameEn: string;
  initialTheme?: StoreThemeConfig | null;
  onThemeUpdated?: () => void;
}

export function StoreThemeEditor({ storeId, storeNameEn, initialTheme, onThemeUpdated }: Props) {
  const [theme, setTheme] = useState<StoreThemeConfig>(() => normalizeStoreThemeConfig(initialTheme));
  const [displayTemplate, setDisplayTemplate] = useState<StorefrontDisplayTemplate>('bazaar_grid');
  const [templateAccent, setTemplateAccent] = useState<TemplateAccentToken>('navy');
  const [recommendedTemplate, setRecommendedTemplate] = useState<StorefrontDisplayTemplate>('bazaar_grid');
  const [adminOverrideTemplate, setAdminOverrideTemplate] = useState<StorefrontDisplayTemplate | null>(null);
  const [verticalId, setVerticalId] = useState<StoreVerticalId>('kirana_groceries');
  const [storeNameKn, setStoreNameKn] = useState<string>('');
  const [requireApproval, setRequireApproval] = useState(false);
  const [loading, setLoading] = useState(!initialTheme);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [previewViewport, setPreviewViewport] = useState<'mobile' | 'desktop'>('mobile');
  const [previewMode, setPreviewMode] = useState<'light' | 'dark'>('light');
  const [previewLocale, setPreviewLocale] = useState<'en' | 'kn'>('en');

  const loadTheme = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/v1/vendor/theme');
      if (!res.ok) throw new Error('Could not load theme settings.');
      const data = (await res.json()) as {
        theme?: StoreThemeConfig;
        requireThemeApproval?: boolean;
        displayTemplate?: StorefrontDisplayTemplate;
        adminTemplateOverride?: StorefrontDisplayTemplate;
        templateAccent?: TemplateAccentToken;
        recommendedTemplate?: StorefrontDisplayTemplate;
        verticalId?: StoreVerticalId;
        name?: { en?: string; kn?: string };
      };
      if (data.theme) setTheme(normalizeStoreThemeConfig(data.theme));
      const safeRecommended = normalizeDisplayTemplate(data.recommendedTemplate, 'bazaar_grid');
      setRecommendedTemplate(safeRecommended);
      if (data.verticalId) setVerticalId(data.verticalId);
      if (data.name?.kn) setStoreNameKn(data.name.kn);
      setDisplayTemplate(normalizeDisplayTemplate(data.displayTemplate, safeRecommended));
      setAdminOverrideTemplate(
        data.adminTemplateOverride
          ? normalizeDisplayTemplate(data.adminTemplateOverride, safeRecommended)
          : null
      );
      if (data.templateAccent) setTemplateAccent(normalizeTemplateAccent(data.templateAccent, 'navy'));
      setRequireApproval(Boolean(data.requireThemeApproval));
    } catch {
      // keep fallback theme cleanly
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadTheme();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadTheme, storeId]);

  const contrastRatio = getContrastRatio(theme.accentHex, theme.accentForegroundHex);
  const contrastPass = contrastRatio >= 4.5;

  const selectPreset = (presetId: string) => {
    const preset = resolveCanonicalThemePreset(presetId);
    if (!preset) return;
    setTemplateAccent(preset.templateAccentToken);
    setTheme((prev) => ({
      ...prev,
      presetId: preset.id,
      accentHex: preset.accentHex,
      accentForegroundHex: preset.accentForegroundHex,
      softSurfaceHex: preset.softSurfaceHex,
    }));
  };

  const updateCustomHex = (hex: string) => {
    const normalized = hex.startsWith('#') ? hex : `#${hex}`;
    const fg = /^#[0-9A-Fa-f]{6}$/.test(normalized)
      ? getReadableForegroundHex(normalized)
      : theme.accentForegroundHex;
    setTheme((prev) => ({
      ...prev,
      presetId: 'custom',
      accentHex: normalized,
      accentForegroundHex: fg,
    }));
  };

  const badges = Array.isArray(theme.highlightBadges) ? theme.highlightBadges : [];

  const toggleBadge = (badge: string) => {
    setTheme((prev) => {
      const currentBadges = Array.isArray(prev.highlightBadges) ? prev.highlightBadges : [];
      const exists = currentBadges.includes(badge);
      if (exists) {
        return { ...prev, highlightBadges: currentBadges.filter((b) => b !== badge) };
      }
      if (currentBadges.length >= 3) return prev;
      return { ...prev, highlightBadges: [...currentBadges, badge] };
    });
  };

  const handleSave = async (intent: 'draft' | 'publish') => {
    setFeedback(null);
    if (!/^#[0-9A-Fa-f]{6}$/.test(theme.accentHex)) {
      setFeedback({ kind: 'err', text: 'Enter a valid 6-digit hex color (e.g., #1E3A8A).' });
      return;
    }
    if (!contrastPass) {
      setFeedback({
        kind: 'err',
        text: `Accent contrast ratio (${contrastRatio}:1) must be at least 4.5:1 for WCAG AA readability.`,
      });
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch('/api/v1/vendor/theme', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...theme,
          displayTemplate,
          templateAccent,
          intent,
        }),
      });
      const data = (await res.json()) as {
        theme?: StoreThemeConfig;
        displayTemplate?: StorefrontDisplayTemplate;
        templateAccent?: TemplateAccentToken;
        message?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Could not save theme.');
      if (data.theme) setTheme(normalizeStoreThemeConfig(data.theme));
      if (data.displayTemplate) setDisplayTemplate(normalizeDisplayTemplate(data.displayTemplate, 'bazaar_grid'));
      if (data.templateAccent) setTemplateAccent(normalizeTemplateAccent(data.templateAccent, 'navy'));
      setFeedback({ kind: 'ok', text: data.message || 'Store design saved!' });
      onThemeUpdated?.();
    } catch (e) {
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'Save failed.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="h-44 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />;
  }

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">Storefront Brand & Theme</h3>
            <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-extrabold text-slate-700 dark:text-slate-300">
              {theme.status}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            Applies only inside your store page & header. Platform checkout stays uniform for trust.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setTheme(DEFAULT_STORE_THEME)}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset Hylo Default
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {theme.moderationNote && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
          Admin Review Note: {theme.moderationNote}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Controls Column */}
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <ProductImageUploader
              images={theme.logoUrl ? [theme.logoUrl] : []}
              onChange={(urls) => setTheme((p) => ({ ...p, logoUrl: urls[0] || '' }))}
              maxImages={1}
              compactSingle
              label="Store Logo"
              helperText="Square logo (WebP)"
            />
            <ProductImageUploader
              images={theme.coverBannerUrl ? [theme.coverBannerUrl] : []}
              onChange={(urls) => setTheme((p) => ({ ...p, coverBannerUrl: urls[0] || '' }))}
              maxImages={1}
              compactSingle
              uploadPreset="banner"
              aspectClassName="aspect-[5/2]"
              label="Store Cover Banner"
              helperText="Wide 5:2 shop cover"
            />
          </div>

          {/* Curated Brand Presets */}
          <div>
            <p className="mb-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">Curated WCAG AA Color Presets</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {THEME_PRESETS.map((preset) => {
                const active =
                  theme.presetId === preset.id ||
                  (theme.presetId !== 'custom' &&
                    theme.accentHex.toUpperCase() === preset.accentHex.toUpperCase());
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => selectPreset(preset.id)}
                    className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-bold transition ${
                      active
                        ? 'border-[#1E3A8A] dark:border-blue-400 bg-blue-50/70 dark:bg-blue-950/40 ring-1 ring-[#1E3A8A]'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300'
                    }`}
                  >
                    <span
                      className="h-5 w-5 shrink-0 rounded-full border border-black/10"
                      style={{ backgroundColor: preset.accentHex }}
                    />
                    <span className="truncate text-xs text-slate-800 dark:text-slate-200">{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Accent Hex + Live Contrast Check */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 py-2.5">
            <div className="flex items-center gap-2.5">
              <input
                type="color"
                aria-label="Pick store accent color"
                value={/^#[0-9A-Fa-f]{6}$/.test(theme.accentHex) ? theme.accentHex : '#1E3A8A'}
                onChange={(e) => updateCustomHex(e.target.value)}
                className="h-8 w-10 cursor-pointer rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
              />
              <div>
                <label className="block text-xs font-bold text-slate-500 dark:text-slate-400">Accent Hex</label>
                <input
                  value={theme.accentHex}
                  onChange={(e) => updateCustomHex(e.target.value)}
                  maxLength={7}
                  className="w-24 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-1 font-mono text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <div
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold ${
                contrastPass ? 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-800 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-900/45 text-rose-800 dark:text-rose-300'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              WCAG AA {contrastRatio}:1 {contrastPass ? 'PASS' : 'LOW'}
            </div>
          </div>

          {/* Store-Level Presentation Template & Accent Picker (Compact Dropdown + Swatches) */}
          <div className="space-y-3 rounded-2xl border border-[#1E3A8A]/20 dark:border-blue-700/50 bg-blue-50/40 dark:bg-blue-950/40 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                  Storefront Layout Template
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Recommended for {getVerticalMeta(verticalId).labelEn}:{' '}
                  <strong>
                    {DISPLAY_TEMPLATES_META.find((t) => t.id === recommendedTemplate)?.labelEn ||
                      recommendedTemplate}
                  </strong>
                </p>
              </div>
              {adminOverrideTemplate && (
                <span className="rounded-full bg-amber-100 dark:bg-amber-900/45 px-2.5 py-0.5 text-xs font-extrabold text-amber-900 dark:text-amber-200">
                  Admin Override Active: {adminOverrideTemplate}
                </span>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                Display Template Variety
              </label>
              <BrandedSelectField
                value={displayTemplate}
                aria-label="Storefront display template"
                onChange={(template) => {
                  const nextTpl = template as StorefrontDisplayTemplate;
                  setDisplayTemplate(nextTpl);
                  setTheme((p) => ({
                    ...p,
                    layoutTemplate:
                      nextTpl === 'editorial_hero'
                        ? 'featured_hero'
                        : nextTpl === 'ledger_list'
                          ? 'compact_list'
                          : 'classic_grid',
                  }));
                }}
                title="Storefront display template"
                options={DISPLAY_TEMPLATES_META.map((template) => ({
                  value: template.id,
                  label: `${template.labelEn}${template.id === recommendedTemplate ? ' (Recommended)' : ''}`,
                }))}
                searchable
                className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {DISPLAY_TEMPLATES_META.find((t) => t.id === displayTemplate)?.descriptionEn}
              </p>
            </div>
          </div>

          {/* Typography Preset */}
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Typography Preset</label>
            <BrandedSelectField
              value={theme.fontPreset}
              onChange={(preset) =>
                setTheme((p) => ({ ...p, fontPreset: preset as StoreFontPreset }))
              }
              title="Typography preset"
              options={[
                { value: 'hylo_sans', label: 'Hylo Clean Sans' },
                { value: 'editorial_serif', label: 'Editorial Serif' },
                { value: 'rounded_friendly', label: 'Warm Rounded' },
              ]}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold text-slate-800 dark:text-slate-200"
            />
          </div>

          {/* Tagline, Story & Highlight Badges */}
          <div className="space-y-2.5">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Store Tagline</label>
              <input
                value={theme.tagline}
                onChange={(e) => setTheme((p) => ({ ...p, tagline: e.target.value }))}
                maxLength={80}
                placeholder="e.g., Fresh daily staples delivered in 25 mins"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Store Story / Intro</label>
              <textarea
                rows={2}
                value={theme.story}
                onChange={(e) => setTheme((p) => ({ ...p, story: e.target.value }))}
                maxLength={240}
                placeholder="Tell neighbourhood shoppers what makes your store special..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <p className="mb-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                Highlight Badges ({badges.length}/3)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {STORE_HIGHLIGHT_BADGE_SUGGESTIONS.map((badge) => {
                  const picked = badges.includes(badge);
                  return (
                    <button
                      key={badge}
                      type="button"
                      onClick={() => toggleBadge(badge)}
                      className={`rounded-full border px-2.5 py-1 text-xs font-bold transition ${
                        picked
                          ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-white'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {badge}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('draft')}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-300"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={saving || !contrastPass}
              onClick={() => void handleSave('publish')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
              {saving ? 'Saving...' : requireApproval ? 'Submit for Review' : 'Publish Theme Live'}
            </button>
          </div>
        </div>

        {/* Live Responsive Preview Column */}
        <div className="space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-800/80 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-slate-200">
              <Eye className="h-3.5 w-3.5 text-[#1E3A8A] dark:text-blue-300" /> Live Storefront Preview
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPreviewViewport('mobile')}
                className={`rounded-lg px-2 py-1 text-xs font-bold ${
                  previewViewport === 'mobile' ? 'bg-white dark:bg-slate-900 text-[#1E3A8A] dark:text-blue-300 shadow-2xs' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Smartphone className="inline h-3.5 w-3.5" /> Mobile
              </button>
              <button
                type="button"
                onClick={() => setPreviewViewport('desktop')}
                className={`rounded-lg px-2 py-1 text-xs font-bold ${
                  previewViewport === 'desktop' ? 'bg-white dark:bg-slate-900 text-[#1E3A8A] dark:text-blue-300 shadow-2xs' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Monitor className="inline h-3.5 w-3.5" /> Desktop
              </button>
              <button
                type="button"
                onClick={() => setPreviewLocale((l) => (l === 'en' ? 'kn' : 'en'))}
                className="rounded-lg bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 shadow-2xs"
                aria-label="Toggle preview language EN or Kannada"
              >
                {previewLocale === 'en' ? 'EN | ಕನ್ನಡ' : 'ಕನ್ನಡ | EN'}
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode((m) => (m === 'light' ? 'dark' : 'light'))}
                className="rounded-lg bg-white dark:bg-slate-900 px-2 py-1 text-xs font-bold text-slate-700 dark:text-slate-300 shadow-2xs"
                aria-label="Toggle preview light/dark mode"
              >
                {previewMode === 'light' ? (
                  <Moon className="inline h-3.5 w-3.5" />
                ) : (
                  <Sun className="inline h-3.5 w-3.5 text-amber-500" />
                )}
              </button>
            </div>
          </div>

          <div
            className={`mx-auto overflow-hidden rounded-2xl border shadow-sm transition-transform ${
              previewViewport === 'mobile' ? 'max-w-[330px]' : 'w-full'
            } ${previewMode === 'dark' ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'} ${getStoreFontClass(
              theme.fontPreset
            )}`}
          >
            {(() => {
              const previewAccent = {
                hex: theme.accentHex,
                fgHex: theme.accentForegroundHex,
                softHex: theme.softSurfaceHex,
              };
              const isKnPrev = previewLocale === 'kn';
              const shownStoreName = isKnPrev ? storeNameKn || storeNameEn : storeNameEn;
              const tplMeta = DISPLAY_TEMPLATES_META.find((t) => t.id === displayTemplate);
              const sampleItems = [
                { en: 'Sona Masoori Rice', kn: 'ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ', unit: '5 kg', price: 325, mrp: 360 },
                { en: 'Sunflower Oil', kn: 'ಸನ್‌ಫ್ಲವರ್ ಎಣ್ಣೆ', unit: '1 L', price: 145, mrp: 170 },
              ];
              return (
                <div
                  className="p-3.5"
                  style={{
                    borderTop: `3px solid ${previewAccent.hex}`,
                    backgroundColor:
                      (displayTemplate === 'editorial_hero' || theme.layoutTemplate === 'featured_hero') &&
                      previewMode === 'light'
                        ? previewAccent.softHex
                        : undefined,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {theme.logoUrl && (
                        <img
                          src={theme.logoUrl}
                          alt="Logo"
                          className="h-10 w-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 object-cover"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold">{shownStoreName}</p>
                        <p
                          className={`truncate text-xs ${
                            previewMode === 'dark' ? 'text-slate-300' : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {theme.tagline ||
                            (isKnPrev
                              ? 'ತಾಜಾ ದಿನಸಿ ಮತ್ತು ಮನೆಯ ಅಗತ್ಯ ವಸ್ತುಗಳು'
                              : 'Fresh everyday staples & essentials')}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-emerald-100 dark:bg-emerald-900/45 px-2 py-0.5 text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                      {isKnPrev ? 'ತೆರೆದಿದೆ' : 'Open'}
                    </span>
                  </div>

                  <p className="mt-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">
                    {isKnPrev ? tplMeta?.labelKn : tplMeta?.labelEn}
                  </p>

                  {displayTemplate === 'rack_spotlight' ? (
                    <div className="mt-2.5 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                        <span>01 / 02</span>
                        <span>{isKnPrev ? 'ರ್ಯಾಕ್ ಸ್ಪಾಟ್‌ಲೈಟ್' : 'Swipe Rack'}</span>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 text-slate-900 dark:text-slate-100">
                        <p className="truncate text-xs font-extrabold">
                          {isKnPrev ? sampleItems[0].kn : sampleItems[0].en} · {sampleItems[0].unit}
                        </p>
                        <div className="mt-1.5 flex items-center justify-between">
                          <span className="text-xs font-extrabold" style={{ color: previewAccent.hex }}>
                            ₹{sampleItems[0].price}
                          </span>
                          <span
                            className="rounded-lg px-2.5 py-1 text-xs font-extrabold"
                            style={{ backgroundColor: previewAccent.hex, color: previewAccent.fgHex }}
                          >
                            {isKnPrev ? 'ಬ್ಯಾಗ್‌ಗೆ ಸೇರಿಸಿ' : 'Add to Bag'}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`mt-2.5 grid gap-2 ${
                        displayTemplate === 'ledger_list' || displayTemplate === 'editorial_hero'
                          ? 'grid-cols-1'
                          : 'grid-cols-2'
                      }`}
                    >
                      {sampleItems.map((sample) => (
                        <div
                          key={sample.en}
                          className={`flex items-center justify-between gap-2 rounded-xl border p-2 ${
                            previewMode === 'dark'
                              ? 'border-slate-700 bg-slate-800'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold">
                              {isKnPrev ? sample.kn : sample.en}
                            </p>
                            <p className="text-xs text-slate-400">{sample.unit}</p>
                            <p
                              className="text-xs font-extrabold"
                              style={{ color: previewMode === 'dark' ? '#FBBF24' : previewAccent.hex }}
                            >
                              ₹{sample.price}{' '}
                              <span className="text-xs font-normal text-slate-400 line-through">
                                ₹{sample.mrp}
                              </span>
                            </p>
                          </div>
                          <span
                            className="inline-flex shrink-0 items-center gap-0.5 rounded-lg px-2 py-1 text-xs font-extrabold"
                            style={{
                              backgroundColor: previewAccent.hex,
                              color: previewAccent.fgHex,
                            }}
                          >
                            <CheckCircle2 className="h-3 w-3" /> {isKnPrev ? 'ಸೇರಿಸಿ' : 'Add'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </div>
  );
}
