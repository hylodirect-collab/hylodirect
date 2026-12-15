'use client';

import { useEffect, useState } from 'react';
import { collection, doc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import {
  Check,
  CheckCircle2,
  Sparkles,
  PlusCircle,
  Clock,
  Bike,
  Pencil,
  X,
  PauseCircle,
  PlayCircle,
} from 'lucide-react';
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

  const [editingCityId, setEditingCityId] = useState<string | null>(null);
  const [editDeliveryFee, setEditDeliveryFee] = useState('25');
  const [editAutoCancel, setEditAutoCancel] = useState('25');
  const [savingRules, setSavingRules] = useState(false);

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

  const startEditingRules = (targetCity: ExtendedCity) => {
    setEditingCityId(targetCity.id);
    setEditDeliveryFee(String(targetCity.systemDeliveryFee ?? 25));
    setEditAutoCancel(String(targetCity.autoCancelMinutes ?? 25));
  };

  const cancelEditingRules = () => {
    setEditingCityId(null);
  };

  const handleSaveRules = async (targetCityId: string) => {
    setSavingRules(true);
    setToast(null);
    try {
      const fee = Math.max(0, Number(editDeliveryFee) || 0);
      const cancelMins = Math.min(60, Math.max(5, Number(editAutoCancel) || 25));

      await updateDoc(doc(clientDb, 'cities', targetCityId), {
        systemDeliveryFee: fee,
        autoCancelMinutes: cancelMins,
        updatedAt: new Date().toISOString(),
      });

      setEditingCityId(null);
      setToast('Updated delivery fee and auto-cancel window.');
      await loadCities();
      onDataChanged?.();
    } finally {
      setSavingRules(false);
    }
  };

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
        { id: 'groceries-kirana', en: 'Groceries & Kirana', kn: 'ದಿನಸಿ ಮತ್ತು ಕಿರಾಣಿ', sortOrder: 1 },
        { id: 'rice-atta-grains', en: 'Rice, Atta & Grains', kn: 'ಅಕ್ಕಿ, ಹಿಟ್ಟು ಮತ್ತು ಧಾನ್ಯಗಳು', sortOrder: 2 },
        { id: 'dals-pulses', en: 'Dals & Pulses', kn: 'ಬೇಳೆಕಾಳುಗಳು', sortOrder: 3 },
        { id: 'oils-ghee', en: 'Cooking Oils & Ghee', kn: 'ಅಡುಗೆ ಎಣ್ಣೆ ಮತ್ತು ತುಪ್ಪ', sortOrder: 4 },
        { id: 'dairy-bakery', en: 'Dairy, Curd & Bakery', kn: 'ಹಾಲು, ಮೊಸರು ಮತ್ತು ಬ್ರೆಡ್', sortOrder: 5 },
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
            {cities.map((c, idx) => {
              const isEditing = editingCityId === c.id;

              return (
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
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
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

                  {/* Side-by-Side Editable Metric Tiles */}
                  <div className="mt-3.5 grid grid-cols-2 gap-2">
                    <div
                      onClick={() => {
                        if (!isEditing) startEditingRules(c);
                      }}
                      className={`flex items-center gap-2 rounded-xl bg-amber-50/80 px-2.5 py-2.5 transition sm:gap-2.5 sm:px-3.5 ${
                        isEditing
                          ? 'ring-2 ring-[#F59E0B]'
                          : 'cursor-pointer hover:bg-amber-100/70'
                      }`}
                    >
                      <Bike className="h-4 w-4 shrink-0 text-[#1E3A8A] sm:h-5 sm:w-5" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[10px] font-medium text-slate-500 sm:text-[11px]">
                            Delivery Fee
                          </span>
                          {!isEditing && (
                            <Pencil className="h-3 w-3 shrink-0 text-slate-400" />
                          )}
                        </div>
                        {isEditing ? (
                          <div className="mt-1 flex items-center gap-1">
                            <span className="text-[11px] font-bold text-slate-700">INR</span>
                            <input
                              type="number"
                              min={0}
                              value={editDeliveryFee}
                              onChange={(e) => setEditDeliveryFee(e.target.value)}
                              aria-label="Runner delivery fee in INR"
                              className="w-full rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-extrabold text-slate-900 tabular-nums focus:border-[#1E3A8A] focus:outline-none"
                            />
                          </div>
                        ) : (
                          <span className="block truncate text-xs font-extrabold text-slate-900 tabular-nums sm:text-sm">
                            INR {c.systemDeliveryFee ?? 25}
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      onClick={() => {
                        if (!isEditing) startEditingRules(c);
                      }}
                      className={`flex items-center gap-2 rounded-xl bg-blue-50/70 px-2.5 py-2.5 transition sm:gap-2.5 sm:px-3.5 ${
                        isEditing
                          ? 'ring-2 ring-[#1E3A8A]'
                          : 'cursor-pointer hover:bg-blue-100/70'
                      }`}
                    >
                      <Clock className="h-4 w-4 shrink-0 text-[#1E3A8A] sm:h-5 sm:w-5" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[10px] font-medium text-slate-500 sm:text-[11px]">
                            Auto-Cancel
                          </span>
                          {!isEditing && (
                            <Pencil className="h-3 w-3 shrink-0 text-slate-400" />
                          )}
                        </div>
                        {isEditing ? (
                          <div className="mt-1 flex items-center gap-1">
                            <input
                              type="number"
                              min={5}
                              max={60}
                              value={editAutoCancel}
                              onChange={(e) => setEditAutoCancel(e.target.value)}
                              aria-label="Auto-cancel window in minutes"
                              className="w-full rounded-lg border border-blue-300 bg-white px-2 py-1 text-xs font-extrabold text-slate-900 tabular-nums focus:border-[#1E3A8A] focus:outline-none"
                            />
                            <span className="text-[11px] font-bold text-slate-700">min</span>
                          </div>
                        ) : (
                          <span className="block truncate text-xs font-extrabold text-slate-900 tabular-nums sm:text-sm">
                            {c.autoCancelMinutes ?? 25} mins
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Highlighted Action Row */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          disabled={savingRules}
                          onClick={() => handleSaveRules(c.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 py-1.5 text-xs font-bold text-[#F59E0B] shadow-2xs transition hover:bg-[#1E3A8A]/95 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {savingRules ? 'Saving...' : 'Save Fees'}
                        </button>
                        <button
                          type="button"
                          disabled={savingRules}
                          onClick={cancelEditingRules}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                        >
                          <X className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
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
                          onClick={() => startEditingRules(c)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-1.5 text-xs font-bold text-[#1E3A8A] transition hover:bg-blue-100/80"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit Fees
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleCityActive(c)}
                          className={
                            c.isActive
                              ? 'inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-bold text-amber-800 shadow-2xs transition hover:bg-amber-100'
                              : 'inline-flex items-center gap-1.5 rounded-xl bg-[#10B981] px-3.5 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-emerald-600'
                          }
                        >
                          {c.isActive ? (
                            <>
                              <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
                              Pause Town
                            </>
                          ) : (
                            <>
                              <PlayCircle className="h-3.5 w-3.5" />
                              Activate Town
                            </>
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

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
                placeholder={'ಶಿಗ್ಗಾಂವ್'}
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
