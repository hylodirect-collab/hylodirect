import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { enforceRateLimit, getClientIp } from '@/lib/api/rate-limit';
import {
  applyInteractionBatchForUser,
  logServerTrackerBreadcrumb,
} from '@/lib/ranking/personalization.server';
import type { QueuedProductInteraction } from '@/lib/ranking/personalizationTracker';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function validateBatch(raw: unknown): QueuedProductInteraction[] {
  if (!Array.isArray(raw)) return [];
  const valid: QueuedProductInteraction[] = [];
  for (const item of raw.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<QueuedProductInteraction>;
    const itemId = typeof e.itemId === 'string' ? e.itemId.trim() : '';
    const storeId = typeof e.storeId === 'string' ? e.storeId.trim() : '';
    const categoryId = typeof e.categoryId === 'string' ? e.categoryId.trim() : '';
    if (
      !itemId ||
      !storeId ||
      !categoryId ||
      itemId.includes('/') ||
      storeId.includes('/') ||
      itemId.length > 150 ||
      storeId.length > 150 ||
      categoryId.length > 120
    ) {
      continue;
    }
    if (
      e.type !== 'PRODUCT_VIEW' &&
      e.type !== 'ADD_TO_CART' &&
      e.type !== 'ORDER_ACCEPTED'
    ) {
      continue;
    }
    const masterItemId =
      typeof e.masterItemId === 'string' && e.masterItemId.trim()
        ? e.masterItemId.trim().slice(0, 150)
        : undefined;
    const price =
      typeof e.price === 'number' && Number.isFinite(e.price) && e.price > 0
        ? Math.round(e.price * 100) / 100
        : undefined;

    valid.push({
      type: e.type,
      itemId,
      storeId,
      categoryId,
      ...(masterItemId ? { masterItemId } : {}),
      ...(price !== undefined ? { price } : {}),
      occurredAt: typeof e.occurredAt === 'number' ? e.occurredAt : Date.now(),
    });
  }
  return valid;
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const ip = getClientIp(req);

    await enforceRateLimit({
      scope: 'customer_personalization',
      key: `${identity.uid}:${ip}`,
      limit: 60,
      windowMs: 60 * 1000,
      errorMessage: 'Too many personalization requests.',
    });

    const body = (await req.json().catch(() => null)) as { events?: unknown } | null;
    const events = validateBatch(body?.events);
    if (events.length === 0) {
      return NextResponse.json({ ok: true, applied: 0 });
    }

    const result = await applyInteractionBatchForUser(identity.uid, events);
    return NextResponse.json({ ok: true, applied: result.applied });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    logServerTrackerBreadcrumb('personalization_route_failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json({ ok: false, applied: 0 }, { status: 200 });
  }
}
