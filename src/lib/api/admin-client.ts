'use client';

import { apiFetch } from '@/lib/api/client';

export type AdminResource =
  | 'cities'
  | 'stores'
  | 'users'
  | 'master_items'
  | 'categories'
  | 'subscription_plans'
  | 'referral_rules'
  | 'referrals'
  | 'ledger_entries';

async function parseResponse<T>(response: Response): Promise<T> {
  const result = (await response.json().catch(() => null)) as
    | ({ error?: string } & T)
    | null;
  if (!response.ok) {
    throw new Error(result?.error || 'Admin request failed.');
  }
  if (!result) throw new Error('The admin service returned an empty response.');
  return result;
}

export interface AdminPageResult<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export async function listAdminDataPage<T extends { id: string }>(
  resource: AdminResource,
  opts?: {
    withCounts?: boolean;
    includeDeleted?: boolean;
    cursor?: string | null;
    limit?: number;
    categoryId?: string;
  }
): Promise<AdminPageResult<T>> {
  const qs = new URLSearchParams({ resource });
  if (opts?.withCounts) qs.set('withCounts', '1');
  if (opts?.includeDeleted) qs.set('includeDeleted', '1');
  if (opts?.cursor) qs.set('cursor', opts.cursor);
  if (opts?.limit) qs.set('limit', String(opts.limit));
  if (opts?.categoryId && opts.categoryId !== 'all') qs.set('categoryId', opts.categoryId);
  const response = await apiFetch(`/api/v1/admin/data?${qs.toString()}`);
  const result = await parseResponse<{ items: T[]; nextCursor?: string | null; hasMore?: boolean }>(response);
  return {
    items: result.items,
    nextCursor: result.nextCursor ?? null,
    hasMore: Boolean(result.hasMore),
  };
}

export async function listAdminData<T extends { id: string }>(
  resource: AdminResource,
  opts?: { withCounts?: boolean; includeDeleted?: boolean; limit?: number }
): Promise<T[]> {
  const page = await listAdminDataPage<T>(resource, opts);
  return page.items;
}

export async function countAdminData(resource: AdminResource): Promise<{ count: number; hasAny: boolean }> {
  const qs = new URLSearchParams({ resource, countOnly: '1' });
  const response = await apiFetch(`/api/v1/admin/data?${qs.toString()}`);
  return parseResponse<{ count: number; hasAny: boolean }>(response);
}

export async function createAdminData(
  resource: AdminResource,
  data: Record<string, unknown>
): Promise<string> {
  const response = await apiFetch('/api/v1/admin/data', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resource, data }),
  });
  const result = await parseResponse<{ id: string }>(response);
  return result.id;
}

export async function upsertAdminData(
  resource: AdminResource,
  id: string,
  data: Record<string, unknown>
): Promise<void> {
  const response = await apiFetch('/api/v1/admin/data', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resource, id, data }),
  });
  await parseResponse<{ ok: boolean }>(response);
}

export async function updateAdminData(
  resource: AdminResource,
  id: string,
  data: Record<string, unknown>
): Promise<void> {
  const response = await apiFetch('/api/v1/admin/data', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resource, id, data }),
  });
  await parseResponse<{ ok: boolean }>(response);
}

export async function deleteAdminData(
  resource: AdminResource,
  id: string,
  reason?: string
): Promise<{ softDeleted?: boolean; trashId?: string; linkedCount?: number; purgeAt?: string }> {
  const qs = new URLSearchParams({ resource, id });
  if (reason) qs.set('reason', reason);
  const response = await apiFetch(`/api/v1/admin/data?${qs.toString()}`, {
    method: 'DELETE',
  });
  return parseResponse<{ ok: boolean; softDeleted?: boolean; trashId?: string; linkedCount?: number; purgeAt?: string }>(response);
}
