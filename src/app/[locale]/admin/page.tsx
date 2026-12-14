'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { CitiesManager } from '@/components/admin/CitiesManager';
import { CategoriesManager } from '@/components/admin/CategoriesManager';
import { MasterItemManager } from '@/components/admin/MasterItemManager';
import { StoreApprovalsManager } from '@/components/admin/StoreApprovalsManager';
import { PlansAndReferralsManager } from '@/components/admin/PlansAndReferralsManager';

type AdminTab = 'cities' | 'categories' | 'master' | 'stores' | 'growth';

export default function AdminDashboardPage() {
  const t = useTranslations('admin');
  const [tab, setTab] = useState<AdminTab>('cities');

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs sm:grid-cols-5">
        <button
          type="button"
          onClick={() => setTab('cities')}
          className={`rounded-xl py-2.5 text-xs font-bold transition ${
            tab === 'cities' ? 'bg-[#1E3A8A] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          {t('citiesTab')}
        </button>
        <button
          type="button"
          onClick={() => setTab('categories')}
          className={`rounded-xl py-2.5 text-xs font-bold transition ${
            tab === 'categories' ? 'bg-[#1E3A8A] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          {t('categoriesTab')}
        </button>
        <button
          type="button"
          onClick={() => setTab('master')}
          className={`rounded-xl py-2.5 text-xs font-bold transition ${
            tab === 'master' ? 'bg-[#1E3A8A] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Master Library
        </button>
        <button
          type="button"
          onClick={() => setTab('stores')}
          className={`rounded-xl py-2.5 text-xs font-bold transition ${
            tab === 'stores' ? 'bg-[#1E3A8A] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Stores & Approvals
        </button>
        <button
          type="button"
          onClick={() => setTab('growth')}
          className={`rounded-xl py-2.5 text-xs font-bold transition ${
            tab === 'growth' ? 'bg-[#1E3A8A] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Plans & Referrals
        </button>
      </div>

      {tab === 'cities' && <CitiesManager />}
      {tab === 'categories' && <CategoriesManager />}
      {tab === 'master' && <MasterItemManager />}
      {tab === 'stores' && <StoreApprovalsManager />}
      {tab === 'growth' && <PlansAndReferralsManager />}
    </div>
  );
}