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
import { apiFetch } from '@/lib/api/client';
import {
  DEFAULT_STORE_THEME,
  getContrastRatio,
  getReadableForegroundHex,
  getStoreFontClass,
  STORE_HIGHLIGHT_BADGE_SUGGESTIONS,
  STORE_THEME_PRESETS,
} from '@/lib/store/theme-guardrails';
import type { StoreFontPreset, StoreLayoutTemplate, StoreThemeConfig } from '@/types/phase4';

interface Props {
  storeId: string;
  storeNameEn: string;
  initialTheme?: StoreThemeConfig | null;
  onThemeUpdated?: () => void;
}

export function StoreThemeEditor({ storeId, storeNameEn, initialTheme, onThemeUpdated }: Props) {
  const [theme, setTheme] = useState<StoreThemeConfig>(initialTheme || DEFAULT_STORE_THEME);
  const [requireApproval, setRequireApproval] = useState(false);
  const [loading, setLoading] = useState(!initialTheme);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [previewViewport, setPreviewViewport] = useState<'mobile' | 'desktop'>('mobile');
  const [previewMode, setPreviewMode] = useState<'light' | 'dark'>('light');

  const loadTheme = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/v1/vendor/theme');
      if (!res.ok) throw new Error('Could not load theme settings.');
      const data = (await res.json()) as {
        theme?: StoreThemeConfig;
        requireThemeApproval?: boolean;
      };
      if (data.theme) setTheme(data.theme);
      setRequireApproval(Boolean(data.requireThemeApproval));
    } catch {
      // keep fallback theme cleanly
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTheme();
  }, [loadTheme, storeId]);

  const contrastRatio = getContrastRatio(theme.accentHex, theme.accentForegroundHex);
  const contrastPass = contrastRatio >= 4.5;

  const selectPreset = (presetId: string) => {
    const preset = STORE_THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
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

  const toggleBadge = (badge: string) => {
    setTheme((prev) => {
      const exists = prev.highlightBadges.includes(badge);
      if (exists) {
        return { ...prev, highlightBadges: prev.highlightBadges.filter((b) => b !== badge) };
      }
      if (prev.highlightBadges.length >= 3) return prev;
      return { ...prev, highlightBadges: [...prev.highlightBadges, badge] };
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
        body: JSON.stringify({ ...theme, intent }),
      });
      const data = (await res.json()) as {
        theme?: StoreThemeConfig;
        message?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Could not save theme.');
      if (data.theme) setTheme(data.theme);
      setFeedback({ kind: 'ok', text: data.message || 'Store theme saved!' });
      onThemeUpdated?.();
    } catch (e) {
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'Save failed.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="h-44 animate-pulse rounded-2xl bg-slate-100" />;
  }

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-[#1E3A8A]" />
            <h3 className="text-base font-extrabold text-slate-900">Storefront Brand & Theme</h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-700">
              {theme.status}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Applies only inside your store page & header. Platform checkout stays uniform for trust.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setTheme(DEFAULT_STORE_THEME)}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset Hylo Default
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {theme.moderationNote && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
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
            <p className="mb-1.5 text-xs font-bold text-slate-700">Curated WCAG AA Color Presets</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {STORE_THEME_PRESETS.map((preset) => {
                const active = theme.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => selectPreset(preset.id)}
                    className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-bold transition ${
                      active
                        ? 'border-[#1E3A8A] bg-blue-50/70 ring-1 ring-[#1E3A8A]'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <span
                      className="h-5 w-5 shrink-0 rounded-full border border-black/10"
                      style={{ backgroundColor: preset.accentHex }}
                    />
                    <span className="truncate text-[11px] text-slate-800">{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Accent Hex + Live Contrast Check */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="flex items-center gap-2.5">
              <input
                type="color"
                aria-label="Pick store accent color"
                value={/^#[0-9A-Fa-f]{6}$/.test(theme.accentHex) ? theme.accentHex : '#1E3A8A'}
                onChange={(e) => updateCustomHex(e.target.value)}
                className="h-8 w-10 cursor-pointer rounded-lg border border-slate-200 bg-white"
              />
              <div>
                <label className="block text-[10px] font-bold text-slate-500">Accent Hex</label>
                <input
                  value={theme.accentHex}
                  onChange={(e) => updateCustomHex(e.target.value)}
                  maxLength={7}
                  className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs font-bold text-slate-900"
                />
              </div>
            </div>
            <div
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                contrastPass ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              WCAG AA {contrastRatio}:1 {contrastPass ? 'PASS' : 'LOW'}
            </div>
          </div>

          {/* Layout Template & Font Preset */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Layout Template</label>
              <select
                value={theme.layoutTemplate}
                onChange={(e) =>
                  setTheme((p) => ({ ...p, layoutTemplate: e.target.value as StoreLayoutTemplate }))
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800"
              >
                <option value="classic_grid">Classic Store Grid</option>
                <option value="featured_hero">Featured Hero Cover</option>
                <option value="compact_list">Compact Quick-List</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Typography Preset</label>
              <select
                value={theme.fontPreset}
                onChange={(e) =>
                  setTheme((p) => ({ ...p, fontPreset: e.target.value as StoreFontPreset }))
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800"
              >
                <option value="hylo_sans">Hylo Clean Sans</option>
                <option value="editorial_serif">Editorial Serif</option>
                <option value="rounded_friendly">Warm Rounded</option>
              </select>
            </div>
          </div>

          {/* Tagline, Story & Highlight Badges */}
          <div className="space-y-2.5">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Store Tagline</label>
              <input
                value={theme.tagline}
                onChange={(e) => setTheme((p) => ({ ...p, tagline: e.target.value }))}
                maxLength={80}
                placeholder="e.g., Fresh daily staples delivered in 25 mins"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Store Story / Intro</label>
              <textarea
                rows={2}
                value={theme.story}
                onChange={(e) => setTheme((p) => ({ ...p, story: e.target.value }))}
                maxLength={240}
                placeholder="Tell neighbourhood shoppers what makes your store special..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
              />
            </div>
            <div>
              <p className="mb-1 text-xs font-bold text-slate-700">
                Highlight Badges ({theme.highlightBadges.length}/3)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {STORE_HIGHLIGHT_BADGE_SUGGESTIONS.map((badge) => {
                  const picked = theme.highlightBadges.includes(badge);
                  return (
                    <button
                      key={badge}
                      type="button"
                      onClick={() => toggleBadge(badge)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                        picked
                          ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700'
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
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700"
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
        <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-100/80 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
              <Eye className="h-3.5 w-3.5 text-[#1E3A8A]" /> Live Storefront Preview
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPreviewViewport('mobile')}
                className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                  previewViewport === 'mobile' ? 'bg-white text-[#1E3A8A] shadow-2xs' : 'text-slate-600'
                }`}
              >
                <Smartphone className="inline h-3.5 w-3.5" /> Mobile
              </button>
              <button
                type="button"
                onClick={() => setPreviewViewport('desktop')}
                className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                  previewViewport === 'desktop' ? 'bg-white text-[#1E3A8A] shadow-2xs' : 'text-slate-600'
                }`}
              >
                <Monitor className="inline h-3.5 w-3.5" /> Desktop
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode((m) => (m === 'light' ? 'dark' : 'light'))}
                className="rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-slate-700 shadow-2xs"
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
            className={`mx-auto overflow-hidden rounded-2xl border shadow-sm transition-all ${
              previewViewport === 'mobile' ? 'max-w-[330px]' : 'w-full'
            } ${previewMode === 'dark' ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-200 bg-white text-slate-900'} ${getStoreFontClass(
              theme.fontPreset
            )}`}
          >
            {theme.coverBannerUrl && (
              <HyloShimmerImage
                src={theme.coverBannerUrl}
                alt="Store cover preview"
                className="aspect-[5/2] w-full"
                imgClassName="object-cover"
              />
            )}
            <div
              className="p-3.5"
              style={{
                borderTop: `3px solid ${theme.accentHex}`,
                backgroundColor:
                  theme.layoutTemplate === 'featured_hero' && previewMode === 'light'
                    ? theme.softSurfaceHex
                    : undefined,
              }}
            >
              <div className="flex items-center gap-2.5">
                {theme.logoUrl && (
                  <img
                    src={theme.logoUrl}
                    alt="Logo"
                    className="h-10 w-10 rounded-xl border border-slate-200 bg-white object-cover"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-extrabold">{storeNameEn}</p>
                  <p
                    className={`truncate text-[11px] ${
                      previewMode === 'dark' ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    {theme.tagline || 'Fresh everyday groceries & household essentials'}
                  </p>
                </div>
              </div>
              {theme.highlightBadges.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {theme.highlightBadges.map((b) => (
                    <span
                      key={b}
                      className="rounded-full px-2 py-0.5 text-[10px] font-extrabold"
                      style={{
                        backgroundColor: theme.accentHex,
                        color: theme.accentForegroundHex,
                      }}
                    >
                      {b}
                    </span>
                  ))}
                </div>
              )}
              {theme.story && (
                <p
                  className={`mt-2 line-clamp-2 text-[11px] ${
                    previewMode === 'dark' ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  {theme.story}
                </p>
              )}
              <div
                className={`mt-3 grid gap-2 ${
                  theme.layoutTemplate === 'compact_list' ? 'grid-cols-1' : 'grid-cols-2'
                }`}
              >
                {['Sona Masoori Rice 5kg', 'Refined Sunflower Oil 1L'].map((sample) => (
                  <div
                    key={sample}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-2 ${
                      previewMode === 'dark'
                        ? 'border-slate-700 bg-slate-800'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-bold">{sample}</p>
                      <p className="text-[11px] font-extrabold" style={{ color: previewMode === 'dark' ? '#FBBF24' : theme.accentHex }}>
                        ₹145
                      </p>
                    </div>
                    <span
                      className="inline-flex items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-extrabold"
                      style={{
                        backgroundColor: theme.accentHex,
                        color: theme.accentForegroundHex,
                      }}
                    >
                      <CheckCircle2 className="h-3 w-3" /> Add
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
