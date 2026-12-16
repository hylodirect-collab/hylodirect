'use client';

import { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  Package,
  Plus,
  Search,
  Trash2,
  CheckCircle2,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react';
import { clientAuth, clientDb } from '@/lib/firebase/client';
import { MasterItem, StoreProfile } from '@/types/catalog';
import { StoreItem } from '@/types/inventory';

interface Props {
  store: StoreProfile;
}

export function VendorInventoryManager({ store }: Props) {
  const [masterItems, setMasterItems] = useState<MasterItem[]>([]);
  const [storeItems, setStoreItems] = useState<StoreItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  const [draftMrp, setDraftMrp] = useState<Record<string, string>>({});
  const [draftPrice, setDraftPrice] = useState<Record<string, string>>({});

  const revalidateStoreCatalog = async () => {
    const token = await clientAuth.currentUser?.getIdToken();
    if (!token) throw new Error('Sign in again to refresh your store catalog.');
    const response = await fetch('/api/v1/cache/revalidate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ cityId: store.cityId }),
    });
    if (!response.ok) {
      const result = (await response.json()) as { error?: string };
      throw new Error(result.error || 'Could not refresh the public store catalog.');
    }
  };

  const fetchAll = async () => {
    const [masterSnap, storeItemsSnap] = await Promise.all([
      getDocs(collection(clientDb, 'master_items')),
      getDocs(query(collection(clientDb, 'store_items'), where('storeId', '==', store.id))),
    ]);

    const masters = masterSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as MasterItem))
        .filter((m) => m.isActive !== false)
        .sort((a, b) => {
          if (a.source === 'curated-ka' && b.source !== 'curated-ka') return -1;
          if (b.source === 'curated-ka' && a.source !== 'curated-ka') return 1;
          return (a.name?.en || '').localeCompare(b.name?.en || '');
        });

    const initialMrp: Record<string, string> = {};
    const initialPrice: Record<string, string> = {};
    for (const m of masters) {
      if (m.suggestedMrp && m.suggestedMrp > 0) {
        initialMrp[m.id] = String(m.suggestedMrp);
      }
      if (m.suggestedSellingPrice && m.suggestedSellingPrice > 0) {
        initialPrice[m.id] = String(m.suggestedSellingPrice);
      } else if (m.suggestedMrp && m.suggestedMrp > 0) {
        initialPrice[m.id] = String(m.suggestedMrp);
      }
    }

    const mine = storeItemsSnap.docs
      .map((d) => ({ id: d.id, ...d.data() } as StoreItem))
      .sort((a, b) => (a.name?.en || '').localeCompare(b.name?.en || ''));
    return { masters, mine, initialMrp, initialPrice };
  };

  const applyFetchedData = (data: Awaited<ReturnType<typeof fetchAll>>) => {
    const { masters, mine, initialMrp, initialPrice } = data;
    setErrorMsg(null);
    setMasterItems(masters);
    setDraftMrp((prev) => ({ ...initialMrp, ...prev }));
    setDraftPrice((prev) => ({ ...initialPrice, ...prev }));
    setStoreItems(mine);
  };

  const loadAll = async () => {
    try {
      const data = await fetchAll();
      applyFetchedData(data);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not load store inventory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    void fetchAll()
      .then((data) => {
        if (active) applyFetchedData(data);
      })
      .catch((error: unknown) => {
        if (active) setErrorMsg(error instanceof Error ? error.message : 'Could not load store inventory.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.id]);

  const addedMasterIds = new Set(storeItems.map((si) => si.masterItemId));

  const handleOneTapAdd = async (master: MasterItem) => {
    const maxItemsCap = Number(store.snapshotLimits?.maxItems || 350);
    if (storeItems.length >= maxItemsCap) {
      setToast(`Shelf limit reached (${maxItemsCap} items). Upgrade your plan under Plan & Referrals.`);
      return;
    }
    const selling = Number(draftPrice[master.id] ?? master.suggestedSellingPrice ?? master.suggestedMrp);
    const mrp = Number(draftMrp[master.id] ?? master.suggestedMrp) || selling;

    if (!selling || selling <= 0) {
      setToast('Enter a valid Selling Price (INR) before adding.');
      return;
    }

    setAddingId(master.id);
    setToast(null);
    setErrorMsg(null);
    try {
      const storeItemId = `${store.id}_${master.id}`;
      await setDoc(
        doc(clientDb, 'store_items', storeItemId),
        {
          storeId: store.id,
          ownerUid: store.ownerUid,
          cityId: store.cityId,
          masterItemId: master.id,
          categoryId: master.categoryId,
          name: master.name,
          unit: master.unit,
          ...(master.variantGroupId ? { variantGroupId: master.variantGroupId } : {}),
          ...(master.variantLabel ? { variantLabel: master.variantLabel } : {}),
          imageUrl: master.imageUrl || '',
          searchTokens: master.searchTokens || [],
          mrp: Math.max(mrp, selling),
          sellingPrice: selling,
          isAvailable: true,
          searchBoostWeight: store.searchBoostWeight || 1,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      await revalidateStoreCatalog();
      setToast(`Added "${master.name.en}" at INR ${selling} to your live shop shelf!`);
      await loadAll();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not add this product.');
    } finally {
      setAddingId(null);
    }
  };

  const toggleItemStock = async (item: StoreItem) => {
    const nextAvail = !item.isAvailable;
    setBusyItemId(item.id);
    setErrorMsg(null);
    try {
      await setDoc(
        doc(clientDb, 'store_items', item.id),
        { isAvailable: nextAvail, updatedAt: new Date().toISOString() },
        { merge: true }
      );
      await revalidateStoreCatalog();
      setStoreItems((prev) =>
        prev.map((si) => (si.id === item.id ? { ...si, isAvailable: nextAvail } : si))
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not update stock status.');
    } finally {
      setBusyItemId(null);
    }
  };

  const removeStoreItem = async (id: string) => {
    if (!window.confirm('Remove this product from your store shelf?')) return;
    setBusyItemId(id);
    setErrorMsg(null);
    try {
      await deleteDoc(doc(clientDb, 'store_items', id));
      await revalidateStoreCatalog();
      setStoreItems((prev) => prev.filter((si) => si.id !== id));
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not remove this product.');
    } finally {
      setBusyItemId(null);
    }
  };

  const filteredMasters = masterItems
    .filter((m) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        m.name?.en?.toLowerCase().includes(q) ||
        m.name?.kn?.toLowerCase().includes(q) ||
        m.searchTokens?.some((t) => t.includes(q))
      );
    })
    .slice(0, 60);

  if (loading) {
    return <p className="text-sm text-slate-500">Loading Master Library & your shop shelf...</p>;
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 p-3 text-xs font-semibold text-[#10B981]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {toast}
        </div>
      )}
      {errorMsg && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-800">
          {errorMsg}
        </p>
      )}

      {/* Current Live Shop Shelf */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="text-base font-bold text-[#1E3A8A]">
            Your Live Store Shelf ({storeItems.length} items)
          </h2>
          <p className="text-xs text-slate-600">
            Toggle items out of stock anytime when a shelf runs dry.
          </p>
        </div>

        {storeItems.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
            Your shelf is empty. Pick items from the Master Library below to list them in 1 tap.
          </p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {storeItems.map((item) => (
              <div
                key={item.id}
                className={`flex items-center justify-between gap-2 rounded-xl border p-3 ${
                  item.isAvailable
                    ? 'border-slate-200 bg-white'
                    : 'border-slate-200 bg-slate-50 opacity-70'
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-900">
                    {item.name?.en}{' '}
                    <span className="font-normal text-slate-500">({item.variantLabel?.en || item.unit})</span>
                  </p>
                  <p className="truncate text-xs text-slate-600">{item.name?.kn}</p>
                  <p className="mt-1 text-xs font-bold text-[#1E3A8A]">
                    INR {item.sellingPrice}
                    {item.mrp > item.sellingPrice && (
                      <span className="ml-1.5 font-normal text-slate-400 line-through">
                        INR {item.mrp}
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyItemId === item.id}
                    onClick={() => toggleItemStock(item)}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                      item.isAvailable
                        ? 'bg-[#10B981]/15 text-[#10B981]'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {item.isAvailable ? (
                      <>
                        <ToggleRight className="h-3.5 w-3.5" /> In Stock
                      </>
                    ) : (
                      <>
                        <ToggleLeft className="h-3.5 w-3.5" /> Out
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={busyItemId === item.id}
                    onClick={() => removeStoreItem(item.id)}
                    aria-label="Remove item"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* One-Tap Add from Master Item Library */}
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Package className="h-5 w-5 text-[#F59E0B]" />
            <div>
              <h2 className="text-base font-bold text-[#1E3A8A]">
                One-Tap Add from Master Library ({masterItems.length} SKUs available)
              </h2>
              <p className="text-xs text-slate-600">
                Reference market prices are pre-filled - adjust if needed and tap Add.
              </p>
            </div>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Toor Dal, Nandini, togari, oil..."
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-xs"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {filteredMasters.map((master) => {
            const alreadyAdded = addedMasterIds.has(master.id);
            return (
              <div
                key={master.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
              >
                <div className="flex items-center gap-3">
                  {master.imageUrl ? (
                    <img
                      src={master.imageUrl}
                      alt={master.name?.en}
                      className="h-12 w-12 shrink-0 rounded-lg border border-slate-100 object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[11px] font-bold text-slate-500">
                      {master.unit}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900">
                      {master.name?.en}{' '}
                      <span className="font-normal text-slate-500">({master.variantLabel?.en || master.unit})</span>
                    </p>
                    <p className="truncate text-xs text-slate-600">{master.name?.kn}</p>
                    {master.suggestedMrp ? (
                      <p className="mt-0.5 text-[10px] font-medium text-slate-500">
                        Ref MRP: INR {master.suggestedMrp}
                      </p>
                    ) : null}
                  </div>
                </div>

                {alreadyAdded ? (
                  <span className="inline-flex items-center justify-center rounded-lg bg-[#10B981]/10 py-1.5 text-xs font-bold text-[#10B981]">
                    Already on Your Shelf
                  </span>
                ) : (
                  <div className="flex items-center gap-2">
                    <div className="w-20">
                      <span className="block text-[9px] font-semibold text-slate-400">MRP</span>
                      <input
                        type="number"
                        min={1}
                        placeholder="MRP"
                        value={draftMrp[master.id] || ''}
                        onChange={(e) =>
                          setDraftMrp((prev) => ({ ...prev, [master.id]: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs"
                      />
                    </div>
                    <div className="w-24">
                      <span className="block text-[9px] font-semibold text-slate-400">Your Price</span>
                      <input
                        type="number"
                        min={1}
                        placeholder="Price *"
                        value={draftPrice[master.id] || ''}
                        onChange={(e) =>
                          setDraftPrice((prev) => ({ ...prev, [master.id]: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs font-bold text-[#1E3A8A]"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={addingId === master.id}
                      onClick={() => handleOneTapAdd(master)}
                      className="mt-3.5 inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#F59E0B] py-1.5 text-xs font-bold text-[#1E3A8A] hover:bg-[#F59E0B]/90 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}