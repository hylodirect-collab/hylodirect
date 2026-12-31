'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Archive, Check, Database, Flag, ImagePlus, Loader2, Megaphone, Pencil, Pin, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { AdminFitnessApprovalsPanel } from '@/components/admin/AdminFitnessApprovalsPanel';
import { AdminFunctionHallsPanel } from '@/components/admin/AdminFunctionHallsPanel';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { StatusPill } from '@/components/common/BrandUI';
import { apiFetch } from '@/lib/api/client';
import { NOTICE_CATEGORY_STYLES, type NoticeCategory } from '@/lib/design-config';
import { uploadTownHubPhoto } from '@/lib/town-hub/compress-image';
import type { PublicTownListing, TownListingImage, TownPinRequest } from '@/lib/town-hub/types';
import { formatInrAmount, VALID_NOTICE_CATEGORIES } from '@/lib/town-hub/validation';

export function AdminTownUpdatesManager() {
  const tSeed = useTranslations('townHubSeed');
  const { config } = usePublicConfig();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cities = Object.values(config.cities || {});

  const [selectedTownId, setSelectedTownId] = useState<string>('');
  const [adminView, setAdminView] = useState<'town_hub' | 'gyms' | 'halls'>('town_hub');
  const [items, setItems] = useState<PublicTownListing[]>([]);
  const [flaggedItems, setFlaggedItems] = useState<PublicTownListing[]>([]);
  const [pendingAlerts, setPendingAlerts] = useState<PublicTownListing[]>([]);
  const [activeAlerts, setActiveAlerts] = useState<PublicTownListing[]>([]);
  const [alertBusyId, setAlertBusyId] = useState<string | null>(null);
  const [confirmClearAlertId, setConfirmClearAlertId] = useState<string | null>(null);
  const [pinRequests, setPinRequests] = useState<TownPinRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState<NoticeCategory>('Power');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [windowText, setWindowText] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [partnerName, setPartnerName] = useState('');
  const [partnerNote, setPartnerNote] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [image, setImage] = useState<TownListingImage | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [noticeSheetOpen, setNoticeSheetOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [clearingSeed, setClearingSeed] = useState(false);
  const [clearSheetOpen, setClearSheetOpen] = useState(false);
  const [seedFeedback, setSeedFeedback] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedTownId && cities.length > 0) {
      queueMicrotask(() => setSelectedTownId(cities[0].id));
    }
  }, [cities, selectedTownId]);

  const loadUpdates = useCallback(async (townId: string) => {
    if (!townId) return;
    setLoading(true);
    try {
      const [updatesRes, flaggedRes, alertsRes, activeAlertsRes, pinRes] = await Promise.all([
        apiFetch(
          `/api/v1/town-hub/listings?townId=${encodeURIComponent(townId)}&type=update&includeAll=1&limit=15`,
          { cache: 'no-store' }
        ),
        apiFetch(
          `/api/v1/town-hub/listings?townId=${encodeURIComponent(townId)}&flagged=1`,
          { cache: 'no-store' }
        ),
        apiFetch(
          `/api/v1/town-hub/listings?townId=${encodeURIComponent(townId)}&pendingAlerts=1`,
          { cache: 'no-store' }
        ),
        apiFetch(
          `/api/v1/town-hub/listings?townId=${encodeURIComponent(townId)}&activeAlerts=1`,
          { cache: 'no-store' }
        ),
        apiFetch(
          `/api/v1/town-hub/listings?townId=${encodeURIComponent(townId)}&pinRequests=1`,
          { cache: 'no-store' }
        ),
      ]);
      if (updatesRes.ok) {
        const json = (await updatesRes.json()) as { items?: PublicTownListing[] };
        setItems(Array.isArray(json.items) ? json.items : []);
      }
      if (flaggedRes.ok) {
        const json = (await flaggedRes.json()) as { items?: PublicTownListing[] };
        setFlaggedItems(Array.isArray(json.items) ? json.items : []);
      }
      if (alertsRes.ok) {
        const json = (await alertsRes.json()) as { items?: PublicTownListing[] };
        setPendingAlerts(Array.isArray(json.items) ? json.items : []);
      }
      if (activeAlertsRes.ok) {
        const json = (await activeAlertsRes.json()) as { items?: PublicTownListing[] };
        setActiveAlerts(Array.isArray(json.items) ? json.items : []);
      }
      if (pinRes.ok) {
        const json = (await pinRes.json()) as { items?: TownPinRequest[] };
        setPinRequests(Array.isArray(json.items) ? json.items : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedTownId) return;
    let active = true;
    queueMicrotask(() => {
      if (active) void loadUpdates(selectedTownId);
    });
    return () => {
      active = false;
    };
  }, [selectedTownId, loadUpdates]);

  const resetForm = () => {
    setEditingId(null);
    setCategory('Power');
    setTitle('');
    setBody('');
    setWindowText('');
    setSourceLabel('');
    setPartnerName('');
    setPartnerNote('');
    setIsPinned(false);
    setImage(null);
  };

  const handleUpload = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    setMsg(null);
    try {
      const uploaded = await uploadTownHubPhoto(
        file,
        'hylodirect/town-hub/updates',
        title || 'Town notice'
      );
      setImage(uploaded);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTownId) return;
    const townObj = config.cities?.[selectedTownId];
    const townName = townObj?.name?.en || selectedTownId;
    setSaving(true);
    setMsg(null);
    try {
      const payload = {
        type: 'update',
        townId: selectedTownId,
        townName,
        category,
        title: title.trim(),
        body: body.trim(),
        windowText: windowText.trim(),
        sourceLabel: sourceLabel.trim(),
        isPinned,
        partnerCredit: partnerName.trim()
          ? { name: partnerName.trim(), note: partnerNote.trim() }
          : null,
        images: image ? [image] : [],
      };
      const res = editingId
        ? await apiFetch(`/api/v1/town-hub/listings/${encodeURIComponent(editingId)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await apiFetch('/api/v1/town-hub/listings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg(json.error || 'Could not save notice.');
        return;
      }
      resetForm();
      setNoticeSheetOpen(false);
      setMsg(editingId ? 'Notice updated.' : 'Verified notice published.');
      await loadUpdates(selectedTownId);
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (id: string) => {
    const res = await apiFetch(`/api/v1/town-hub/listings/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'archive' }),
    });
    if (res.ok) await loadUpdates(selectedTownId);
  };

  const handleRestore = async (id: string) => {
    const res = await apiFetch(`/api/v1/town-hub/listings/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'restore_active' }),
    });
    if (res.ok) await loadUpdates(selectedTownId);
  };

  const handleAlertDecision = async (id: string, action: 'approve_alert' | 'reject_alert') => {
    const res = await apiFetch(`/api/v1/town-hub/listings/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    if (res.ok) await loadUpdates(selectedTownId);
  };

  const handleActiveAlertAction = async (id: string, action: 'unpin' | 'clear_alert') => {
    setAlertBusyId(id);
    setMsg(null);
    try {
      const res = await apiFetch(`/api/v1/town-hub/listings/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        setMsg(tSeed('alertModError'));
        return;
      }
      setConfirmClearAlertId(null);
      setMsg(action === 'unpin' ? tSeed('alertUnpinnedMsg') : tSeed('alertClearedMsg'));
      await loadUpdates(selectedTownId);
    } catch {
      setMsg(tSeed('alertModError'));
    } finally {
      setAlertBusyId(null);
    }
  };

  const handlePinDecision = async (requestId: string, action: 'approve' | 'reject') => {
    const res = await apiFetch(
      `/api/v1/admin/town-hub/pin-requests/${encodeURIComponent(requestId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      }
    );
    if (res.ok) await loadUpdates(selectedTownId);
  };

  const selectedTownName =
    config.cities?.[selectedTownId]?.name?.en || selectedTownId;

  const handleSeedTestData = async () => {
    if (!selectedTownId || seeding || clearingSeed) return;
    setSeeding(true);
    setSeedFeedback(null);
    try {
      const res = await apiFetch('/api/v1/admin/town-hub/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          townId: selectedTownId,
          townName: selectedTownName,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        seeded?: {
          updates: number;
          rentals: number;
          flashDeals: number;
          jobs?: number;
          buySell?: number;
          events?: number;
          alerts?: number;
          total: number;
        };
      };
      if (!res.ok || !json.seeded) {
        setSeedFeedback(json.error || tSeed('errorSeed'));
        return;
      }
      setSeedFeedback(
        tSeed('seededResult', {
          total: json.seeded.total,
          updates: json.seeded.updates,
          rentals: json.seeded.rentals,
          deals: json.seeded.flashDeals,
          jobs: json.seeded.jobs ?? 0,
          buySell: json.seeded.buySell ?? 0,
          events: json.seeded.events ?? 0,
          alerts: json.seeded.alerts ?? 0,
        })
      );
      await loadUpdates(selectedTownId);
    } catch {
      setSeedFeedback(tSeed('errorSeed'));
    } finally {
      setSeeding(false);
    }
  };

  const handleClearTestData = async () => {
    if (!selectedTownId || clearingSeed || seeding) return;
    setClearingSeed(true);
    setSeedFeedback(null);
    try {
      const res = await apiFetch(
        `/api/v1/admin/town-hub/seed?townId=${encodeURIComponent(selectedTownId)}`,
        { method: 'DELETE' }
      );
      const json = (await res.json()) as { error?: string; deleted?: number };
      if (!res.ok) {
        setSeedFeedback(json.error || tSeed('errorClear'));
        return;
      }
      setClearSheetOpen(false);
      setSeedFeedback(tSeed('clearedResult', { count: Number(json.deleted || 0) }));
      await loadUpdates(selectedTownId);
    } catch {
      setSeedFeedback(tSeed('errorClear'));
    } finally {
      setClearingSeed(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-brand dark:text-info" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-base font-semibold leading-[1.5] text-ink">
              Town Updates Manager
            </h2>
          </div>
          <div className="inline-flex rounded-xl bg-surface-subtle p-1">
            <button
              type="button"
              onClick={() => setAdminView('town_hub')}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold ${
                adminView === 'town_hub' ? 'bg-brand text-white' : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Town Hub
            </button>
            <button
              type="button"
              onClick={() => setAdminView('gyms')}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold ${
                adminView === 'gyms' ? 'bg-brand text-white' : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Gyms & Fitness
            </button>
            <button
              type="button"
              onClick={() => setAdminView('halls')}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold ${
                adminView === 'halls' ? 'bg-brand text-white' : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Function Halls
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedTownId}
            onChange={(e) => setSelectedTownId(e.target.value)}
            aria-label="Select town"
            className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-sm font-medium text-ink"
          >
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name?.en || c.id}
              </option>
            ))}
          </select>
          {adminView === 'town_hub' && (
            <button
              type="button"
              onClick={() => {
                resetForm();
                setMsg(null);
                setNoticeSheetOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-semibold text-white hover:bg-brand-hover"
            >
              <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              <span>Publish Notice</span>
            </button>
          )}
        </div>
      </div>

      {adminView === 'gyms' ? (
        <AdminFitnessApprovalsPanel
          townId={selectedTownId}
          townName={selectedTownName || selectedTownId}
        />
      ) : adminView === 'halls' ? (
        <AdminFunctionHallsPanel townId={selectedTownId} />
      ) : (
        <>

      {msg && (
        <p className="rounded-xl bg-info-surface px-3.5 py-2.5 text-xs font-semibold text-brand dark:text-info">
          {msg}
        </p>
      )}

      <div className="rounded-2xl border border-dashed border-line-strong bg-surface-subtle p-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <Database className="h-4 w-4 shrink-0 text-brand dark:text-info" strokeWidth={1.75} aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-bold leading-[1.5] text-ink">
                {tSeed('title')}
              </p>
              <p className="truncate text-xs leading-[1.5] text-muted tabular-nums">
                {tSeed('targetTown', { town: selectedTownName || '-' })}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!selectedTownId || seeding || clearingSeed}
              onClick={() => void handleSeedTestData()}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface px-3.5 text-xs font-semibold leading-[1.5] text-ink transition duration-150 ease-out hover:bg-canvas active:scale-[0.98] disabled:opacity-50"
            >
              {seeding ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{seeding ? tSeed('seeding') : tSeed('seedBtn')}</span>
            </button>

            <button
              type="button"
              disabled={!selectedTownId || clearingSeed || seeding}
              onClick={() => setClearSheetOpen(true)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-danger/30 bg-surface px-3.5 text-xs font-semibold leading-[1.5] text-danger transition duration-150 ease-out hover:bg-danger-surface active:scale-[0.98] disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{tSeed('clearBtn')}</span>
            </button>
          </div>
        </div>

        {seedFeedback && (
          <p className="mt-2 text-xs font-medium leading-[1.5] text-ink-secondary tabular-nums">
            {seedFeedback}
          </p>
        )}
      </div>

      <div className="space-y-2 rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-brand dark:text-info" strokeWidth={1.75} aria-hidden="true" />
            <h3 className="text-sm font-semibold leading-[1.5] text-ink">
              {tSeed('activeAlertsTitle')}
            </h3>
          </div>
          <StatusPill tone={activeAlerts.length > 0 ? 'danger' : 'neutral'}>
            <span className="tabular-nums">{activeAlerts.length}</span>
          </StatusPill>
        </div>
        {activeAlerts.length === 0 ? (
          <p className="text-xs leading-[1.5] text-muted">{tSeed('activeAlertsEmpty')}</p>
        ) : (
          <div className="space-y-2">
            {activeAlerts.map((alertItem) => {
              if (alertItem.type !== 'alert') return null;
              const isBusy = alertBusyId === alertItem.id;
              const isConfirming = confirmClearAlertId === alertItem.id;
              const expDate = alertItem.expiresAt
                ? new Date(alertItem.expiresAt).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    timeZone: 'Asia/Kolkata',
                  })
                : '';
              return (
                <div
                  key={alertItem.id}
                  className="flex flex-col gap-2.5 rounded-xl border border-line bg-surface-subtle p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill tone={alertItem.alertTag === 'Blood Donor' ? 'danger' : 'accent'}>
                        {alertItem.alertTag}
                      </StatusPill>
                      {alertItem.isPinned && (
                        <StatusPill tone="accent">{tSeed('pinnedBadge')}</StatusPill>
                      )}
                      {expDate && (
                        <span className="text-xs text-muted tabular-nums">
                          {tSeed('expiresLabel', { date: expDate })}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-sm font-semibold leading-[1.5] text-ink">
                      {alertItem.title}
                    </p>
                    <p className="truncate text-xs text-muted">{alertItem.area}</p>
                  </div>

                  {isConfirming ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-medium text-danger">
                        {tSeed('confirmClearAlertPrompt')}
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleActiveAlertAction(alertItem.id, 'clear_alert')}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-danger px-3 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          tSeed('confirmClearAlertBtn')
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmClearAlertId(null)}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-canvas disabled:opacity-50"
                      >
                        {tSeed('cancelBtn')}
                      </button>
                    </div>
                  ) : (
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {alertItem.isPinned && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleActiveAlertAction(alertItem.id, 'unpin')}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-line-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-canvas disabled:opacity-50"
                        >
                          <Pin className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>{tSeed('unpinBtn')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmClearAlertId(alertItem.id)}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-danger/30 bg-surface px-3 text-xs font-semibold text-danger hover:bg-danger-surface disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>{tSeed('clearAlertBtn')}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="space-y-2 rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-danger" strokeWidth={1.75} aria-hidden="true" />
            <h3 className="text-sm font-semibold leading-[1.5] text-ink">
              {tSeed('pendingAlertsTitle')}
            </h3>
          </div>
          <StatusPill tone={pendingAlerts.length > 0 ? 'danger' : 'neutral'}>
            {pendingAlerts.length}
          </StatusPill>
        </div>
        {pendingAlerts.length === 0 ? (
          <p className="text-xs leading-[1.5] text-muted">{tSeed('pendingAlertsEmpty')}</p>
        ) : (
          <div className="space-y-2">
            {pendingAlerts.map((alertItem) => {
              if (alertItem.type !== 'alert') return null;
              return (
                <div
                  key={alertItem.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-subtle p-3"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill tone={alertItem.alertTag === 'Blood Donor' ? 'danger' : 'accent'}>
                        {alertItem.alertTag}
                      </StatusPill>
                      <span className="text-xs text-muted">{alertItem.area}</span>
                    </div>
                    <p className="truncate text-sm font-semibold leading-[1.5] text-ink">
                      {alertItem.title}
                    </p>
                    <p className="line-clamp-2 text-xs leading-[1.5] text-ink-secondary">
                      {alertItem.description}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleAlertDecision(alertItem.id, 'approve_alert')}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-hover"
                    >
                      <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      <span>{tSeed('approveLiveBtn')}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={tSeed('rejectBtn')}
                      onClick={() => void handleAlertDecision(alertItem.id, 'reject_alert')}
                      className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-danger hover:bg-danger-surface"
                    >
                      <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="space-y-2 rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Pin className="h-4 w-4 text-accent-ink" strokeWidth={1.75} aria-hidden="true" />
            <h3 className="text-sm font-semibold leading-[1.5] text-ink">
              {tSeed('pinRequestsTitle')}
            </h3>
          </div>
          <StatusPill tone={pinRequests.length > 0 ? 'accent' : 'neutral'}>
            {pinRequests.length}
          </StatusPill>
        </div>
        {pinRequests.length === 0 ? (
          <p className="text-xs leading-[1.5] text-muted">{tSeed('pinRequestsEmpty')}</p>
        ) : (
          <div className="space-y-2">
            {pinRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-subtle p-3"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusPill tone="accent">
                      <span className="tabular-nums">{formatInrAmount(req.amount)}</span>
                    </StatusPill>
                    <span className="text-xs font-semibold text-ink tabular-nums">
                      UTR: {req.utr}
                    </span>
                  </div>
                  <p className="truncate text-sm font-semibold leading-[1.5] text-ink">
                    {req.listingTitle}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handlePinDecision(req.id, 'approve')}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-hover"
                  >
                    <Pin className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>{tSeed('approvePinBtn')}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={tSeed('rejectBtn')}
                    onClick={() => void handlePinDecision(req.id, 'reject')}
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-danger hover:bg-danger-surface"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2 rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flag className="h-4 w-4 text-accent-ink" strokeWidth={1.75} aria-hidden="true" />
            <h3 className="text-sm font-semibold leading-[1.5] text-ink">
              {tSeed('flaggedTitle')}
            </h3>
          </div>
          <StatusPill tone={flaggedItems.length > 0 ? 'accent' : 'neutral'}>
            {flaggedItems.length}
          </StatusPill>
        </div>

        {flaggedItems.length === 0 ? (
          <p className="text-xs leading-[1.5] text-muted">{tSeed('flaggedEmpty')}</p>
        ) : (
          <div className="space-y-2">
            {flaggedItems.map((flagged) => (
              <div
                key={flagged.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-subtle p-3"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusPill tone="danger">
                      {tSeed('reportCountBadge', { count: flagged.reportCount ?? 0 })}
                    </StatusPill>
                    {flagged.topReportReason && (
                      <span className="text-xs font-medium text-muted">
                        {flagged.topReportReason.replace(/_/g, ' ')}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-sm font-semibold leading-[1.5] text-ink">
                    {flagged.type === 'job' ? flagged.roleTitle : flagged.title}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleRestore(flagged.id)}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-line-strong bg-surface px-3 text-xs font-semibold text-success hover:bg-success-surface"
                  >
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>{tSeed('restoreBtn')}</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Archive flagged listing"
                    onClick={() => void handleArchive(flagged.id)}
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-danger hover:bg-danger-surface"
                  >
                    <Archive className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2">
        {loading ? (
          <p className="text-xs text-muted">Loading notices...</p>
        ) : items.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line-strong bg-surface p-4 text-center text-xs text-muted">
            No notices for this town yet.
          </p>
        ) : (
          items.map((item) => {
            if (item.type !== 'update') return null;
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-xs font-medium leading-[1.5] ${NOTICE_CATEGORY_STYLES[item.category]}`}
                    >
                      {item.category}
                    </span>
                    <StatusPill tone={item.status === 'active' ? 'success' : 'neutral'}>
                      {item.status}
                    </StatusPill>
                  </div>
                  <p className="truncate text-sm font-semibold leading-[1.5] text-ink">
                    {item.title}
                  </p>
                  <p className="truncate text-xs text-muted">{item.sourceLabel}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Edit notice"
                    onClick={() => {
                      setEditingId(item.id);
                      setCategory(item.category);
                      setTitle(item.title);
                      setBody(item.body);
                      setWindowText(item.windowText || '');
                      setSourceLabel(item.sourceLabel);
                      setPartnerName(item.partnerCredit?.name || '');
                      setPartnerNote(item.partnerCredit?.note || '');
                      setIsPinned(item.isPinned);
                      setImage(item.images[0] || null);
                      setNoticeSheetOpen(true);
                    }}
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-line text-ink hover:bg-surface-subtle"
                  >
                    <Pencil className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                  {item.status === 'active' && (
                    <button
                      type="button"
                      aria-label="Archive notice"
                      onClick={() => void handleArchive(item.id)}
                      className="flex h-11 w-11 items-center justify-center rounded-xl border border-line text-danger hover:bg-danger-surface"
                    >
                      <Archive className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <ActionBottomSheet
        open={noticeSheetOpen}
        onClose={() => {
          if (!saving && !uploading) setNoticeSheetOpen(false);
        }}
        busy={saving || uploading}
        title={editingId ? 'Edit Verified Notice' : 'Publish Verified Notice'}
        subtitle={selectedTownName}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={saving || uploading}
              onClick={() => setNoticeSheetOpen(false)}
              className="min-h-[44px] rounded-xl border border-line-strong bg-surface px-4 text-xs font-semibold text-ink hover:bg-surface-subtle"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="town-notice-form"
              disabled={saving || uploading}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{editingId ? 'Save Changes' : 'Publish Notice'}</span>
            </button>
          </div>
        }
      >
        <form
          id="town-notice-form"
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-3"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as NoticeCategory)}
              aria-label="Notice category"
              className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-sm text-ink"
            >
              {VALID_NOTICE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              minLength={3}
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              placeholder="Source / Reference (required)"
              className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted"
            />
          </div>

          <input
            type="text"
            required
            minLength={3}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Notice headline"
            className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted"
          />

          <textarea
            required
            rows={4}
            minLength={5}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Short verified summary"
            className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm leading-[1.6] text-ink placeholder:text-muted"
          />

          <input
            type="text"
            value={windowText}
            onChange={(e) => setWindowText(e.target.value)}
            placeholder="Time / area window (optional)"
            className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted"
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={partnerName}
              onChange={(e) => setPartnerName(e.target.value)}
              placeholder="Partner credit name (optional)"
              className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted"
            />
            <input
              type="text"
              value={partnerNote}
              onChange={(e) => setPartnerNote(e.target.value)}
              placeholder="Partner disclosure note (optional)"
              className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-medium text-ink">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="h-4 w-4 accent-brand"
              />
              Pin to top
            </label>

            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleUpload(e.target.files?.[0] || null)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-subtle"
            >
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <ImagePlus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{image ? 'Replace photo' : 'Add photo (max 1 WebP)'}</span>
            </button>
          </div>
        </form>
      </ActionBottomSheet>

      <ActionBottomSheet
        open={clearSheetOpen}
        onClose={() => {
          if (!clearingSeed) setClearSheetOpen(false);
        }}
        busy={clearingSeed}
        title={tSeed('confirmClearTitle', { town: selectedTownName })}
        subtitle={tSeed('confirmClearDesc')}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={clearingSeed}
              onClick={() => setClearSheetOpen(false)}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-line-strong bg-surface px-4 text-xs font-semibold leading-[1.5] text-ink hover:bg-surface-subtle sm:w-auto"
            >
              {tSeed('cancelBtn')}
            </button>
            <button
              type="button"
              disabled={clearingSeed}
              onClick={() => void handleClearTestData()}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-semibold leading-[1.5] text-white hover:bg-rose-700 disabled:opacity-50 sm:w-auto"
            >
              {clearingSeed && (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{clearingSeed ? tSeed('clearing') : tSeed('confirmClearBtn')}</span>
            </button>
          </div>
        }
      >
        <p className="text-xs leading-[1.55] text-ink-secondary">
          {tSeed('confirmClearBody', { town: selectedTownName })}
        </p>
      </ActionBottomSheet>
        </>
      )}
    </div>
  );
}
