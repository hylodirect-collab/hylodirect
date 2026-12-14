'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  User,
} from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { Store, ShoppingBag, Sparkles } from 'lucide-react';
import { clientAuth, clientDb } from '@/lib/firebase/client';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';

export default function LoginPage() {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const referrerUid = (searchParams.get('ref') || '').trim();

  const [selectedRole, setSelectedRole] = useState<'customer' | 'vendor'>('customer');
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const completeRoleAndReferral = async (user: User) => {
    const chosenRole = selectedRole;
    await setDoc(
      doc(clientDb, 'users', user.uid),
      {
        uid: user.uid,
        email: user.email ?? '',
        displayName: user.displayName ?? user.email?.split('@')[0] ?? 'User',
        role: chosenRole,
        approvalStatus: chosenRole === 'vendor' ? 'PENDING' : 'APPROVED',
        preferredLocale: locale,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    const idToken = await user.getIdToken();

    await fetch('/api/v1/auth/set-role', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ role: chosenRole }),
    });

    if (referrerUid && referrerUid !== user.uid) {
      await fetch('/api/v1/referrals/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ referrerUid, role: chosenRole }),
      }).catch(() => {});
    }

    const freshToken = await user.getIdTokenResult(true);
    const activeRole = (freshToken.claims.role as string) || chosenRole;

    if (activeRole === 'admin') {
      router.push(`/${locale}/admin`);
    } else if (activeRole === 'vendor') {
      router.push(`/${locale}/vendor/dashboard`);
    } else {
      router.push(`/${locale}`);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(clientAuth, provider);
      await completeRoleAndReferral(cred.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const cred = isSignUp
        ? await createUserWithEmailAndPassword(clientAuth, email.trim(), password)
        : await signInWithEmailAndPassword(clientAuth, email.trim(), password);
      await completeRoleAndReferral(cred.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-slate-50 px-4 py-6">
      <div className="mx-auto flex w-full max-w-md items-center justify-between">
        <div>
          <span className="text-xl font-extrabold tracking-tight text-[#1E3A8A]">
            Hylo<span className="text-[#F59E0B]">Direct</span>
          </span>
          <p className="text-xs font-medium text-slate-500">{t('brand.tagline')}</p>
        </div>
        <LanguageSwitcher />
      </div>

      <div className="mx-auto my-6 w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6">
          <h1 className="text-2xl font-extrabold text-[#1E3A8A]">{t('auth.title')}</h1>
          <p className="mt-1 text-sm text-slate-600">{t('auth.subtitle')}</p>
          {referrerUid && (
            <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#10B981]/15 px-3 py-1 text-xs font-bold text-[#10B981]">
              <Sparkles className="h-3.5 w-3.5" />
              Referral invite code applied
            </p>
          )}
        </div>

        <div className="mb-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setSelectedRole('customer')}
            className={`flex items-center justify-center gap-2 rounded-2xl border px-3 py-3 text-xs font-bold transition ${
              selectedRole === 'customer'
                ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white shadow-xs'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <ShoppingBag className="h-4 w-4" />
            {t('auth.roleCustomer')}
          </button>

          <button
            type="button"
            onClick={() => setSelectedRole('vendor')}
            className={`flex items-center justify-center gap-2 rounded-2xl border px-3 py-3 text-xs font-bold transition ${
              selectedRole === 'vendor'
                ? 'border-[#10B981] bg-[#10B981] text-white shadow-xs'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Store className="h-4 w-4" />
            {t('auth.roleVendor')}
          </button>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleGoogleLogin}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white py-3 text-sm font-bold text-slate-800 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
        >
          {t('auth.googleBtn')}
        </button>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="text-xs font-semibold text-slate-400">OR</span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        <form onSubmit={handleEmailAuth} className="space-y-3">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('auth.emailPlaceholder')}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
          />
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t('auth.passwordPlaceholder')}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
          />

          {error && (
            <p className="rounded-xl bg-red-50 p-2.5 text-xs font-semibold text-red-600">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#F59E0B] py-3 text-sm font-bold text-[#1E3A8A] shadow-xs transition hover:bg-[#F59E0B]/90 disabled:opacity-50"
          >
            {loading ? 'Please wait...' : isSignUp ? t('auth.signUpBtn') : t('auth.signInBtn')}
          </button>
        </form>

        <button
          type="button"
          onClick={() => setIsSignUp((prev) => !prev)}
          className="mt-4 w-full text-center text-xs font-semibold text-[#1E3A8A] hover:underline"
        >
          {isSignUp
            ? 'Already have an account? Sign In'
            : 'New to HyloDirect? Create Account'}
        </button>
      </div>

      <p className="text-center text-[11px] text-slate-400">
        HyloDirect Pilot - Shiggaon (581205)
      </p>
    </div>
  );
}