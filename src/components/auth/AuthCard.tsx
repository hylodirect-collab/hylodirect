'use client';

import { useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
} from 'firebase/auth';
import { clientAuth } from '@/lib/firebase/client';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';

export function AuthCard() {
  const t = useTranslations('auth');
  const locale = useLocale();
  const router = useRouter();

  const [isSignUp, setIsSignUp] = useState(false);
  const [role, setRole] = useState<'customer' | 'vendor'>('customer');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const syncRoleAndRedirect = async () => {
    const user = clientAuth.currentUser;
    if (!user) return;

    const token = await user.getIdToken();
    const res = await fetch('/api/v1/auth/set-role', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ requestedRole: role }),
    });

    const data = await res.json();
    await user.getIdToken(true);

    if (data.role === 'admin') router.push(`/${locale}/admin`);
    else if (data.role === 'vendor') router.push(`/${locale}/vendor/dashboard`);
    else router.push(`/${locale}`);
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(clientAuth, new GoogleAuthProvider());
      await syncRoleAndRedirect();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (isSignUp) {
        await createUserWithEmailAndPassword(clientAuth, email, password);
      } else {
        await signInWithEmailAndPassword(clientAuth, email, password);
      }
      await syncRoleAndRedirect();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#1E3A8A]">{t('title')}</h1>
          <p className="text-sm text-slate-600">{t('subtitle')}</p>
        </div>
        <LanguageSwitcher />
      </div>

      <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setRole('customer')}
          className={`rounded-lg py-2 text-xs font-semibold transition ${
            role === 'customer'
              ? 'bg-[#1E3A8A] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t('roleCustomer')}
        </button>
        <button
          type="button"
          onClick={() => setRole('vendor')}
          className={`rounded-lg py-2 text-xs font-semibold transition ${
            role === 'vendor'
              ? 'bg-[#10B981] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t('roleVendor')}
        </button>
      </div>

      <button
        type="button"
        disabled={loading}
        onClick={handleGoogleSignIn}
        className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
      >
        {t('googleBtn')}
      </button>

      <div className="my-4 flex items-center gap-3 text-xs text-slate-400">
        <div className="h-px flex-1 bg-slate-200" />
        <span>OR</span>
        <div className="h-px flex-1 bg-slate-200" />
      </div>

      <form onSubmit={handleEmailSubmit} className="space-y-3">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={t('emailPlaceholder')}
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
        />
        <input
          type="password"
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={t('passwordPlaceholder')}
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
        />

        {error && (
          <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-600">{error}</p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-[#F59E0B] py-2.5 text-sm font-bold text-[#1E3A8A] transition hover:bg-[#F59E0B]/90 disabled:opacity-50"
        >
          {isSignUp ? t('signUpBtn') : t('signInBtn')}
        </button>
      </form>

      <button
        type="button"
        onClick={() => setIsSignUp(!isSignUp)}
        className="mt-4 w-full text-center text-xs font-medium text-[#1E3A8A] hover:underline"
      >
        {isSignUp ? 'Already have an account? Sign In' : 'New to HyloDirect? Create Account'}
      </button>
    </div>
  );
}