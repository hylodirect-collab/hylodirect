'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import { collection, getDocs } from 'firebase/firestore';
import {
  ArrowLeft,
  Bell,
  CreditCard,
  Heart,
  HelpCircle,
  LogOut,
  Mail,
  MapPin,
  Phone,
  ReceiptText,
  Settings,
  ShoppingBag,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  Clock3,
  MessageCircle,
  Scale,
} from 'lucide-react';
import { BrandButton, SectionHeading, Surface } from '@/components/common/BrandUI';
import { HyloSpinner } from '@/components/common/HyloLoaders';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { useBackDismiss } from '@/components/navigation/BackNavigationProvider';
import { apiFetch } from '@/lib/api/client';
import { clientDb } from '@/lib/firebase/client';
import type { SavedAddress } from '@/types/customer';
import type { CityConfig } from '@/types/admin';

type Tile = {
  href: string;
  label: string;
  description: string;
  icon: typeof ReceiptText;
  tone: 'blue' | 'amber' | 'rose' | 'emerald' | 'slate';
};

export default function CustomerAccountPage() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const router = useRouter();
  const { user, ready: authReady, logout } = useAuthSession();
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [cities, setCities] = useState<CityConfig[]>([]);
  const [cityId, setCityId] = useState('shiggaon');
  const [label, setLabel] = useState(isKn ? 'ಮನೆ' : 'Home');
  const [recipientNameOverride, setRecipientNameOverride] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [line1, setLine1] = useState('');
  const [landmark, setLandmark] = useState('');
  const [pincode, setPincode] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const dismissLogoutConfirm = useBackDismiss(logoutConfirmOpen, () => setLogoutConfirmOpen(false));

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      router.replace(`/${locale}/login?next=${encodeURIComponent(`/${locale}/account`)}`);
    }
  }, [authReady, locale, router, user]);

  useEffect(() => {
    let active = true;
    void getDocs(collection(clientDb, 'cities'))
      .then((snapshot) => {
        if (!active) return;
        const activeCities = snapshot.docs
          .map((city) => ({ id: city.id, ...city.data() }) as CityConfig)
          .filter((city) => city.isActive);
        setCities(activeCities);
        if (activeCities.length > 0) setCityId(activeCities[0].id);
      })
      .catch(() => {
        if (active) setError(isKn ? 'ನಗರಗಳ ಪಟ್ಟಿಯನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.' : 'Could not load available cities.');
      });
    return () => {
      active = false;
    };
  }, [isKn]);

  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    void apiFetch('/api/v1/customer/addresses')
      .then(async (response) => {
        const result = (await response.json()) as { addresses?: SavedAddress[]; error?: string };
        if (!response.ok) throw new Error(result.error || 'Could not load saved addresses.');
        if (active) setAddresses(result.addresses || []);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load saved addresses.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authReady, user]);

  const recipientName =
    recipientNameOverride ?? user?.displayName ?? user?.email?.split('@')[0] ?? '';

  const submitAddress = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await apiFetch('/api/v1/customer/addresses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
      if (!response.ok || !result.address) throw new Error(result.error || 'Could not save address.');
      setAddresses((previous) => [...previous, result.address!]);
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
      const response = await apiFetch(`/api/v1/customer/addresses/${encodeURIComponent(addressId)}`, { method });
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

  const shoppingTiles: Tile[] = [
    {
      href: `/${locale}/orders`,
      label: isKn ? 'ನನ್ನ ಆರ್ಡರ್‌ಗಳು' : 'My Orders',
      description: isKn ? 'ಪ್ರಸ್ತುತ ಮತ್ತು ಹಿಂದಿನ ಆರ್ಡರ್‌ಗಳನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ' : 'Track current and previous orders',
      icon: ReceiptText,
      tone: 'emerald',
    },
    {
      href: `/${locale}/checkout`,
      label: isKn ? 'ನನ್ನ ಬುಟ್ಟಿ' : 'My Cart',
      description: isKn ? 'ಉತ್ಪನ್ನಗಳು ಮತ್ತು ಮೊತ್ತವನ್ನು ಪರಿಶೀಲಿಸಿ' : 'Review products and totals',
      icon: ShoppingBag,
      tone: 'amber',
    },
    {
      href: `/${locale}/wishlist`,
      label: isKn ? 'ನನ್ನ ಇಚ್ಛಾಪಟ್ಟಿ' : 'My Wishlist',
      description: isKn ? 'ಉಳಿಸಿದ ಉತ್ಪನ್ನಗಳನ್ನು ನೋಡಿ' : 'View saved products',
      icon: Heart,
      tone: 'rose',
    },
    {
      href: `/${locale}/account/recently-viewed`,
      label: isKn ? 'ಇತ್ತೀಚೆಗೆ ನೋಡಿದ್ದೆ' : 'Recently Viewed',
      description: isKn ? 'ಇತ್ತೀಚೆಗಿನ ಉತ್ಪನ್ನಗಳ ಪಟ್ಟಿಗೆ ಹಿಂತಿರುಗಿ' : 'Return to recently viewed products',
      icon: Clock3,
      tone: 'blue',
    },
  ];

  const managementTiles: Tile[] = [
    { href: `/${locale}/account#profile`, label: isKn ? 'ನನ್ನ ಪ್ರೊಫೈಲ್' : 'My Profile', description: isKn ? 'ಖಾತೆ ವಿವರಗಳನ್ನು ನೋಡಿ' : 'View account details', icon: UserIcon, tone: 'blue' },
    { href: `/${locale}/account#addresses`, label: isKn ? 'ನನ್ನ ವಿಳಾಸಗಳು' : 'My Addresses', description: isKn ? 'ಡೆಲಿವರಿ ವಿಳಾಸಗಳನ್ನು ನಿರ್ವಹಿಸಿ' : 'Manage delivery addresses', icon: MapPin, tone: 'emerald' },
    { href: `/${locale}/account/notifications`, label: isKn ? 'ಅಧಿಸೂಚನೆಗಳು' : 'Notifications', description: isKn ? 'ಆರ್ಡರ್ ಮತ್ತು ಖಾತೆ ನವೀಕರಣಗಳು' : 'Order and account updates', icon: Bell, tone: 'amber' },
    { href: `/${locale}/account/settings`, label: isKn ? 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು' : 'Settings', description: isKn ? 'ಭಾಷೆ ಮತ್ತು ಖಾತೆ ಆಯ್ಕೆಗಳು' : 'Language and account preferences', icon: Settings, tone: 'slate' },
  ];

  const helpTiles: Tile[] = [
    { href: `/${locale}/account/help`, label: isKn ? 'ಸಹಾಯ ಮತ್ತು ಬೆಂಬಲ' : 'Help & Support', description: isKn ? 'ನಂಬಿಕೆಯಿಂದ ಸಹಾಯ ಪಡೆಯಿರಿ' : 'Get help with your account', icon: HelpCircle, tone: 'blue' },
    { href: `/${locale}/account/contact`, label: isKn ? 'ನಮ್ಮನ್ನು ಸಂಪರ್ಕಿಸಿ' : 'Contact Us', description: isKn ? 'ತಂಡವನ್ನು ಸಂಪರ್ಕಿಸಿ' : 'Reach the Hylodirect team', icon: MessageCircle, tone: 'emerald' },
    { href: `/${locale}/account/faq`, label: isKn ? 'ಪದೇ ಪದೇ ಪ್ರಶ್ನೆಗಳು' : 'Frequently Asked Questions', description: isKn ? 'ತ್ವರಿತ ಉತ್ತರಗಳನ್ನು ನೋಡಿ' : 'Find quick answers', icon: CreditCard, tone: 'amber' },
    { href: `/${locale}/account/privacy`, label: isKn ? 'ಗೌಪ್ಯತಾ ನೀತಿ' : 'Privacy Policy', description: isKn ? 'ನಿಮ್ಮ ಡೇಟಾ ರಕ್ಷಣೆಯ ವಿಧಾನ' : 'How your data is protected', icon: ShieldCheck, tone: 'slate' },
    { href: `/${locale}/account/terms`, label: isKn ? 'ನಿಬಂಧನೆಗಳು' : 'Terms & Conditions', description: isKn ? 'ಸೇವಾ ನಿಯಮಗಳನ್ನು ನೋಡಿ' : 'Review service terms', icon: Scale, tone: 'rose' },
  ];

  const renderTiles = (tiles: Tile[]) => (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {tiles.map((tile) => {
        const Icon = tile.icon;
        const toneClasses = {
          blue: 'bg-blue-50 text-[#1E3A8A]',
          amber: 'bg-amber-50 text-amber-700',
          rose: 'bg-rose-50 text-rose-700',
          emerald: 'bg-emerald-50 text-emerald-700',
          slate: 'bg-slate-100 text-slate-700',
        }[tile.tone];
        return (
          <Link
            key={tile.label}
            href={tile.href}
            className="group min-h-32 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-[0_8px_24px_-18px_rgba(15,23,42,0.35)] transition active:scale-[0.98] sm:p-4"
          >
            <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${toneClasses}`}>
              <Icon className="h-5 w-5" />
            </span>
            <h3 className="mt-3 text-sm font-extrabold leading-tight text-slate-900">{tile.label}</h3>
            <p className="mt-1 hidden text-xs leading-5 text-slate-500 sm:block">{tile.description}</p>
          </Link>
        );
      })}
    </div>
  );

  const selectedCity = cities.find((city) => city.id === cityId);
  const defaultPincode = selectedCity?.pincodes?.[0] || '';

  return (
    <div className="min-h-screen bg-[var(--hd-canvas)] pb-24">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5">
          <Link href={`/${locale}`} className="inline-flex items-center gap-2 text-sm font-bold text-[#1E3A8A]">
            <ArrowLeft className="h-4 w-4" />
            {isKn ? 'ಮುಖಪುಟ' : 'Back to market'}
          </Link>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-7 px-4 py-6 sm:px-6">
        <section id="profile" className="scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1E3A8A] text-lg font-extrabold text-white">
                {(user?.displayName || user?.email || 'H').charAt(0).toUpperCase()}
              </div>
              <div>
                <p className="text-xs font-bold text-[#F59E0B]">{isKn ? 'ನಿಮ್ಮ ಖಾತೆ' : 'Your account'}</p>
                <h1 className="mt-0.5 text-xl font-extrabold text-slate-950">
                  {isKn ? 'ನಮಸ್ಕಾರ' : 'Hello'}, {user?.displayName || user?.email?.split('@')[0] || 'Shopper'}
                </h1>
              </div>
            </div>
            <div className="min-w-0 space-y-1 text-xs text-slate-600">
              {user?.email && <p className="flex items-center gap-2"><Mail className="h-3.5 w-3.5" />{user.email}</p>}
              {phone && <p className="flex items-center gap-2"><Phone className="h-3.5 w-3.5" />{phone}</p>}
            </div>
          </div>
        </section>

        {(error || notice) && (
          <p role={error ? 'alert' : 'status'} className={`rounded-xl p-3 text-sm ${error ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-800'}`}>
            {error || notice}
          </p>
        )}

        <section className="space-y-3">
          <SectionHeading title={isKn ? 'ಷಾಪಿಂಗ್ ಮತ್ತು ಆರ್ಡರ್‌ಗಳು' : 'Shopping & Orders'} eyebrow={isKn ? 'ಯಶಸ್ವಿ ಖರೀದಿ' : 'Your activity'} />
          {renderTiles(shoppingTiles)}
        </section>

        <section className="space-y-3">
          <SectionHeading title={isKn ? 'ಖಾತೆ ನಿರ್ವಹಣೆ' : 'Account Management'} eyebrow={isKn ? 'ವೈಯಕ್ತಿಕ ವಿವರಗಳು' : 'Personal details'} />
          {renderTiles(managementTiles)}
        </section>

        <section className="space-y-3">
          <SectionHeading title={isKn ? 'ಸಹಾಯ ಮತ್ತು ಮಾಹಿತಿ' : 'Help & Information'} eyebrow={isKn ? 'ಬೆಂಬಲ ಕೇಂದ್ರ' : 'Support centre'} />
          {renderTiles(helpTiles)}
        </section>

        <section id="addresses" className="scroll-mt-24 space-y-3">
          <SectionHeading title={isKn ? 'ನನ್ನ ವಿಳಾಸಗಳು' : 'My Addresses'} description={isKn ? 'ಡೆಲಿವರಿ ವಿಳಾಸಗಳನ್ನು ಸೇರಿಸಿ ಅಥವಾ ನಿರ್ವಹಿಸಿ.' : 'Add, edit, or choose a default delivery address.'} />
          {loading ? (
            <Surface className="flex items-center gap-2 p-5 text-sm text-slate-600">
              <HyloSpinner size="sm" label={null} />
              {isKn ? 'ವಿಳಾಸಗಳನ್ನು ಲೋಡ್ ಮಾಡುತ್ತಿದ್ದೇವೆ...' : 'Loading addresses...'}
            </Surface>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {addresses.map((address) => (
                <Surface key={address.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2"><h3 className="font-bold text-slate-900">{address.label}</h3>{address.isDefault && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Default</span>}</div>
                      <p className="mt-1 text-sm font-semibold text-slate-700">{address.recipientName} · {address.phone}</p>
                      <p className="mt-1 text-sm text-slate-600">{address.line1}{address.landmark ? `, ${address.landmark}` : ''}, {address.pincode}</p>
                    </div>
                    <button type="button" aria-label="Remove address" disabled={busyId === address.id} onClick={() => void updateAddress(address.id, 'DELETE')} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-700">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  {!address.isDefault && (
                    <button type="button" disabled={busyId === address.id} onClick={() => void updateAddress(address.id, 'PATCH')} className="mt-3 min-h-10 rounded-xl border border-[#1E3A8A]/20 bg-[#1E3A8A]/5 px-3 text-xs font-bold text-[#1E3A8A]">
                      {isKn ? 'ಡೀಫಾಲ್ಟ್ ಮಾಡಿ' : 'Set as default'}
                    </button>
                  )}
                </Surface>
              ))}
              {addresses.length === 0 && <Surface className="p-5 text-sm text-slate-600">{isKn ? 'ಇನ್ನೂ ವಿಳಾಸಗಳನ್ನು ಉಳಿಸಿಲ್ಲ.' : 'No saved addresses yet.'}</Surface>}
            </div>
          )}

          <Surface className="p-4 sm:p-5">
            <form onSubmit={submitAddress} className="grid gap-3 sm:grid-cols-2">
              <input required maxLength={40} value={label} onChange={(event) => setLabel(event.target.value)} placeholder={isKn ? 'ವಿಳಾಸದ ಹೆಸರು' : 'Address label'} className="hd-field px-3 text-sm" />
              <input required maxLength={80} value={recipientName} onChange={(event) => setRecipientNameOverride(event.target.value)} placeholder={isKn ? 'ಸ್ವೀಕರಿಸುವವರ ಹೆಸರು' : 'Recipient name'} className="hd-field px-3 text-sm" />
              <input required type="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} value={phone} onChange={(event) => setPhone(event.target.value.replace(/\D/g, '').slice(0, 10))} placeholder={isKn ? '10-ಅಂಕಿಯ ಫೋನ್' : '10-digit phone'} className="hd-field px-3 text-sm" />
              <select value={cityId} onChange={(event) => { setCityId(event.target.value); setPincode(''); }} className="hd-field px-3 text-sm">
                {cities.length === 0 && <option value="shiggaon">Shiggaon</option>}
                {cities.map((city) => <option key={city.id} value={city.id}>{city.name.en}</option>)}
              </select>
              <input required maxLength={200} value={line1} onChange={(event) => setLine1(event.target.value)} placeholder={isKn ? 'ಮನೆ ಮತ್ತು ರಸ್ತೆ ವಿಳಾಸ' : 'House and street'} className="hd-field px-3 text-sm sm:col-span-2" />
              <input maxLength={120} value={landmark} onChange={(event) => setLandmark(event.target.value)} placeholder={isKn ? 'ಹತ್ತಿರದ ಗುರುತು' : 'Landmark'} className="hd-field px-3 text-sm" />
              <input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={pincode || defaultPincode} onChange={(event) => setPincode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder={isKn ? 'ಪಿನ್‌ಕೋಡ್' : 'Pincode'} className="hd-field px-3 text-sm" />
              <BrandButton type="submit" disabled={saving} className="sm:col-span-2">{saving ? (isKn ? 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...' : 'Saving...') : (isKn ? 'ವಿಳಾಸ ಉಳಿಸಿ' : 'Save address')}</BrandButton>
            </form>
          </Surface>
        </section>

        <button
          type="button"
          onClick={() => setLogoutConfirmOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm font-extrabold text-rose-700"
        >
          <LogOut className="h-4 w-4" />
          {isKn ? 'ಸೈನ್ ಔಟ್' : 'Sign Out'}
        </button>
      </main>

      <CustomerBottomDock locale={locale} activeTab="account" user={user} userRole={user?.role || 'customer'} />

      {logoutConfirmOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:items-center" onClick={dismissLogoutConfirm}>
          <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
            <h2 className="text-base font-extrabold text-slate-900">{isKn ? 'ಸೈನ್ ಔಟ್ ಮಾಡುವಿರಾ?' : 'Sign out?'}</h2>
            <p className="mt-1 text-sm text-slate-600">{isKn ? 'ನಿಮ್ಮ ಸುರಕ್ಷಿತ ಖಾತೆ ಸೆಷನ್ ಮುಗಿಯುತ್ತದೆ.' : 'Your secure account session will end.'}</p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setLogoutConfirmOpen(false)} className="min-h-11 rounded-xl border border-slate-200 text-xs font-bold text-slate-700">{isKn ? 'ರದ್ದು' : 'Cancel'}</button>
              <button type="button" onClick={async () => {
                try {
                  await logout();
                  window.sessionStorage.setItem('hylodirect_logout_notice', '1');
                  router.replace(`/${locale}`);
                } catch {
                  setError(isKn ? 'ಸೈನ್ ಔಟ್ ವಿಫಲವಾಗಿದೆ.' : 'Sign out failed. Please try again.');
                  setLogoutConfirmOpen(false);
                }
              }} className="min-h-11 rounded-xl bg-rose-600 text-xs font-bold text-white">{isKn ? 'ಸೈನ್ ಔಟ್' : 'Sign Out'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
