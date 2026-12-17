'use client';

import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  Save,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { listAdminData } from '@/lib/api/admin-client';
import { DEFAULT_MERCHANDISING_CONFIG } from '@/lib/merchandising/defaults';
import type { CategoryConfig } from '@/types/admin';
import type { StorefrontMerchandisingConfig } from '@/types/merchandising';

export function StorefrontMerchandisingManager({
  onDataChanged,
}: {
  onDataChanged?: () => void;
}) {
  const [config, setConfig] = useState<StorefrontMerchandisingConfig>(DEFAULT_MERCHANDISING_CONFIG);
  const [categories, setCategories] = useState<CategoryConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch('/api/v1/admin/merchandising').then((r) => r.json()),
      listAdminData<CategoryConfig>('categories'),
    ])
      .then(([merchRes, catList]) => {
        if (!active) return;
        if (merchRes?.config) setConfig(merchRes.config);
        setCategories(catList.filter((c) => c.isActive));
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load merchandising rules.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const moveSection = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= config.sections.length) return;
    const next = [...config.sections];
    const [removed] = next.splice(index, 1);
    next.splice(target, 0, removed);
    setConfig({ ...config, sections: next });
  };

  const toggleSection = (index: number) => {
    const next = [...config.sections];
    next[index] = { ...next[index], enabled: !next[index].enabled };
    setConfig({ ...config, sections: next });
  };

  const updateSectionField = (
    index: number,
    field: 'titleEn' | 'titleKn' | 'maxItems',
    value: string | number
  ) => {
    const next = [...config.sections];
    next[index] = { ...next[index], [field]: value };
    setConfig({ ...config, sections: next });
  };

  const toggleFeaturedCategory = (catId: string) => {
    const current = new Set(config.featuredCategoryIds);
    if (current.has(catId)) current.delete(catId);
    else current.add(catId);
    setConfig({ ...config, featuredCategoryIds: [...current] });
  };

  const handleSave = async () => {
    setSaving(true);
    setToast(null);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/merchandising', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      const data = (await res.json()) as { config?: StorefrontMerchandisingConfig; error?: string };
      if (!res.ok || !data.config) {
        throw new Error(data.error || 'Could not save merchandising rules.');
      }
      setConfig(data.config);
      setToast('Storefront layout & merchandising rules saved and live cache refreshed!');
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        Loading storefront merchandising configuration...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700">
          {error}
        </p>
      )}
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
            <Sparkles className="h-4 w-4 text-[#F59E0B]" />
            Homepage Section Order & Merchandising Rules
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Reorder, show/hide, and customize bilingual titles without deploying code.
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-extrabold text-[#F59E0B] shadow-xs hover:bg-[#14295F] disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? 'Saving...' : 'Save & Publish'}
        </button>
      </div>

      {/* Best Value Discount Threshold & Featured Categories */}
      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700">
            Minimum Discount % for Best Value Picks
          </label>
          <input
            type="number"
            min={0}
            max={80}
            value={config.minDiscountForBestValue}
            onChange={(e) =>
              setConfig({
                ...config,
                minDiscountForBestValue: Math.max(0, Number(e.target.value) || 0),
              })
            }
            className="w-36 rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold text-slate-700">
            Prioritize Featured Categories First
          </label>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => {
              const selected = config.featuredCategoryIds.includes(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => toggleFeaturedCategory(cat.id)}
                  className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                    selected
                      ? 'bg-[#1E3A8A] text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {cat.name?.en}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Ordered Sections */}
      <div className="space-y-2.5">
        {config.sections.map((section, idx) => (
          <div
            key={section.id}
            className={`rounded-2xl border bg-white p-3.5 shadow-2xs transition ${
              section.enabled ? 'border-slate-200' : 'border-slate-200/70 opacity-65'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-100 text-xs font-extrabold text-[#1E3A8A] tabular-nums">
                  {idx + 1}
                </span>
                <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-bold text-[#1E3A8A]">
                  {section.id}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveSection(idx, -1)}
                  aria-label="Move up"
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === config.sections.length - 1}
                  onClick={() => moveSection(idx, 1)}
                  aria-label="Move down"
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => toggleSection(idx)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                    section.enabled
                      ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {section.enabled ? (
                    <>
                      <Eye className="h-3.5 w-3.5" /> Visible
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3.5 w-3.5" /> Hidden
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="mt-2.5 grid gap-2 sm:grid-cols-5">
              <input
                value={section.titleEn}
                onChange={(e) => updateSectionField(idx, 'titleEn', e.target.value)}
                placeholder="English title"
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold sm:col-span-2"
              />
              <input
                value={section.titleKn}
                onChange={(e) => updateSectionField(idx, 'titleKn', e.target.value)}
                placeholder="Kannada title"
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold sm:col-span-2"
              />
              <input
                type="number"
                min={2}
                max={30}
                value={section.maxItems}
                onChange={(e) =>
                  updateSectionField(idx, 'maxItems', Math.max(2, Math.min(30, Number(e.target.value) || 8)))
                }
                aria-label="Max items"
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold tabular-nums"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
