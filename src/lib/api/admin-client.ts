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

export async function listAdminData<T extends { id: string }>(
  resource: AdminResource
): Promise<T[]> {
  const response = await apiFetch(`/api/v1/admin/data?resource=${encodeURIComponent(resource)}`);
  const result = await parseResponse<{ items: T[] }>(response);
  return result.items;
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

export async function deleteAdminData(resource: AdminResource, id: string): Promise<void> {
  const response = await apiFetch(
    `/api/v1/admin/data?resource=${encodeURIComponent(resource)}&id=${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );
  await parseResponse<{ ok: boolean }>(response);
}
