'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, User } from 'firebase/auth';
import { collection, getDocs } from 'firebase/firestore';
import { ArrowLeft, Heart, MapPin, ReceiptText, Trash2 } from 'lucide-react';
import { BrandButton, SectionHeading, Surface } from '@/components/common/BrandUI';
import { HyloSpinner } from '@/components/common/HyloLoaders';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { clientAuth, clientDb } from '@/lib/firebase/client';
import type { SavedAddress } from '@/types/customer';
import type { CityConfig } from '@/types/admin';

export default function CustomerAccountPage() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [cities, setCities] = useState<CityConfig[]>([]);
  const [cityId, setCityId] = useState('shiggaon');
  const [label, setLabel] = useState('Home');
  const [recipientName, setRecipientName] = useState('');
  const [phone, setPhone] = useState('');
  const [line1, setLine1] = useState('');
  const [landmark, setLandmark] = useState('');
  const [pincode, setPincode] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(clientAuth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (!currentUser) router.replace(`/${locale}/login?next=${encodeURIComponent(`/${locale}/account`)}`);
      else setRecipientName((previous) => previous || currentUser.displayName || currentUser.email?.split('@')[0] || '');
    });
    return () => unsubscribe();
  }, [locale, router]);

  useEffect(() => {
    let active = true;
    const loadCities = async () => {
      try {
        const snapshot = await getDocs(collection(clientDb, 'cities'));
        const activeCities = snapshot.docs
          .map((city) => ({ id: city.id, ...city.data() }) as CityConfig)
          .filter((city) => city.isActive);
        if (active) {
          setCities(activeCities);
          if (activeCities.length > 0) setCityId(activeCities[0].id);
          setError(null);
        }
      } catch {
        if (active) setError(isKn ? 'ನಗರಗಳ ಪಟ್ಟಿಯನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.' : 'Could not load available cities.');
      }
    };
    void loadCities();
    return () => {
      active = false;
    };
  }, [isKn]);

  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    const loadAddresses = async () => {
      try {
        const response = await fetch('/api/v1/customer/addresses', {
          headers: { Authorization: `Bearer ${await user.getIdToken()}` },
        });
        const result = (await response.json()) as { addresses?: SavedAddress[]; error?: string };
        if (!response.ok) throw new Error(result.error || 'Could not load saved addresses.');
        if (active) {
          setAddresses(result.addresses || []);
          setError(null);
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load saved addresses.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadAddresses();
    return () => {
      active = false;
    };
  }, [authReady, user]);

  const submitAddress = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch('/api/v1/customer/addresses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${await user.getIdToken()}`,
        },
        body: JSON.stringify({
          label,
          recipientName,
          phone,
          line1,
          landmark,
          pincode,
          cityId,
          isDefault: addresses.length === 0,
        }),
      });
      const result = (await response.json()) as { address?: SavedAddress; error?: string };
      const savedAddress = result.address;
      if (!response.ok || !savedAddress) throw new Error(result.error || 'Could not save address.');
      setAddresses((previous) => [...previous, savedAddress]);
      setLine1('');
      setLandmark('');
      setNotice(isKn ? 'ವಿಳಾಸವನ್ನು ಉಳಿಸಲಾಗಿದೆ.' : 'Address saved.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save address.');
    } finally {
      setSaving(false);
    }
  };

  const updateAddress = async (addressId: string, method: 'PATCH' | 'DELETE') => {
    if (!user) return;
    setBusyId(addressId);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/v1/customer/addresses/${encodeURIComponent(addressId)}`, {
        method,
        headers: { Authorization: `Bearer ${await user.getIdToken()}` },
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not update saved address.');
      if (method === 'DELETE') {
        setAddresses((previous) => previous.filter((address) => address.id !== addressId));
        setNotice(isKn ? 'ವಿಳಾಸವನ್ನು ತೆಗೆದುಹಾಕಲಾಗಿದೆ.' : 'Address removed.');
      } else {
        setAddresses((previous) =>
          previous.map((address) => ({ ...address, isDefault: address.id === addressId }))
        );
        setNotice(isKn ? 'ಡೀಫಾಲ್ಟ್ ವಿಳಾಸ ನವೀಕರಿಸಲಾಗಿದೆ.' : 'Default address updated.');
      }
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Could not update saved address.');
    } finally {
      setBusyId(null);
    }
  };

  const selectedCity = cities.find((city) => city.id === cityId);
  const defaultPincode = selectedCity?.pincodes?.[0] || '';

  return (
    <div className="min-h-screen bg-[var(--hd-canvas)] pb-24">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5">
          <Link href={`/${locale}`} className="inline-flex items-center gap-2 text-sm font-bold text-[#1E3A8A]">
            <ArrowLeft className="h-4 w-4" />
            {isKn ? 'ಮಾರುಕಟ್ಟೆಗೆ ಹಿಂತಿರುಗಿ' : 'Back to market'}
          </Link>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="hd-eyebrow">{isKn ? 'ಖಾತೆ ನಿರ್ವಹಣೆ' : 'Account management'}</p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-950">
              {isKn ? 'ನಮಸ್ಕಾರ' : 'Hello'}, {user?.displayName || user?.email?.split('@')[0] || 'Shopper'}
            </h1>
          </div>
          <div className="flex gap-2">
            <Link href={`/${locale}/orders`} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700">
              <ReceiptText className="h-4 w-4 text-emerald-600" />
              {isKn ? 'ಆರ್ಡರ್‌ಗಳು' : 'Orders'}
            </Link>
            <Link href={`/${locale}/wishlist`} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-rose-100 bg-rose-50 px-3 text-xs font-bold text-rose-700">
              <Heart className="h-4 w-4" />
              {isKn ? 'ಇಚ್ಛಾಪಟ್ಟಿ' : 'Wishlist'}
            </Link>
          </div>
        </div>

        {(error || notice) && (
          <p role={error ? 'alert' : 'status'} className={`rounded-xl p-3 text-sm ${error ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-800'}`}>
            {error || notice}
          </p>
        )}

        <section className="space-y-3">
          <SectionHeading
            title={isKn ? 'ಉಳಿಸಿದ ವಿಳಾಸಗಳು' : 'Saved addresses'}
            description={isKn ? 'ಚೆಕ್‌ಔಟ್‌ನಲ್ಲಿ ವಿಳಾಸವನ್ನು ಮರುಬಳಕೆ ಮಾಡಿ, ಡೀಫಾಲ್ಟ್ ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ತೆಗೆದುಹಾಕಿ.' : 'Reuse an address at checkout, choose a default, or remove old ones.'}
            eyebrow={isKn ? 'ವೇಗವಾದ ಚೆಕ್‌ಔಟ್' : 'Faster checkout'}
          />
          {loading ? (
            <Surface className="flex items-center gap-2 p-5 text-sm text-slate-600">
              <HyloSpinner size="sm" label={null} />
              <span>{isKn ? 'ವಿಳಾಸಗಳನ್ನು ಹುಡುಕುತ್ತಿದ್ದೇವೆ...' : 'Finding saved addresses...'}</span>
            </Surface>
          ) : addresses.length === 0 ? (
            <Surface className="p-5 text-sm text-slate-600">{isKn ? 'ಇನ್ನೂ ವಿಳಾಸ ಉಳಿಸಿಲ್ಲ.' : 'No saved addresses yet.'}</Surface>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {addresses.map((address) => (
                <Surface key={address.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-bold text-slate-900">{address.label}</h2>
                        {address.isDefault && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">{isKn ? 'ಡೀಫಾಲ್ಟ್' : 'Default'}</span>}
                      </div>
                      <p className="mt-1 text-sm font-semibold text-slate-700">{address.recipientName} · {address.phone}</p>
                      <p className="mt-1 flex items-start gap-1.5 text-sm text-slate-600">
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>{address.line1}{address.landmark ? `, ${address.landmark}` : ''}, {address.pincode}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={isKn ? `${address.label} ವಿಳಾಸ ಅಳಿಸಿ` : `Remove ${address.label} address`}
                      disabled={busyId === address.id}
                      onClick={() => void updateAddress(address.id, 'DELETE')}
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  {!address.isDefault && (
                    <button
                      type="button"
                      disabled={busyId === address.id}
                      onClick={() => void updateAddress(address.id, 'PATCH')}
                      className="min-h-10 rounded-xl border border-[#1E3A8A]/20 bg-[#1E3A8A]/5 px-3 text-xs font-bold text-[#1E3A8A] disabled:opacity-50"
                    >
                      {isKn ? 'ಡೀಫಾಲ್ಟ್ ಆಗಿ ಇಡಿ' : 'Set as default'}
                    </button>
                  )}
                </Surface>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-3">
          <SectionHeading
            title={isKn ? 'ಹೊಸ ವಿಳಾಸ ಸೇರಿಸಿ' : 'Add an address'}
            description={isKn ? 'ನಿಮ್ಮ ಮುಂದಿನ ಡೆಲಿವರಿಗಾಗಿ ಮನೆ ವಿಳಾಸ ಉಳಿಸಿ.' : 'Save a delivery address for your next order.'}
          />
          <Surface className="p-4 sm:p-5">
            <form onSubmit={submitAddress} className="grid gap-3 sm:grid-cols-2">
              <input required maxLength={40} value={label} onChange={(event) => setLabel(event.target.value)} placeholder={isKn ? 'ವಿಳಾಸದ ಹೆಸರು (ಮನೆ)' : 'Label (Home, Work)'} className="hd-field px-3 text-sm" />
              <input required maxLength={80} value={recipientName} onChange={(event) => setRecipientName(event.target.value)} placeholder={isKn ? 'ಸ್ವೀಕರಿಸುವವರ ಹೆಸರು' : 'Recipient name'} className="hd-field px-3 text-sm" />
              <input required type="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} value={phone} onChange={(event) => setPhone(event.target.value.replace(/\D/g, '').slice(0, 10))} placeholder={isKn ? '10-ಅಂಕಿಯ ಫೋನ್' : '10-digit phone'} className="hd-field px-3 text-sm" />
              <select value={cityId} onChange={(event) => { setCityId(event.target.value); setPincode(''); }} className="hd-field px-3 text-sm">
                {cities.length === 0 && <option value="shiggaon">Shiggaon</option>}
                {cities.map((city) => <option key={city.id} value={city.id}>{city.name.en}</option>)}
              </select>
              <input required maxLength={200} value={line1} onChange={(event) => setLine1(event.target.value)} placeholder={isKn ? 'ಮನೆ / ರಸ್ತೆ / ವಿಳಾಸ' : 'House number and street'} className="hd-field px-3 text-sm sm:col-span-2" />
              <input maxLength={120} value={landmark} onChange={(event) => setLandmark(event.target.value)} placeholder={isKn ? 'ಹತ್ತಿರದ ಗುರುತು (ಐಚ್ಛಿಕ)' : 'Landmark (optional)'} className="hd-field px-3 text-sm" />
              <input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={pincode || defaultPincode} onChange={(event) => setPincode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder={isKn ? '6-ಅಂಕಿಯ ಪಿನ್‌ಕೋಡ್' : '6-digit pincode'} className="hd-field px-3 text-sm" />
              <BrandButton type="submit" disabled={saving} className="sm:col-span-2">
                {saving ? isKn ? 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...' : 'Saving...' : isKn ? 'ವಿಳಾಸ ಉಳಿಸಿ' : 'Save address'}
              </BrandButton>
            </form>
          </Surface>
        </section>
      </main>

      <CustomerBottomDock locale={locale} activeTab="account" user={user} userRole="customer" />
    </div>
  );
}
