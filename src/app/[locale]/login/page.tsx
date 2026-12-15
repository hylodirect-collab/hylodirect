'use client';

import { useState } from 'react';
import { useLocale } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  User,
} from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { Store, ShoppingBag, Sparkles, Info } from 'lucide-react';
import { clientAuth, clientDb } from '@/lib/firebase/client';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';

export default function LoginPage() {
  const locale = useLocale();
  const isKn = locale === 'kn';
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
          <p className="text-xs font-medium text-slate-500">
            {isKn
              ? '\u0CB8\u0CCD\u0CA5\u0CB3\u0CC0\u0CAF \u0CAE\u0CBE\u0CB0\u0CC1\u0C95\u0C9F\u0CCD\u0C9F\u0CC6 \u2022 \u0CA8\u0CC7\u0CB0\u0CB5\u0CBE\u0C97\u0CBF \u0CAE\u0CA8\u0CC6\u0C97\u0CC6'
              : 'Local Market Direct to Home'}
          </p>
        </div>
        <LanguageSwitcher />
      </div>

      <div className="mx-auto my-6 w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-5">
          <h1 className="text-xl font-extrabold text-[#1E3A8A]">
            {isKn
              ? '\u0CB9\u0CC8\u0CB2\u0CCB\u0CA1\u0CC8\u0CB0\u0CC6\u0C95\u0CCD\u0C9F\u0CCD\u200C\u0C97\u0CC6 \u0CB8\u0CCD\u0CB5\u0CBE\u0C97\u0CA4'
              : 'Welcome to HyloDirect'}
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            {isKn
              ? '\u0CAE\u0CCA\u0CA6\u0CB2\u0CC1 \u0C95\u0CC6\u0CB3\u0C97\u0CBF\u0CA8 2 \u0C86\u0CAF\u0CCD\u0C95\u0CC6\u0C97\u0CB3\u0CB2\u0CCD\u0CB2\u0CBF \u0C92\u0C82\u0CA6\u0CA8\u0CCD\u0CA8\u0CC1 \u0C86\u0CAF\u0CCD\u0C95\u0CC6 \u0CAE\u0CBE\u0CA1\u0CBF:'
              : 'First select how you are signing in:'}
          </p>
          {referrerUid && (
            <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#10B981]/15 px-3 py-1 text-xs font-bold text-[#10B981]">
              <Sparkles className="h-3.5 w-3.5" />
              {isKn ? '\u0C86\u0CB9\u0CCD\u0CB5\u0CBE\u0CA8 \u0C95\u0CCB\u0CA1\u0CCD \u0CB8\u0CC7\u0CB0\u0CBF\u0CB8\u0CB2\u0CBE\u0C97\u0CBF\u0CA6\u0CC6' : 'Referral invite applied'}
            </p>
          )}
        </div>

        <div className="mb-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setSelectedRole('customer')}
            className={`flex flex-col items-start rounded-2xl border p-3 text-left transition ${
              selectedRole === 'customer'
                ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white shadow-xs'
                : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
            }`}
          >
            <ShoppingBag className="mb-1.5 h-5 w-5" />
            <span className="text-xs font-extrabold">
              {isKn ? '\u0CA8\u0CBE\u0CA8\u0CC1 \u0C97\u0CCD\u0CB0\u0CBE\u0CB9\u0C95' : 'I am a Shopper'}
            </span>
            <span className="mt-1 text-[10px] leading-tight opacity-85">
              {isKn
                ? '\u0CAE\u0CA8\u0CC6\u0C97\u0CC6 \u0CA6\u0CC1\u0CA8\u0CB8\u0CC0 \u0C86\u0CB0\u0CCD\u0CA1\u0CB0\u0CCD \u0CAE\u0CBE\u0CA1\u0CB2\u0CC1'
                : 'Order daily groceries from local stores'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedRole('vendor')}
            className={`flex flex-col items-start rounded-2xl border p-3 text-left transition ${
              selectedRole === 'vendor'
                ? 'border-[#10B981] bg-[#10B981] text-white shadow-xs'
                : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
            }`}
          >
            <Store className="mb-1.5 h-5 w-5" />
            <span className="text-xs font-extrabold">
              {isKn ? '\u0CA8\u0CBE\u0CA8\u0CC1 \u0C85\u0C82\u0C97\u0CA1\u0CBF \u0CAE\u0CBE\u0CB2\u0CC0\u0C95' : 'Store Owner'}
            </span>
            <span className="mt-1 text-[10px] leading-tight opacity-85">
              {isKn
                ? '\u0CA8\u0CBF\u0CAE\u0CCD\u0CAE \u0C85\u0C82\u0C97\u0CA1\u0CBF \u0CB8\u0CC7\u0CB0\u0CBF\u0CB8\u0CBF \u0CAE\u0CBE\u0CB0\u0CBE\u0C9F \u0CAE\u0CBE\u0CA1\u0CB2\u0CC1'
                : 'List your store and sell to nearby shoppers'}
            </span>
          </button>
        </div>

        <div className="mb-2 rounded-xl bg-slate-50 p-2.5 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1 font-bold text-[#1E3A8A]">
            <Info className="h-3.5 w-3.5" />{' '}
            {isKn ? '\u0CB8\u0CC1\u0CB2\u0CAD \u0CB5\u0CBF\u0CA7\u0CBE\u0CA8:' : 'Quickest sign-in:'}
          </span>{' '}
          {isKn
            ? '\u0CAA\u0CBE\u0CB8\u0CCD\u200C\u0CB5\u0CB0\u0CCD\u0CA1\u0CCD \u0CA8\u0CC6\u0CA8\u0CAA\u0CBF\u0CA1\u0CC1\u0CB5 \u0C85\u0C97\u0CA4\u0CCD\u0CAF\u0CB5\u0CBF\u0CB2\u0CCD\u0CB2 \u2014 Google \u0CAC\u0C9F\u0CA8\u0CCD \u0C92\u0CA4\u0CCD\u0CA4\u0CBF \u0CAE\u0CC1\u0C82\u0CA6\u0CC1\u0CB5\u0CB0\u0CBF\u0CAF\u0CBF.'
            : 'No password needed - tap Google below to continue in one step.'}
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleGoogleLogin}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#1E3A8A]/20 bg-white py-3 text-sm font-extrabold text-[#1E3A8A] shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
        >
          {isKn
            ? 'Google \u0CAE\u0CC2\u0CB2\u0C95 \u0CAE\u0CC1\u0C82\u0CA6\u0CC1\u0CB5\u0CB0\u0CBF\u0CAF\u0CBF'
            : 'Continue with Google'}
        </button>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="text-[11px] font-semibold text-slate-400">
            {isKn ? '\u0C85\u0CA5\u0CB5\u0CBE' : 'OR'}
          </span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        <form onSubmit={handleEmailAuth} className="space-y-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              {isKn ? '\u0CA8\u0CBF\u0CAE\u0CCD\u0CAE \u0C87\u0CAE\u0CC7\u0CB2\u0CCD' : 'Email Address'}
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              {isKn
                ? '\u0CAA\u0CBE\u0CB8\u0CCD\u200C\u0CB5\u0CB0\u0CCD\u0CA1\u0CCD (\u0C95\u0CA8\u0CBF\u0CB7\u0CCD\u0CA0 6 \u0C85\u0C95\u0CCD\u0CB7\u0CB0)'
                : 'Password (min 6 characters)'}
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="******"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 p-2.5 text-xs font-semibold text-red-600">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#F59E0B] py-3 text-sm font-extrabold text-[#1E3A8A] shadow-xs transition hover:bg-[#F59E0B]/90 disabled:opacity-50"
          >
            {loading
              ? isKn
                ? '\u0CA6\u0CAF\u0CB5\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1 \u0C95\u0CBE\u0CAF\u0CBF\u0CB0\u0CBF...'
                : 'Please wait...'
              : isSignUp
              ? isKn
                ? '\u0CB9\u0CCA\u0CB8 \u0C96\u0CBE\u0CA4\u0CC6 \u0CA4\u0CC6\u0CB0\u0CC6\u0CAF\u0CBF\u0CB0\u0CBF'
                : 'Create Account'
              : isKn
              ? '\u0CB2\u0CBE\u0C97\u0CBF\u0CA8\u0CCD \u0C86\u0C97\u0CBF'
              : 'Sign In'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => setIsSignUp((prev) => !prev)}
          className="mt-4 w-full text-center text-xs font-bold text-[#1E3A8A] hover:underline"
        >
          {isSignUp
            ? isKn
              ? '\u0C88\u0C97\u0CBE\u0C97\u0CB2\u0CC7 \u0C96\u0CBE\u0CA4\u0CC6 \u0C87\u0CA6\u0CC6\u0CAF\u0CC7? \u0CB2\u0CBE\u0C97\u0CBF\u0CA8\u0CCD \u0C86\u0C97\u0CBF'
              : 'Already have an account? Sign In'
            : isKn
            ? '\u0CB9\u0CCA\u0CB8\u0CAC\u0CB0\u0CC7? \u0CB9\u0CCA\u0CB8 \u0C96\u0CBE\u0CA4\u0CC6 \u0CA4\u0CC6\u0CB0\u0CC6\u0CAF\u0CBF\u0CB0\u0CBF'
            : 'New to HyloDirect? Create Account'}
        </button>
      </div>

      <p className="text-center text-[11px] text-slate-400">
        {isKn
          ? '\u0CB9\u0CC8\u0CB2\u0CCB\u0CA1\u0CC8\u0CB0\u0CC6\u0C95\u0CCD\u0C9F\u0CCD \u0CB6\u0CBF\u0C97\u0CCD\u0C97\u0CBE\u0C82\u0CB5\u0CCD (581205)'
          : 'HyloDirect Pilot - Shiggaon (581205)'}
      </p>
    </div>
  );
}