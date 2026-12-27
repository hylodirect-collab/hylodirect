'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, LoaderCircle, Mail, Phone, User as UserIcon } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';

interface ProfilePayload {
  displayName?: string;
  email?: string;
  phone?: string;
  pincode?: string;
  defaultAddress?: string;
}

export function CustomerProfileEditor({ locale }: { locale: 'en' | 'kn' }) {
  const isKn = locale === 'kn';
  const { user } = useAuthSession();
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [pincode, setPincode] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void apiFetch('/api/v1/customer/profile', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as { profile?: ProfilePayload };
      })
      .then((json) => {
        if (!active || !json?.profile) return;
        setDisplayName(json.profile.displayName || '');
        setEmail(json.profile.email || '');
        setPhone(json.profile.phone || '');
        setPincode(json.profile.pincode || '');
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(null);

    const cleanName = displayName.replace(/\s+/g, ' ').trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      setError(
        isKn
          ? 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರನ್ನು ನಮೂದಿಸಿ (2–80 ಅಕ್ಷರಗಳು).'
          : 'Please enter your full name (2–80 characters).'
      );
      return;
    }

    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone && !/^\d{10}$/.test(cleanPhone)) {
      setError(
        isKn
          ? 'ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
          : 'Please enter a valid 10-digit mobile number.'
      );
      return;
    }

    const cleanPincode = pincode.trim();
    if (cleanPincode && !/^\d{6}$/.test(cleanPincode)) {
      setError(
        isKn
          ? 'ಮಾನ್ಯವಾದ 6-ಅಂಕಿಯ ಪಿನ್‌ಕೋಡ್ ನಮೂದಿಸಿ.'
          : 'Please enter a valid 6-digit pincode.'
      );
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, string> = { displayName: cleanName };
      if (cleanPhone) payload.phone = cleanPhone;
      if (cleanPincode) payload.pincode = cleanPincode;

      const res = await apiFetch('/api/v1/customer/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || (isKn ? 'ಪ್ರೊಫೈಲ್ ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.' : 'Could not update profile.'));
      }
      setSavedNotice(isKn ? 'ಪ್ರೊಫೈಲ್ ಯಶಸ್ವಿಯಾಗಿ ಉಳಿಸಲಾಗಿದೆ.' : 'Profile updated successfully.');
    } catch (saveErr) {
      setError(
        saveErr instanceof Error
          ? saveErr.message
          : isKn
            ? 'ಪ್ರೊಫೈಲ್ ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
            : 'Could not update profile.'
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 animate-pulse">
        <div className="h-4 w-32 rounded bg-slate-200 dark:bg-slate-700" />
        <div className="h-11 w-full rounded-xl bg-slate-100 dark:bg-slate-800" />
        <div className="h-11 w-full rounded-xl bg-slate-100 dark:bg-slate-800" />
        <div className="h-11 w-full rounded-xl bg-slate-100 dark:bg-slate-800" />
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => void handleSave(e)}
      className="space-y-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs sm:p-5"
    >
      <div>
        <h2 className="text-sm font-extrabold text-slate-950 dark:text-slate-50">
          {isKn ? 'ಮೂಲ ಖಾತೆ ವಿವರಗಳು' : 'Basic Account Details'}
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {isKn
            ? 'ನಿಮ್ಮ ಹೆಸರು, ಸಂಪರ್ಕ ಸಂಖ್ಯೆ ಮತ್ತು ಪಿನ್‌ಕೋಡ್ ನವೀಕರಿಸಿ.'
            : 'Update your display name, contact phone, and town pincode.'}
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-800 dark:text-rose-300">
          {error}
        </p>
      )}
      {savedNotice && (
        <p role="status" className="flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{savedNotice}</span>
        </p>
      )}

      <div className="space-y-1.5">
        <label htmlFor="profile-display-name" className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
          <UserIcon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <span>{isKn ? 'ಪೂರ್ಣ ಹೆಸರು' : 'Full Name'}</span>
        </label>
        <input
          id="profile-display-name"
          type="text"
          required
          minLength={2}
          maxLength={80}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          className="min-h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="profile-email" className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
          <Mail className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <span>{isKn ? 'ಇಮೇಲ್ (ಬದಲಾಯಿಸಲಾಗದು)' : 'Email (read-only)'}</span>
        </label>
        <input
          id="profile-email"
          type="email"
          readOnly
          disabled
          value={email}
          className="min-h-11 w-full cursor-not-allowed rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 px-3.5 text-sm text-slate-500 dark:text-slate-400"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="profile-phone" className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
            <Phone className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>{isKn ? 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ (10 ಅಂಕಿ)' : 'Mobile Number (10 digits)'}</span>
          </label>
          <input
            id="profile-phone"
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
            placeholder="98XXXXXXXX"
            className="min-h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none tabular-nums"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="profile-pincode" className="text-xs font-bold text-slate-700 dark:text-slate-300">
            {isKn ? 'ಪಿನ್‌ಕೋಡ್ (ಐಚ್ಛಿಕ)' : 'Pincode (optional)'}
          </label>
          <input
            id="profile-pincode"
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={pincode}
            onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="581205"
            className="min-h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none tabular-nums"
          />
        </div>
      </div>

      <div className="flex justify-end pt-1">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-5 text-sm font-extrabold text-white transition hover:bg-[#162C6B] disabled:opacity-60"
        >
          {saving && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
          <span>{saving ? (isKn ? 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...' : 'Saving...') : isKn ? 'ಬದಲಾವಣೆಗಳನ್ನು ಉಳಿಸಿ' : 'Save Changes'}</span>
        </button>
      </div>
    </form>
  );
}
