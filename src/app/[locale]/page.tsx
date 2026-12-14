'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { collection, getDocs } from 'firebase/firestore';
import {
  MapPin,
  Search,
  Store,
  Truck,
  ShoppingBag,
  Clock,
  ArrowRight,
  RefreshCw,
  ReceiptText,
  LogOut,
  LayoutDashboard,
} from 'lucide-react';
import { clientAuth, clientDb } from '@/lib/firebase/client';
import {
  createBilingualSearchIndex,
  fetchCityCatalogWithIndexedDB,
  searchCatalogWithPlanBoost,
} from '@/lib/search/cityCatalogSearch';
import { CityConfig } from '@/types/admin';
import { CityCatalogBundle } from '@/types/inventory';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';

export default function CustomerMarketHomePage() {
  const locale = useLocale() as 'en' | 'kn';

  const [user, setUser] = useState<User | null>(null);
  const [userRole, setUserRole] = useState<string>('customer');
  const [authReady, setAuthReady] = useState(false);

  const [cities, setCities] = useState<CityConfig[]>([]);
  const [selectedCityId, setSelectedCityId] = useState('shiggaon');
  const [bundle, setBundle] = useState<CityCatalogBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [queryText, setQueryText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  useEffect(() => {
    const unsub = onAuthStateChanged(clientAuth, async (u) => {
      setUser(u);
      if (u) {
        const tokenRes = await u.getIdTokenResult();
        setUserRole((tokenRes.claims.role as string) || 'customer');
      } else {
        setUserRole('customer');
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    getDocs(collection(clientDb, 'cities')).then((snap) => {
      const active = snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as CityConfig))
        .filter((c) => c.isActive);
      setCities(active);
      if (active.length > 0 && !active.some((c) => c.id === 'shiggaon')) {
        setSelectedCityId(active[0].id);
      }
    });
  }, []);

  const loadCatalog = async (cityId: string, force = false) => {
    setLoading(true);
    try {
      const data = await fetchCityCatalogWithIndexedDB(cityId, force);
      setBundle(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCatalog(selectedCityId);
  }, [selectedCityId]);

  const searchIndex = useMemo(() => {
    if (!bundle) return null;
    return createBilingualSearchIndex(bundle.items);
  }, [bundle]);

  const searchHits = useMemo(() => {
    if (!searchIndex || !queryText.trim()) return [];
    return searchCatalogWithPlanBoost(searchIndex, queryText);
  }, [searchIndex, queryText]);

  const filteredStores = useMemo(() => {
    if (!bundle) return [];
    if (selectedCategory === 'all') return bundle.stores;
    const storeIdsWithCategory = new Set(
      bundle.items.filter((i) => i.categoryId === selectedCategory).map((i) => i.storeId)
    );
    return bundle.stores.filter((s) => storeIdsWithCategory.has(s.id));
  }, [bundle, selectedCategory]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div>
              <span className="text-lg font-extrabold tracking-tight text-[#1E3A8A]">
                Hylo<span className="text-[#F59E0B]">Direct</span>
              </span>
              <p className="text-[11px] font-medium text-slate-500">
                {locale === 'kn'
                  ? '\u0CB8\u0CCD\u0CA5\u0CB3\u0CC0\u0CAF \u0CAE\u0CBE\u0CB0\u0CC1\u0C95\u0C9F\u0CCD\u0C9F\u0CC6 \u2022 \u0CA8\u0CC7\u0CB0\u0CB5\u0CBE\u0C97\u0CBF \u0CAE\u0CA8\u0CC6\u0C97\u0CC6'
                  : 'Local Market - Direct to Home'}
              </p>
            </div>

            <div className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1">
              <MapPin className="h-3.5 w-3.5 text-[#10B981]" />
              <select
                aria-label="Select town"
                value={selectedCityId}
                onChange={(e) => setSelectedCityId(e.target.value)}
                className="bg-transparent text-xs font-bold text-[#1E3A8A] focus:outline-none"
              >
                {cities.length === 0 && <option value="shiggaon">Shiggaon (581205)</option>}
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {locale === 'kn' ? c.name?.kn : c.name?.en} ({c.pincodes?.[0] || ''})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadCatalog(selectedCityId, true)}
              title="Refresh live store prices"
              className="rounded-full border border-slate-200 p-2 text-slate-500 hover:bg-slate-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <LanguageSwitcher />

            {authReady && user ? (
              <>
                <Link
                  href={`/${locale}/orders`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#10B981] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#10B981]/90"
                >
                  <ReceiptText className="h-3.5 w-3.5" />
                  {locale === 'kn' ? '\u0CA8\u0CA8\u0CCD\u0CA8 \u0C86\u0CB0\u0CCD\u0CA1\u0CB0\u0CCD\u200C\u0C97\u0CB3\u0CC1' : 'My Orders'}
                </Link>

                {(userRole === 'vendor' || userRole === 'admin') && (
                  <Link
                    href={userRole === 'admin' ? `/${locale}/admin` : `/${locale}/vendor/dashboard`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#1E3A8A] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#1E3A8A]/90"
                  >
                    <LayoutDashboard className="h-3.5 w-3.5" />
                    {userRole === 'admin' ? 'Admin' : 'Store Dashboard'}
                  </Link>
                )}

                <button
                  type="button"
                  onClick={() => signOut(clientAuth)}
                  title={user.email || 'Sign Out'}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </>
            ) : (
              <Link
                href={`/${locale}/login`}
                className="rounded-full bg-[#1E3A8A] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#1E3A8A]/90"
              >
                {locale === 'kn' ? '\u0CB2\u0CBE\u0C97\u0CBF\u0CA8\u0CCD' : 'Sign In'}
              </Link>
            )}
          </div>
        </div>

        <div className="mx-auto max-w-5xl px-4 pb-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
            <input
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={
                locale === 'kn'
                  ? '\u0CB9\u0CC1\u0CA1\u0CC1\u0C95\u0CBF: Toor Dal, \u0CA4\u0CCA\u0C97\u0CB0\u0CBF \u0CAC\u0CC7\u0CB3\u0CC6, \u0CB9\u0CBE\u0CB2\u0CC1, oil...'
                  : 'Search items across Shiggaon stores (e.g. Toor Dal, togari bele, milk, oil)...'
              }
              className="w-full rounded-2xl border border-slate-300 bg-slate-50 py-2.5 pr-4 pl-10 text-sm focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
        {queryText.trim().length > 0 && (
          <section className="space-y-3 rounded-2xl border border-[#1E3A8A]/20 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#1E3A8A]">
                Matching Items Across Local Stores ({searchHits.length})
              </h2>
              <button
                type="button"
                onClick={() => setQueryText('')}
                className="text-xs font-semibold text-slate-500 hover:underline"
              >
                Clear search
              </button>
            </div>

            {searchHits.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">
                No matching items found in active stores yet.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {searchHits.map((hit) => (
                  <Link
                    key={hit.id}
                    href={`/${locale}/store/${hit.storeId}`}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 p-3 transition hover:border-[#F59E0B] hover:shadow-xs"
                  >
                    <div className="flex items-start gap-3">
                      {hit.imageUrl ? (
                        <img
                          src={hit.imageUrl}
                          alt={hit.nameEn}
                          className="h-14 w-14 rounded-lg border border-slate-100 object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[11px] font-bold text-slate-500">
                          {hit.unit}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {locale === 'kn' ? hit.nameKn : hit.nameEn}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {locale === 'kn' ? hit.nameEn : hit.nameKn} - {hit.unit}
                        </p>
                        <p className="mt-1 text-sm font-extrabold text-[#1E3A8A]">
                          INR {hit.sellingPrice}
                          {hit.mrp > hit.sellingPrice && (
                            <span className="ml-1.5 text-xs font-normal text-slate-400 line-through">
                              INR {hit.mrp}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px]">
                      <span className="truncate font-semibold text-slate-700">
                        {locale === 'kn' ? hit.storeNameKn : hit.storeNameEn}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 font-bold ${
                          hit.storeIsOpen
                            ? 'bg-[#10B981]/15 text-[#10B981]'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {hit.storeIsOpen ? 'OPEN' : 'CLOSED'}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}

        {bundle && bundle.categories.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                selectedCategory === 'all'
                  ? 'bg-[#1E3A8A] text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              All Stores ({bundle.stores.length})
            </button>
            {bundle.categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                  selectedCategory === cat.id
                    ? 'bg-[#1E3A8A] text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {locale === 'kn' ? cat.name?.kn : cat.name?.en}
              </button>
            ))}
          </div>
        )}

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#1E3A8A]">
              {locale === 'kn'
                ? '\u0CA8\u0CAE\u0CCD\u0CAE \u0CB6\u0CBF\u0C97\u0CCD\u0C97\u0CBE\u0C82\u0CB5\u0CCD \u0C85\u0C82\u0C97\u0CA1\u0CBF\u0C97\u0CB3\u0CC1 (Local Stores)'
                : 'Trusted Neighborhood Stores'}
            </h2>
            <span className="text-xs text-slate-500">{filteredStores.length} stores</span>
          </div>

          {loading ? (
            <p className="text-sm text-slate-500">Loading neighborhood stores...</p>
          ) : filteredStores.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              No approved stores in this town yet. Approve a store in <code className="text-xs">/en/admin</code> first.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {filteredStores.map((store) => (
                <Link
                  key={store.id}
                  href={`/${locale}/store/${store.id}`}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-[#F59E0B]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A]/10 text-[#1E3A8A]">
                          <Store className="h-5 w-5" />
                        </div>
                        <div>
                          <h3 className="text-base font-bold text-slate-900 group-hover:text-[#1E3A8A]">
                            {locale === 'kn' ? store.name.kn : store.name.en}
                          </h3>
                          <p className="text-xs text-slate-500">
                            {locale === 'kn' ? store.name.en : store.name.kn}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          store.isOpen
                            ? 'bg-[#10B981]/15 text-[#10B981]'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {store.isOpen ? 'OPEN' : 'CLOSED'}
                      </span>
                    </div>

                    <p className="mt-2.5 text-xs text-slate-600">
                      {store.addressLine}
                      {store.landmark ? ` - Near ${store.landmark}` : ''}
                    </p>

                    {!store.isOpen && store.closedNote && (
                      <p className="mt-1.5 rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-medium text-red-700">
                        {store.closedNote}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                      {store.hasOwnDelivery ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#1E3A8A]/10 px-2.5 py-0.5 text-[#1E3A8A]">
                          <Truck className="h-3 w-3" />
                          Store Delivery INR {store.deliveryFee}
                          {store.freeDeliveryMinCart > 0
                            ? ` (Free >= INR ${store.freeDeliveryMinCart})`
                            : ''}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#F59E0B]/20 px-2.5 py-0.5 text-[#1E3A8A]">
                          <Truck className="h-3 w-3" />
                          HyloDirect Delivery INR {bundle?.systemDeliveryFee ?? 25}
                        </span>
                      )}

                      <span className="inline-flex items-center gap-1 rounded-full bg-[#10B981]/15 px-2.5 py-0.5 text-[#10B981]">
                        <ShoppingBag className="h-3 w-3" />
                        Self-Pickup ({store.pickupPrepMinutes}m)
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        Min Order: INR {store.minOrderValue}
                      </span>
                      <span className="inline-flex items-center gap-1 font-bold text-[#1E3A8A]">
                        Browse Shop <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}