'use client';

import { FormEvent, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { CheckCircle2, MapPin, Pencil, Plus, Trash2, X } from 'lucide-react';
import { BrandButton, Surface } from '@/components/common/BrandUI';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { HyloProfileSkeleton } from '@/components/common/HyloSkeletons';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { apiFetch } from '@/lib/api/client';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { formatCoordinates } from '@/lib/location/delivery-pin';
import type { CityConfig } from '@/types/admin';
import type { SavedAddress } from '@/types/customer';
import type { DeliveryLocation } from '@/types/order';

const DeliveryMapPickerModal = dynamic(
  () =>
    import('@/components/customer/DeliveryMapPickerModal').then(
      (mod) => mod.DeliveryMapPickerModal
    ),
  { ssr: false }
);

export function AddressManager({ locale }: { locale: 'en' | 'kn' }) {
  const isKn = locale === 'kn';
  const { user, ready: authReady } = useAuthSession();
  const { config: publicConfig } = usePublicConfig();

  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [cities, setCities] = useState<CityConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavedAddress | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState(isKn ? 'ಮನೆ' : 'Home');
  const [recipientName, setRecipientName] = useState('');
  const [phone, setPhone] = useState('');
  const [cityId, setCityId] = useState('shiggaon');
  const [line1, setLine1] = useState('');
  const [landmark, setLandmark] = useState('');
  const [pincode, setPincode] = useState('');
  const [deliveryLocation, setDeliveryLocation] = useState<DeliveryLocation | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [isDefault, setIsDefault] = useState(false);

  useEffect(() => {
    const list: CityConfig[] = Object.values(publicConfig.cities || {})
      .filter((c) => c.isActive !== false)
      .map((c) => ({
        id: c.id,
        name: c.name,
        pincodes: c.pincodes,
        systemDeliveryFee: c.systemDeliveryFee,
        autoCancelMinutes: c.autoCancelMinutes,
        isActive: c.isActive,
        updatedAt: publicConfig.updatedAt || '',
      }));
    if (list.length > 0) {
      queueMicrotask(() => {
        setCities(list);
        setCityId((prev) => prev || list[0].id);
        setPincode((prev) => prev || list[0].pincodes?.[0] || '581205');
      });
    }
  }, [publicConfig.cities, publicConfig.updatedAt]);

  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    void apiFetch('/api/v1/customer/addresses')
      .then(async (res) => {
        const data = (await res.json()) as { addresses?: SavedAddress[]; error?: string };
        if (!res.ok) throw new Error(data.error || 'Could not load saved addresses.');
        if (active) setAddresses(data.addresses || []);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load saved addresses.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authReady, user]);

  const openAddForm = () => {
    setEditingId(null);
    setLabel(isKn ? 'ಮನೆ' : 'Home');
    setRecipientName(user?.displayName || '');
    setPhone(user?.phone || '');
    setLine1('');
    setLandmark('');
    const defaultCity = cities[0];
    setCityId(defaultCity?.id || 'shiggaon');
    setPincode(defaultCity?.pincodes?.[0] || '581205');
    setDeliveryLocation(null);
    setIsDefault(addresses.length === 0);
    setError(null);
    setFormOpen(true);
  };

  const openEditForm = (addr: SavedAddress) => {
    setEditingId(addr.id);
    setLabel(addr.label);
    setRecipientName(addr.recipientName);
    setPhone(addr.phone);
    setCityId(addr.cityId);
    setLine1(addr.line1);
    setLandmark(addr.landmark || '');
    setPincode(addr.pincode);
    setDeliveryLocation(addr.deliveryLocation || null);
    setIsDefault(addr.isDefault);
    setError(null);
    setFormOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const endpoint = editingId
        ? `/api/v1/customer/addresses/${encodeURIComponent(editingId)}`
        : '/api/v1/customer/addresses';
      const method = editingId ? 'PUT' : 'POST';

      const res = await apiFetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label,
          recipientName,
          phone,
          line1,
          landmark,
          ...(deliveryLocation ? { deliveryLocation } : {}),
          pincode,
          cityId,
          isDefault,
        }),
      });
      const data = (await res.json()) as { address?: SavedAddress; error?: string };
      if (!res.ok || !data.address) {
        throw new Error(data.error || 'Could not save address.');
      }

      if (editingId) {
        setAddresses((prev) =>
          prev
            .map((a) =>
              a.id === editingId
                ? data.address!
                : data.address!.isDefault
                  ? { ...a, isDefault: false }
                  : a
            )
            .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
        );
        setNotice(isKn ? 'ವಿಳಾಸ ನವೀಕರಿಸಲಾಗಿದೆ.' : 'Address updated.');
      } else {
        setAddresses((prev) =>
          [
            ...(data.address!.isDefault ? prev.map((a) => ({ ...a, isDefault: false })) : prev),
            data.address!,
          ].sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
        );
        setNotice(isKn ? 'ಹೊಸ ವಿಳಾಸವನ್ನು ಉಳಿಸಲಾಗಿದೆ.' : 'New address saved.');
      }
      setFormOpen(false);
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save address.');
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefault = async (addressId: string) => {
    setBusyId(addressId);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/v1/customer/addresses/${encodeURIComponent(addressId)}`, {
        method: 'PATCH',
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not update default address.');
      setAddresses((prev) =>
        prev
          .map((a) => ({ ...a, isDefault: a.id === addressId }))
          .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
      );
      setNotice(isKn ? 'ಡೀಫಾಲ್ಟ್ ವಿಳಾಸ ನವೀಕರಿಸಲಾಗಿದೆ.' : 'Default delivery address updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update default address.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (addressId: string) => {
    setBusyId(addressId);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/v1/customer/addresses/${encodeURIComponent(addressId)}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not remove address.');
      setAddresses((prev) => prev.filter((a) => a.id !== addressId));
      setNotice(isKn ? 'ವಿಳಾಸವನ್ನು ತೆಗೆದುಹಾಕಲಾಗಿದೆ.' : 'Address deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove address.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {isKn
              ? 'ಚೆಕ್‌ಔಟ್‌ನಲ್ಲಿ ತ್ವರಿತವಾಗಿ ಆಯ್ಕೆ ಮಾಡಲು ನಿಮ್ಮ ಡೆಲಿವರಿ ವಿಳಾಸಗಳನ್ನು ನಿರ್ವಹಿಸಿ.'
              : 'Manage saved delivery addresses for faster checkout.'}
          </p>
        </div>

        {!formOpen && (
          <BrandButton type="button" leadingIcon={<Plus className="h-4 w-4" />} onClick={openAddForm}>
            {isKn ? 'ಹೊಸ ವಿಳಾಸ ಸೇರಿಸಿ' : 'Add New Address'}
          </BrandButton>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-semibold text-rose-800 dark:text-rose-300">
          {error}
        </p>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{notice}</span>
        </div>
      )}

      {formOpen && (
        <Surface className="p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300">
              {editingId
                ? isKn
                  ? 'ವಿಳಾಸ ತಿದ್ದುಪಡಿ ಮಾಡಿ'
                  : 'Edit Address'
                : isKn
                  ? 'ಹೊಸ ವಿಳಾಸ ಸೇರಿಸಿ'
                  : 'Add New Address'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
              }}
              aria-label="Close form"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                {isKn ? 'ವಿಳಾಸದ ಹೆಸರು' : 'Label (Home / Work)'}
              </label>
              <input
                required
                maxLength={40}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="hd-field w-full px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                {isKn ? 'ಸ್ವೀಕರಿಸುವವರ ಹೆಸರು' : 'Recipient Name'}
              </label>
              <input
                required
                maxLength={80}
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                className="hd-field w-full px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                {isKn ? '10-ಅಂಕಿಯ ಮೊಬೈಲ್' : '10-Digit Mobile'}
              </label>
              <input
                required
                type="tel"
                inputMode="numeric"
                pattern="[0-9]{10}"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                className="hd-field w-full px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                {isKn ? 'ನಗರ' : 'City'}
              </label>
              <BrandedSelectField
                value={cityId}
                onChange={(nextCity) => {
                  setCityId(nextCity);
                  const found = cities.find((c) => c.id === nextCity);
                  if (found?.pincodes?.[0]) setPincode(found.pincodes[0]);
                }}
                title={isKn ? 'ನಗರ ಆಯ್ಕೆಮಾಡಿ' : 'Select city'}
                options={
                  cities.length === 0
                    ? [{ value: 'shiggaon', label: isKn ? 'ಶಿಗ್ಗಾಂವ್' : 'Shiggaon' }]
                    : cities.map((city) => ({
                        value: city.id,
                        label: (isKn ? city.name?.kn : city.name?.en) || city.name?.en || city.id,
                      }))
                }
                searchable
                className="hd-field w-full px-3 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  {isKn ? 'ಮನೆ ಮತ್ತು ರಸ್ತೆ ವಿಳಾಸ' : 'House / Street Address'}
                </label>
                <button
                  type="button"
                  onClick={() => setMapOpen(true)}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#1E3A8A]/25 dark:border-blue-700/55 bg-blue-50/70 dark:bg-blue-950/40 px-3 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-100"
                >
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {deliveryLocation
                      ? `${isKn ? 'ಪಿನ್ ಬದಲಿಸಿ' : 'Edit Map Pin'} (${formatCoordinates(deliveryLocation)})`
                      : isKn
                        ? 'ನಕ್ಷೆಯಲ್ಲಿ ಪಿನ್ ಮಾಡಿ'
                        : 'Pin on Map'}
                  </span>
                </button>
              </div>
              <input
                required
                maxLength={200}
                value={line1}
                onChange={(e) => setLine1(e.target.value)}
                className="hd-field w-full px-3 text-base sm:text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                {isKn ? 'ಹತ್ತಿರದ ಗುರುತು (ಐಚ್ಛಿಕ)' : 'Landmark (Optional)'}
              </label>
              <input
                maxLength={120}
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                className="hd-field w-full px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                {isKn ? 'ಪಿನ್‌ಕೋಡ್' : '6-Digit Pincode'}
              </label>
              <input
                required
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={pincode}
                onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="hd-field w-full px-3 text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-[#1E3A8A] dark:text-blue-300"
              />
              {isKn ? 'ಡೀಫಾಲ್ಟ್ ಡೆಲಿವರಿ ವಿಳಾಸವಾಗಿ ಹೊಂದಿಸಿ' : 'Set as default delivery address'}
            </label>
            <div className="flex gap-2 sm:col-span-2">
              <BrandButton type="submit" disabled={saving} className="flex-1">
                {saving
                  ? isKn
                    ? 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...'
                    : 'Saving...'
                  : editingId
                    ? isKn
                      ? 'ವಿಳಾಸ ನವೀಕರಿಸಿ'
                      : 'Save Changes'
                    : isKn
                      ? 'ವಿಳಾಸ ಉಳಿಸಿ'
                      : 'Save Address'}
              </BrandButton>
              <BrandButton
                type="button"
                variant="quiet"
                onClick={() => {
                  setFormOpen(false);
                  setEditingId(null);
                }}
              >
                {isKn ? 'ರದ್ದು' : 'Cancel'}
              </BrandButton>
            </div>
          </form>
        </Surface>
      )}

      {loading ? (
        <HyloProfileSkeleton />
      ) : addresses.length === 0 ? (
        <Surface className="flex flex-col items-center p-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400">
            <MapPin className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-sm font-extrabold text-slate-900 dark:text-slate-100">
            {isKn ? 'ಇನ್ನೂ ಯಾವುದೇ ವಿಳಾಸಗಳನ್ನು ಉಳಿಸಿಲ್ಲ' : 'No saved addresses yet'}
          </h3>
          <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
            {isKn
              ? 'ಚೆಕ್‌ಔಟ್‌ನಲ್ಲಿ ವೇಗವಾಗಿ ಆರ್ಡರ್ ಮಾಡಲು ನಿಮ್ಮ ಮನೆ ಅಥವಾ ಅಂಗಡಿ ವಿಳಾಸವನ್ನು ಸೇರಿಸಿ.'
              : 'Add your home or delivery address for faster 1-tap checkout.'}
          </p>
          {!formOpen && (
            <BrandButton type="button" className="mt-4" onClick={openAddForm}>
              {isKn ? 'ಮೊದಲ ವಿಳಾಸ ಸೇರಿಸಿ' : 'Add Your First Address'}
            </BrandButton>
          )}
        </Surface>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {addresses.map((address) => (
            <Surface key={address.id} className="flex flex-col justify-between p-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="font-extrabold text-slate-900 dark:text-slate-100">{address.label}</h3>
                    {address.isDefault && (
                      <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200">
                        {isKn ? 'ಡೀಫಾಲ್ಟ್' : 'Default'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={isKn ? 'ವಿಳಾಸ ತಿದ್ದುಪಡಿ' : 'Edit address'}
                      disabled={busyId === address.id}
                      onClick={() => openEditForm(address)}
                      className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-[#1E3A8A] dark:hover:text-blue-300"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={isKn ? 'ವಿಳಾಸ ಅಳಿಸಿ' : 'Delete address'}
                      disabled={busyId === address.id}
                      onClick={() => setDeleteTarget(address)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-900/35 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="mt-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                  {address.recipientName} · {address.phone}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {address.line1}
                  {address.landmark ? `, ${address.landmark}` : ''} · {address.pincode}
                </p>
              </div>

              {!address.isDefault && (
                <button
                  type="button"
                  disabled={busyId === address.id}
                  onClick={() => void handleSetDefault(address.id)}
                  className="mt-3 self-start rounded-xl border border-[#1E3A8A]/20 dark:border-blue-700/50 bg-[#1E3A8A]/5 dark:bg-blue-500/10 px-3 py-1.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-[#1E3A8A]/10 dark:hover:bg-blue-500/20 disabled:opacity-50"
                >
                  {isKn ? 'ಡೀಫಾಲ್ಟ್ ಮಾಡಿ' : 'Set as default'}
                </button>
              )}
            </Surface>
          ))}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        busy={Boolean(deleteTarget && busyId === deleteTarget.id)}
        severity="danger"
        title={isKn ? 'ಉಳಿಸಿದ ವಿಳಾಸವನ್ನು ಅಳಿಸುವಿರಾ?' : `Delete "${deleteTarget?.label || ''}" address?`}
        entityName={deleteTarget ? `${deleteTarget.line1} • ${deleteTarget.pincode}` : undefined}
        description={
          isKn
            ? 'ಈ ವಿಳಾಸವನ್ನು ನಿಮ್ಮ ಉಳಿಸಿದ ಪಟ್ಟಿಯಿಂದ ಶಾಶ್ವತವಾಗಿ ತೆಗೆದುಹಾಕಲಾಗುತ್ತದೆ.'
            : 'This address will be permanently removed from your saved delivery locations.'
        }
        confirmLabel={isKn ? 'ವಿಳಾಸ ಅಳಿಸಿ' : 'Delete Address'}
        cancelLabel={isKn ? 'ರದ್ದುಮಾಡಿ' : 'Keep Address'}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await handleDelete(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />

      <DeliveryMapPickerModal
        open={mapOpen}
        locale={locale}
        addressQuery={line1}
        pincode={pincode}
        cityId={cityId}
        initialLocation={deliveryLocation}
        onClose={() => setMapOpen(false)}
        onSave={(loc, details) => {
          setDeliveryLocation(loc);
          if (details?.combinedAddressLine) setLine1(details.combinedAddressLine);
          if (details?.landmark) setLandmark(details.landmark);
          if (details?.pincode && /^\d{6}$/.test(details.pincode)) setPincode(details.pincode);
          if (details?.labelChip) setLabel(details.labelChip);
        }}
      />
    </div>
  );
}
