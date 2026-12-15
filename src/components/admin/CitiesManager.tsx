'use client';

import { useEffect, useState } from 'react';
import { collection, doc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { MapPin, CheckCircle2, Sparkles, Plus, Power } from 'lucide-react';
import { clientDb } from '@/lib/firebase/client';
import { CityConfig } from '@/types/admin';

interface ExtendedCity extends CityConfig {
  isSeeded?: boolean;
  seededAt?: string;
}

interface Props {
  onDataChanged?: () => void;
}

export function CitiesManager({ onDataChanged }: Props) {
  const [cities, setCities] = useState<ExtendedCity[]>([]);
  const [loading, setLoading] = useState(true);
  const [seedingCityId, setSeedingCityId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [cityId, setCityId] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameKn, setNameKn] = useState('');
  const [pincodesRaw, setPincodesRaw] = useState('');
  const [systemDeliveryFee, setSystemDeliveryFee] = useState('25');
  const [autoCancelMinutes, setAutoCancelMinutes] = useState('25');

  const loadCities = async () => {
    setLoading(true);
    try {
      const [citiesSnap, masterSnap] = await Promise.all([
        getDocs(collection(clientDb, 'cities')),
        getDocs(collection(clientDb, 'master_items')),
      ]);
      const hasMasterCatalog = !masterSnap.empty;

      const list = citiesSnap.docs.map((d) => {
        const raw = d.data() as ExtendedCity;
        // Consider city seeded if explicitly flagged OR if default pilot city already has seeded master catalog
        const inferredSeeded =
          Boolean(raw.isSeeded) || (d.id === 'shiggaon' && hasMasterCatalog);
        return {
          ...raw,
          id: d.id,
          isSeeded: inferredSeeded,
        };
      });

      setCities(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCities();
  }, []);

  const handleAddCity = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = cityId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/(^-|-$)/g, '');
    if (!cleanId) return;

    setSaving(true);
    setToast(null);
    try {
      const pincodes = pincodesRaw
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);

      await setDoc(
        doc(clientDb, 'cities', cleanId),
        {
          name: {
            en: nameEn.trim(),
            kn: nameKn.trim() || nameEn.trim(),
          },
          pincodes: pincodes.length > 0 ? pincodes : ['581205'],
          systemDeliveryFee: Number(systemDeliveryFee) || 25,
          autoCancelMinutes: Math.min(30, Math.max(20, Number(autoCancelMinutes) || 25)),
          isActive: true,
          isSeeded: false,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      setCityId('');
      setNameEn('');
      setNameKn('');
      setPincodesRaw('');
      setToast(`City "${nameEn.trim()}" added!`);
      await loadCities();
      onDataChanged?.();
    } finally {
      setSaving(false);
    }
  };

  const handleSeedCity = async (targetCity: ExtendedCity) => {
    if (targetCity.isSeeded) return;
    setSeedingCityId(targetCity.id);
    setToast(null);
    try {
      const now = new Date().toISOString();

      // Seed default core categories if missing
      const defaultCategories = [
        { id: 'groceries-kirana', en: 'Groceries & Kirana', kn: '\u0CA6\u0CBF\u0CA8\u0CB8\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C95\u0CBF\u0CB0\u0CBE\u0CA3\u0CBF', sortOrder: 1 },
        { id: 'rice-atta-grains', en: 'Rice, Atta & Grains', kn: '\u0C85\u0C95\u0CCD\u0C95\u0CBF, \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CA7\u0CBE\u0CA8\u0CCD\u0CAF\u0C97\u0CB3\u0CC1', sortOrder: 2 },
        { id: 'dals-pulses', en: 'Dals & Pulses', kn: '\u0CAC\u0CC7\u0CB3\u0CC6\u0C95\u0CBE\u0CB3\u0CC1\u0C97\u0CB3\u0CC1', sortOrder: 3 },
        { id: 'oils-ghee', en: 'Cooking Oils & Ghee', kn: '\u0C85\u0CA1\u0CC1\u0C97\u0CC6 \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CA4\u0CC1\u0CAA\u0CCD\u0CAA', sortOrder: 4 },
        { id: 'dairy-bakery', en: 'Dairy, Curd & Bakery', kn: '\u0CB9\u0CBE\u0CB2\u0CC1, \u0CAE\u0CCA\u0CB8\u0CB0\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAC\u0CCD\u0CB0\u0CC6\u0CA1\u0CCD', sortOrder: 5 },
      ];

      for (const cat of defaultCategories) {
        await setDoc(
          doc(clientDb, 'categories', cat.id),
          {
            name: { en: cat.en, kn: cat.kn },
            sortOrder: cat.sortOrder,
            isActive: true,
            updatedAt: now,
          },
          { merge: true }
        );
      }

      // Mark city as seeded so the Seed option is permanently hidden for this city
      await setDoc(
        doc(clientDb, 'cities', targetCity.id),
        {
          isSeeded: true,
          seededAt: now,
          updatedAt: now,
        },
        { merge: true }
      );

      setToast(`Seeded default town configuration & categories for ${targetCity.name?.en || targetCity.id}.`);
      await loadCities();
      onDataChanged?.();
    } finally {
      setSeedingCityId(null);
    }
  };

  const toggleCityActive = async (targetCity: ExtendedCity) => {
    await updateDoc(doc(clientDb, 'cities', targetCity.id), {
      isActive: !targetCity.isActive,
      updatedAt: new Date().toISOString(),
    });
    await loadCities();
    onDataChanged?.();
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 px-4 py-3 text-xs font-bold text-[#10B981]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Existing Cities Grid */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#1E3A8A]">Configured Towns & Cities</h2>
            <p className="text-xs text-slate-500">
              Manage active service areas, delivery fees, auto-cancel windows, and initial seed state.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
            {cities.length} {cities.length === 1 ? 'City' : 'Cities'}
          </span>
        </div>

        {loading ? (
          <p className="py-6 text-center text-sm text-slate-500">Loading cities...</p>
        ) : cities.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
            No cities configured yet. Add your first pilot town below (e.g., Shiggaon - 581205).
          </div>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2">
            {cities.map((c) => (
              <div
                key={c.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-4 transition hover:border-slate-300"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#1E3A8A]/10 text-[#1E3A8A]">
                        <MapPin className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          {c.name?.en} <span className="font-normal text-slate-500">({c.name?.kn})</span>
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          ID: <code className="font-mono">{c.id}</code> â€¢ PIN:{' '}
                          <strong>{c.pincodes?.join(', ')}</strong>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {c.isSeeded && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#1E3A8A]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#1E3A8A]">
                          <CheckCircle2 className="h-3 w-3" />
                          Seeded
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          c.isActive
                            ? 'bg-[#10B981]/15 text-[#10B981]'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {c.isActive ? 'Active' : 'Paused'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-slate-200/80 bg-white p-2.5 text-xs">
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Runner Delivery Fee
                      </span>
                      <span className="font-bold text-slate-800">INR {c.systemDeliveryFee ?? 25}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Auto-Cancel Window
                      </span>
                      <span className="font-bold text-slate-800">{c.autoCancelMinutes ?? 25} mins</span>
                    </div>
                  </div>
                </div>

                <div className="mt-3.5 flex items-center justify-end gap-2 border-t border-slate-200/70 pt-3">
                  {/* Only display Seed action if the city has NOT been seeded yet */}
                  {!c.isSeeded && (
                    <button
                      type="button"
                      disabled={seedingCityId === c.id}
                      onClick={() => handleSeedCity(c)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-3 py-1.5 text-xs font-bold text-[#1E3A8A] shadow-2xs transition hover:bg-[#F59E0B]/90 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {seedingCityId === c.id ? 'Seeding...' : 'Seed City'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => toggleCityActive(c)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Power className="h-3.5 w-3.5" />
                    {c.isActive ? 'Pause' : 'Activate'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add New Town / City Form */}
      <form
        onSubmit={handleAddCity}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
      >
        <div className="flex items-center gap-2">
          <Plus className="h-4 w-4 text-[#1E3A8A]" />
          <div>
            <h2 className="text-base font-bold text-[#1E3A8A]">Add New Town / City</h2>
            <p className="text-xs text-slate-500">
              Create a new town configuration. A "Seed City" button will appear once until seeded.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              City Slug ID *
            </label>
            <input
              required
              value={cityId}
              onChange={(e) => setCityId(e.target.value)}
              placeholder="e.g. shiggaon or savanur"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              City Name (English) *
            </label>
            <input
              required
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              placeholder="e.g. Shiggaon"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              City Name (Kannada)
            </label>
            <input
              value={nameKn}
              onChange={(e) => setNameKn(e.target.value)}
              placeholder="e.g. \u0CB6\u0CBF\u0C97\u0CCD\u0C97\u0CBE\u0C82\u0CB5\u0CCD"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Pincodes (comma-separated) *
            </label>
            <input
              required
              value={pincodesRaw}
              onChange={(e) => setPincodesRaw(e.target.value)}
              placeholder="e.g. 581205"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              System Delivery Fee (INR)
            </label>
            <input
              type="number"
              min={0}
              value={systemDeliveryFee}
              onChange={(e) => setSystemDeliveryFee(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Auto-Cancel Minutes (20-30)
            </label>
            <input
              type="number"
              min={20}
              max={30}
              value={autoCancelMinutes}
              onChange={(e) => setAutoCancelMinutes(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[#1E3A8A] px-5 py-2.5 text-xs font-bold text-white shadow-2xs transition hover:bg-[#1E3A8A]/90 disabled:opacity-50"
        >
          {saving ? 'Saving City...' : 'Save City Configuration'}
        </button>
      </form>
    </div>
  );
}