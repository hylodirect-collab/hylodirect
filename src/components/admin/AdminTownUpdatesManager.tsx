'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, ImagePlus, Loader2, Megaphone, Pencil, Plus } from 'lucide-react';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { StatusPill } from '@/components/common/BrandUI';
import { apiFetch } from '@/lib/api/client';
import { NOTICE_CATEGORY_STYLES, type NoticeCategory } from '@/lib/design-config';
import { uploadTownHubPhoto } from '@/lib/town-hub/compress-image';
import type { PublicTownListing, TownListingImage } from '@/lib/town-hub/types';
import { VALID_NOTICE_CATEGORIES } from '@/lib/town-hub/validation';

export function AdminTownUpdatesManager() {
  const { config } = usePublicConfig();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cities = Object.values(config.cities || {});

  const [selectedTownId, setSelectedTownId] = useState<string>('');
  const [items, setItems] = useState<PublicTownListing[]>([]);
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
      const res = await apiFetch(
        `/api/v1/town-hub/listings?townId=${encodeURIComponent(townId)}&type=update&includeAll=1&limit=15`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const json = (await res.json()) as { items?: PublicTownListing[] };
      setItems(Array.isArray(json.items) ? json.items : []);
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center gap-2">
          <Megaphone className="h-5 w-5 text-brand dark:text-info" strokeWidth={1.75} aria-hidden="true" />
          <h2 className="text-base font-semibold leading-[1.5] text-ink">
            Town Updates Manager
          </h2>
        </div>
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
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-3 rounded-2xl border border-line bg-surface p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold leading-[1.5] text-ink">
            {editingId ? 'Edit Verified Notice' : 'Publish Verified Notice'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-semibold text-brand underline dark:text-info"
            >
              Cancel edit
            </button>
          )}
        </div>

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
          rows={3}
          minLength={5}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Short verified summary"
          className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm leading-[1.6] text-ink placeholder:text-muted"
        />

        <div className="grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            value={windowText}
            onChange={(e) => setWindowText(e.target.value)}
            placeholder="Time / area window (optional)"
            className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted"
          />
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

          <button
            type="submit"
            disabled={saving || uploading}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{editingId ? 'Save Changes' : 'Publish Notice'}</span>
          </button>
        </div>

        {msg && <p className="text-xs font-semibold text-brand dark:text-info">{msg}</p>}
      </form>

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
    </div>
  );
}
