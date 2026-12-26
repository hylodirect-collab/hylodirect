'use client';

import { TableSkeleton } from '@/components/common/HyloSkeletons';

import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Sparkles,
  Plus,
  Clock,
  Bike,
  Pencil,
  X,
  PauseCircle,
  PlayCircle,
  Truck,
  PackageCheck,
} from 'lucide-react';
import { countAdminData, listAdminData, updateAdminData, upsertAdminData } from '@/lib/api/admin-client';
import { broadcastPublicConfigChange } from '@/components/common/PublicConfigProvider';

interface ExtendedCity {
  id: string;
  name?: { en?: string; kn?: string };
  pincodes?: string[];
  systemDeliveryFee?: number;
  autoCancelMinutes?: number;
  isActive?: boolean;
  isSeeded?: boolean;
  seededAt?: string;
}

interface Props {
  onDataChanged?: () => void;
}

export function CitiesManager({ onDataChanged }: Props) {
  const [cities, setCities] = useState<ExtendedCity[]>([]);
  const [masterCount, setMasterCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [seedingCityId, setSeedingCityId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Inline edit state for delivery fee & auto-cancel window
  const [editingCityId, setEditingCityId] = useState<string | null>(null);
  const [editDeliveryFee, setEditDeliveryFee] = useState('25');
  const [editAutoCancel, setEditAutoCancel] = useState('25');
  const [savingRules, setSavingRules] = useState(false);

  // Add new town form state
  const [cityId, setCityId] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameKn, setNameKn] = useState('');
  const [pincodesRaw, setPincodesRaw] = useState('');
  const [systemDeliveryFee, setSystemDeliveryFee] = useState('25');
  const [autoCancelMinutes, setAutoCancelMinutes] = useState('20');

  const loadCities = async () => {
    try {
      const [cityList, masterSummary] = await Promise.all([
        listAdminData<ExtendedCity>('cities'),
        countAdminData('master_items'),
      ]);

      const hasMasterCatalog = masterSummary.hasAny;
      setMasterCount(masterSummary.count);
      setCities(cityList.map((city) => ({
        ...city,
        isSeeded: Boolean(city.isSeeded) || (city.id === 'shiggaon' && hasMasterCatalog),
      })));
      setErrorMsg(null);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not load towns.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(loadCities);
  }, []);

  const startEditingRules = (targetCity: ExtendedCity) => {
    setEditingCityId(targetCity.id);
    setEditDeliveryFee(String(targetCity.systemDeliveryFee ?? 25));
    setEditAutoCancel(String(targetCity.autoCancelMinutes ?? 20));
  };

  const handleSaveRules = async (targetCityId: string) => {
    setSavingRules(true);
    setToast(null);
    try {
      const fee = Math.max(0, Number(editDeliveryFee) || 0);
      const cancelMins = Math.min(60, Math.max(5, Number(editAutoCancel) || 20));

      await updateAdminData('cities', targetCityId, {
        systemDeliveryFee: fee,
        autoCancelMinutes: cancelMins,
        updatedAt: new Date().toISOString(),
      });

      setEditingCityId(null);
      setToast('Updated delivery fee and auto-cancel window (synced live to Customer Portal).');
      broadcastPublicConfigChange('city_rules_updated');
      await loadCities();
      onDataChanged?.();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not update town delivery rules.');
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

      await upsertAdminData('cities', cleanId, {
          name: {
            en: nameEn.trim(),
            kn: nameKn.trim() || nameEn.trim(),
          },
          pincodes: pincodes.length > 0 ? pincodes : ['581205'],
          systemDeliveryFee: Number(systemDeliveryFee) || 25,
          autoCancelMinutes: Math.min(60, Math.max(5, Number(autoCancelMinutes) || 20)),
          isActive: true,
          isSeeded: false,
          updatedAt: new Date().toISOString(),
        });

      setCityId('');
      setNameEn('');
      setNameKn('');
      setPincodesRaw('');
      setShowAddForm(false);
      setToast(`Town "${nameEn.trim()}" added.`);
      broadcastPublicConfigChange('city_added');
      await loadCities();
      onDataChanged?.();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not add town.');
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
        await upsertAdminData('categories', cat.id, {
            name: { en: cat.en, kn: cat.kn },
            sortOrder: cat.sortOrder,
            isActive: true,
            updatedAt: now,
          });
      }

      await upsertAdminData('cities', targetCity.id, {
          isSeeded: true,
          seededAt: now,
          updatedAt: now,
        });

      setToast(`Seeded default town configuration for ${targetCity.name?.en || targetCity.id}.`);
      await loadCities();
      onDataChanged?.();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not seed town configuration.');
    } finally {
      setSeedingCityId(null);
    }
  };

  const toggleCityActive = async (targetCity: ExtendedCity) => {
    try {
      await updateAdminData('cities', targetCity.id, {
        isActive: !targetCity.isActive,
        updatedAt: new Date().toISOString(),
      });
      await loadCities();
      onDataChanged?.();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not update town availability.');
    }
  };

  return (
    <div className="space-y-4">
      {errorMsg && <p role="alert" className="rounded-xl bg-rose-50 dark:bg-rose-950/40 p-3 text-sm text-rose-700 dark:text-rose-300">{errorMsg}</p>}
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Fulfillment & Delivery Rules 3-Card Strip */}
      <div>
        <h2 className="mb-2 text-xs font-bold tracking-wide text-slate-700 dark:text-slate-300 uppercase">
          Fulfillment & Delivery Rules
        </h2>
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs">
            <Bike className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />
            <p className="mt-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">Store Delivery</p>
            <p className="mt-0.5 text-xs leading-snug text-slate-500 dark:text-slate-400">
              Custom fees & free-delivery thresholds
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs">
            <PackageCheck className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />
            <p className="mt-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">Self-Pickup</p>
            <p className="mt-0.5 text-xs leading-snug text-slate-500 dark:text-slate-400">
              ₹0 Fee • 4-digit OTP code
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs">
            <Truck className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />
            <p className="mt-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">System Delivery</p>
            <p className="mt-0.5 text-xs leading-snug text-slate-500 dark:text-slate-400">
              Platform-managed town runner rate
            </p>
          </div>
        </div>
      </div>

      {/* Active Towns Section */}
      <div className="space-y-3">
        <h2 className="text-xs font-bold tracking-wide text-slate-700 dark:text-slate-300 uppercase">
          Active Towns
        </h2>

        {loading ? (
          <TableSkeleton rows={3} />
        ) : cities.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No towns configured yet. Tap &ldquo;Add New Town&rdquo; below to configure your first pilot town.
          </div>
        ) : (
          <div className="space-y-3">
            {cities.map((c) => {
              const isEditing = editingCityId === c.id;

              return (
                <div
                  key={c.id}
                  className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            c.isActive ? 'bg-[#10B981]' : 'bg-slate-300'
                          }`}
                        />
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {c.name?.en}
                          {c.name?.kn ? ` (${c.name.kn})` : ''}
                        </h3>
                        {c.isSeeded ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200">
                            <Check className="h-3 w-3" />
                            Seeded • {masterCount} SKUs
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                            Unseeded
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        ID: <span className="font-medium text-slate-700 dark:text-slate-300">{c.id}</span>
                        <span className="mx-1.5 text-slate-300">•</span>
                        PIN: <span className="font-medium text-slate-700 dark:text-slate-300">{c.pincodes?.join(', ')}</span>
                      </p>
                    </div>
                  </div>

                  {/* Side-by-Side Editable Metric Tiles */}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div
                      onClick={() => {
                        if (!isEditing) startEditingRules(c);
                      }}
                      className={`flex items-center gap-2 rounded-xl bg-amber-50/80 dark:bg-amber-950/40 px-3 py-2.5 transition ${
                        isEditing
                          ? 'ring-2 ring-[#F59E0B]'
                          : 'cursor-pointer hover:bg-amber-100/70'
                      }`}
                    >
                      <Bike className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                            Runner Fee
                          </span>
                          {!isEditing && <Pencil className="h-3 w-3 shrink-0 text-slate-400" />}
                        </div>
                        {isEditing ? (
                          <div className="mt-1 flex items-center gap-1">
                            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">₹</span>
                            <input
                              type="number"
                              min={0}
                              value={editDeliveryFee}
                              onChange={(e) => setEditDeliveryFee(e.target.value)}
                              aria-label="Runner delivery fee"
                              className="w-full rounded-lg border border-amber-300 dark:border-amber-700/60 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-extrabold text-slate-900 dark:text-slate-100 tabular-nums focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
                            />
                          </div>
                        ) : (
                          <span className="block truncate text-xs font-extrabold text-slate-900 dark:text-slate-100 tabular-nums sm:text-sm">
                            ₹{c.systemDeliveryFee ?? 25}
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      onClick={() => {
                        if (!isEditing) startEditingRules(c);
                      }}
                      className={`flex items-center gap-2 rounded-xl bg-blue-50/80 dark:bg-blue-950/45 px-3 py-2.5 transition ${
                        isEditing
                          ? 'ring-2 ring-[#1E3A8A]'
                          : 'cursor-pointer hover:bg-blue-100/70'
                      }`}
                    >
                      <Clock className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                            Auto-Cancel
                          </span>
                          {!isEditing && <Pencil className="h-3 w-3 shrink-0 text-slate-400" />}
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
                              className="w-full rounded-lg border border-blue-300 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-extrabold text-slate-900 dark:text-slate-100 tabular-nums focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
                            />
                            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">min</span>
                          </div>
                        ) : (
                          <span className="block truncate text-xs font-extrabold text-slate-900 dark:text-slate-100 tabular-nums sm:text-sm">
                            {c.autoCancelMinutes ?? 25} mins
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Town Action Buttons */}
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
                          onClick={() => setEditingCityId(null)}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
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
                            {seedingCityId === c.id ? 'Seeding...' : 'Seed Town'}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => startEditingRules(c)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/40 px-3 py-1.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 transition hover:bg-blue-100/80"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit Fees
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleCityActive(c)}
                          className={
                            c.isActive
                              ? 'inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 text-xs font-bold text-amber-800 dark:text-amber-300 transition hover:bg-amber-100'
                              : 'inline-flex items-center gap-1.5 rounded-xl bg-[#10B981] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-600'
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

      {/* Add New Town Toggle Button + Expandable Form */}
      {!showAddForm ? (
        <button
          type="button"
          onClick={() => setShowAddForm(true)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-xs font-bold text-slate-800 dark:text-slate-200 shadow-2xs transition hover:border-[#1E3A8A]/40 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <Plus className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />
          Add New Town
        </button>
      ) : (
        <form
          onSubmit={handleAddCity}
          className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs"
        >
          <div className="h-1 w-full bg-[#F59E0B]" />
          <div className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Add New Town / City</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">Configure a new pilot town service area</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  City Slug ID <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  value={cityId}
                  onChange={(e) => setCityId(e.target.value)}
                  placeholder="e.g. bankapura"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  City Name (English) <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                  placeholder="Bankapura"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  City Name (Kannada)
                </label>
                <input
                  value={nameKn}
                  onChange={(e) => setNameKn(e.target.value)}
                  placeholder="ಬಂಕಾಪುರ"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Pincodes (comma-separated) <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  value={pincodesRaw}
                  onChange={(e) => setPincodesRaw(e.target.value)}
                  placeholder="581202"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Runner Delivery Fee (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={systemDeliveryFee}
                  onChange={(e) => setSystemDeliveryFee(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Auto-Cancel Window (20-30 mins)
                </label>
                <input
                  type="number"
                  min={20}
                  max={30}
                  value={autoCancelMinutes}
                  onChange={(e) => setAutoCancelMinutes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-xl bg-[#1E3A8A] px-4 py-3 text-xs font-bold text-[#F59E0B] shadow-2xs transition hover:bg-[#1E3A8A]/95 disabled:opacity-50"
            >
              {saving ? 'Saving Town...' : 'Save Town Configuration'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
