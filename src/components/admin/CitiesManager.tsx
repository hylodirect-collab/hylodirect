'use client';

import { useEffect, useState } from 'react';
import { collection, doc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { Check, CheckCircle2, Sparkles, PlusCircle, Clock, Bike } from 'lucide-react';
import { clientDb } from '@/lib/firebase/client';
import { CityConfig } from '@/types/admin';

interface ExtendedCity extends CityConfig {
  isSeeded?: boolean;
  seededAt?: string;
}

interface Props {
  onDataChanged?: () => void;
}

function TownPinGoldIcon() {
  return (
    <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 shrink-0">
      <path
        d="M13 4C8.86 4 5.5 7.22 5.5 11.2C5.5 16.45 13 23.5 13 23.5C13 23.5 20.5 16.45 20.5 11.2C20.5 7.22 17.14 4 13 4Z"
        stroke="#1E3A8A"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="13" cy="11" r="2.6" stroke="#1E3A8A" strokeWidth="1.9" />
      <path
        d="M17.5 22.8C17.5 19.6 20.2 17.5 23.5 17.8C23.6 21.1 21.3 23.4 17.5 22.8Z"
        fill="#F59E0B"
      />
    </svg>
  );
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
      setToast(`City "${nameEn.trim()}" added.`);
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

      await setDoc(
        doc(clientDb, 'cities', targetCity.id),
        {
          isSeeded: true,
          seededAt: now,
          updatedAt: now,
        },
        { merge: true }
      );

      setToast(`Seeded default town configuration for ${targetCity.name?.en || targetCity.id}.`);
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
    <div className="space-y-4">
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Configured Towns & Cities Card with Gold Corner Accent */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 h-0 w-0 border-t-[26px] border-l-[26px] border-t-[#F59E0B] border-l-transparent"
        />

        <h2 className="text-base font-bold text-slate-900">Configured Towns & Cities</h2>

        {loading ? (
          <p className="py-6 text-center text-xs text-slate-500">Loading towns...</p>
        ) : cities.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
            No towns configured yet. Add your first pilot town below.
          </p>
        ) : (
          <div className="mt-4 space-y-4 divide-y divide-slate-100">
            {cities.map((c, idx) => (
              <div key={c.id} className={idx > 0 ? 'pt-4' : ''}>
                <div className="flex items-start gap-3">
                  <TownPinGoldIcon />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        {c.name?.en} ({c.name?.kn})
                      </h3>
                      {c.isSeeded && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#10B981] px-2.5 py-0.5 text-[11px] font-bold text-white">
                          <Check className="h-3 w-3 stroke-[2.5]" />
                          Seeded
                        </span>
                      )}
                      {!c.isActive && (
                        <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                          Paused
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      ID: <span className="font-medium text-slate-700">{c.id}</span>
                      <span className="mx-1.5 text-slate-300">|</span>
                      PIN: <span className="font-medium text-slate-700">{c.pincodes?.join(', ')}</span>
                    </p>
                  </div>
                </div>

                {/* Tinted Metric Pills */}
                <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="flex items-center gap-2.5 rounded-xl bg-amber-50/80 px-3.5 py-2.5">
                    <Bike className="h-5 w-5 shrink-0 text-[#1E3A8A]" />
                    <div>
                      <span className="block text-[11px] text-slate-500">
                        Runner Delivery Fee:
                      </span>
                      <span className="text-xs font-extrabold text-slate-900 tabular-nums">
                        INR {c.systemDeliveryFee ?? 25}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 rounded-xl bg-blue-50/70 px-3.5 py-2.5">
                    <Clock className="h-5 w-5 shrink-0 text-[#1E3A8A]" />
                    <div>
                      <span className="block text-[11px] text-slate-500">
                        Auto-Cancel Window:
                      </span>
                      <span className="text-xs font-extrabold text-slate-900 tabular-nums">
                        {c.autoCancelMinutes ?? 25} mins
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action Row */}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {!c.isSeeded && (
                    <button
                      type="button"
                      disabled={seedingCityId === c.id}
                      onClick={() => handleSeedCity(c)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#F59E0B] px-3.5 py-1.5 text-xs font-bold text-[#1E3A8A] shadow-2xs transition hover:bg-[#F59E0B]/90 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {seedingCityId === c.id ? 'Seeding...' : 'Seed City'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => toggleCityActive(c)}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50"
                  >
                    {c.isActive ? 'Pause Town' : 'Activate Town'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add New Town / City Card with Top Gold Accent Line */}
      <form
        onSubmit={handleAddCity}
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs"
      >
        <div className="h-1 w-full bg-[#F59E0B]" />
        <div className="space-y-4 p-4 sm:p-5">
          <div>
            <div className="flex items-center gap-2">
              <PlusCircle className="h-4 w-4 text-slate-800" />
              <h2 className="text-base font-bold text-slate-900">Add New Town / City</h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Configure a new pilot town service area
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-800">
                City Slug ID <span className="text-red-500">*</span>
              </label>
              <input
                required
                value={cityId}
                onChange={(e) => setCityId(e.target.value)}
                placeholder="e.g. shiggaon"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-800">
                City Name (English) <span className="text-red-500">*</span>
              </label>
              <input
                required
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                placeholder="Shiggaon"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-800">
                City Name (Kannada)
              </label>
              <input
                value={nameKn}
                onChange={(e) => setNameKn(e.target.value)}
                placeholder={'\u0CB6\u0CBF\u0C97\u0CCD\u0C97\u0CBE\u0C82\u0CB5\u0CCD'}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-800">
                Pincodes (comma-separated) <span className="text-red-500">*</span>
              </label>
              <input
                required
                value={pincodesRaw}
                onChange={(e) => setPincodesRaw(e.target.value)}
                placeholder="581205"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-800">
                Runner Delivery Fee (INR)
              </label>
              <input
                type="number"
                min={0}
                value={systemDeliveryFee}
                onChange={(e) => setSystemDeliveryFee(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-800">
                Auto-Cancel Window (20-30 mins)
              </label>
              <input
                type="number"
                min={20}
                max={30}
                value={autoCancelMinutes}
                onChange={(e) => setAutoCancelMinutes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-[#1E3A8A] px-4 py-3 text-xs font-bold text-[#F59E0B] shadow-2xs transition hover:bg-[#1E3A8A]/95 disabled:opacity-50"
          >
            {saving ? 'Saving City Configuration...' : 'Save City Configuration'}
          </button>
        </div>
      </form>
    </div>
  );
}