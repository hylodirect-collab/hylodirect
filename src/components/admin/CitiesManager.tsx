'use client';

import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, getDocs, setDoc } from 'firebase/firestore';
import { MapPin, Plus, Trash2, Sparkles } from 'lucide-react';
import { clientDb } from '@/lib/firebase/client';
import { CityConfig } from '@/types/admin';

export function CitiesManager() {
  const [cities, setCities] = useState<CityConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [cityId, setCityId] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameKn, setNameKn] = useState('');
  const [pincodesRaw, setPincodesRaw] = useState('');
  const [systemDeliveryFee, setSystemDeliveryFee] = useState('25');
  const [autoCancelMinutes, setAutoCancelMinutes] = useState('25');

  const loadCities = async () => {
    setLoading(true);
    const snap = await getDocs(collection(clientDb, 'cities'));
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as CityConfig));
    setCities(list);
    setLoading(false);
  };

  useEffect(() => {
    loadCities();
  }, []);

  const seedShiggaon = async () => {
    setSaving(true);
    try {
      await setDoc(doc(clientDb, 'cities', 'shiggaon'), {
        name: { en: 'Shiggaon', kn: '\u0CB6\u0CBF\u0C97\u0CCD\u0C97\u0CBE\u0C82\u0CB5\u0CCD' },
        pincodes: ['581205'],
        systemDeliveryFee: 25,
        autoCancelMinutes: 25,
        isActive: true,
        updatedAt: new Date().toISOString(),
      });
      await loadCities();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCity = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = cityId.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    if (!slug) return;

    setSaving(true);
    try {
      const pincodes = pincodesRaw
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);

      await setDoc(
        doc(clientDb, 'cities', slug),
        {
          name: { en: nameEn.trim(), kn: nameKn.trim() || nameEn.trim() },
          pincodes,
          systemDeliveryFee: Number(systemDeliveryFee) || 0,
          autoCancelMinutes: Math.min(30, Math.max(20, Number(autoCancelMinutes) || 25)),
          isActive: true,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      setCityId('');
      setNameEn('');
      setNameKn('');
      setPincodesRaw('');
      await loadCities();
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (city: CityConfig) => {
    await setDoc(
      doc(clientDb, 'cities', city.id),
      { isActive: !city.isActive, updatedAt: new Date().toISOString() },
      { merge: true }
    );
    await loadCities();
  };

  const removeCity = async (id: string) => {
    await deleteDoc(doc(clientDb, 'cities', id));
    await loadCities();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="text-base font-bold text-[#1E3A8A]">Pilot Town & Delivery Rules</h2>
          <p className="text-xs text-slate-600">
            Configure service pincodes, platform runner fee, and unaccepted order auto-cancel window (20-30 min).
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={seedShiggaon}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#10B981] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#10B981]/90 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          One-Click Seed Shiggaon (581205)
        </button>
      </div>

      <form
        onSubmit={handleSaveCity}
        className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2"
      >
        <input
          required
          value={cityId}
          onChange={(e) => setCityId(e.target.value)}
          placeholder="City ID slug (e.g. shiggaon)"
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          required
          value={pincodesRaw}
          onChange={(e) => setPincodesRaw(e.target.value)}
          placeholder="Pincodes comma-separated (e.g. 581205)"
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          required
          value={nameEn}
          onChange={(e) => setNameEn(e.target.value)}
          placeholder="City Name (English) e.g. Shiggaon"
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          required
          value={nameKn}
          onChange={(e) => setNameKn(e.target.value)}
          placeholder="City Name (Kannada)"
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">
            System Paid Delivery Fee (INR)
          </label>
          <input
            type="number"
            min={0}
            required
            value={systemDeliveryFee}
            onChange={(e) => setSystemDeliveryFee(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">
            Auto-Cancel Unaccepted Orders (20-30 mins)
          </label>
          <input
            type="number"
            min={20}
            max={30}
            required
            value={autoCancelMinutes}
            onChange={(e) => setAutoCancelMinutes(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#F59E0B] py-2.5 text-sm font-bold text-[#1E3A8A] hover:bg-[#F59E0B]/90 sm:col-span-2"
        >
          <Plus className="h-4 w-4" />
          Save City & Pincodes
        </button>
      </form>

      <div className="space-y-3">
        {loading ? (
          <p className="text-sm text-slate-500">Loading cities...</p>
        ) : cities.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            No cities added yet. Click &quot;One-Click Seed Shiggaon (581205)&quot; above.
          </p>
        ) : (
          cities.map((city) => (
            <div
              key={city.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4"
            >
              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-5 w-5 text-[#1E3A8A]" />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">
                      {city.name?.en} ({city.name?.kn})
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">
                      {city.id}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Pincodes: <strong>{city.pincodes?.join(', ')}</strong> â€¢ System Delivery:{' '}
                    <strong>INR {city.systemDeliveryFee}</strong> â€¢ Auto-Cancel:{' '}
                    <strong>{city.autoCancelMinutes} min</strong>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleActive(city)}
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    city.isActive
                      ? 'bg-[#10B981]/15 text-[#10B981]'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {city.isActive ? 'ACTIVE' : 'PAUSED'}
                </button>
                <button
                  type="button"
                  onClick={() => removeCity(city.id)}
                  aria-label="Delete city"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}