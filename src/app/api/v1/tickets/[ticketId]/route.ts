import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, getIdentityRoles, requireApiIdentity } from '@/lib/api/auth';
import { getCallerAdminPermissions } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import { dispatchPersonalizedNotification } from '@/lib/notifications/dispatcher.server';
import type { SupportTicket, TicketMessage, TicketSenderRole, TicketStatus } from '@/types/ticket';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ ticketId: string }> }
) {
  try {
    const identity = await requireApiIdentity(req);
    const { ticketId } = await context.params;
    if (!ticketId || ticketId.includes('/')) {
      return NextResponse.json({ error: 'Invalid ticket ID.' }, { status: 400 });
    }

    const snap = await adminDb.collection('tickets').doc(ticketId).get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 });
    }

    const ticket = { ...(snap.data() as Omit<SupportTicket, 'id'>), id: snap.id };
    const roles = getIdentityRoles(identity);
    const isAdminClaim = roles.includes('admin');
    const isCustomer = ticket.customerId === identity.uid;
    const isSeller =
      roles.includes('vendor') &&
      (ticket.storeOwnerUid === identity.uid || ticket.storeId === identity.uid);

    if (!isCustomer && !isSeller) {
      if (!isAdminClaim) {
        return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
      }
      const caller = await getCallerAdminPermissions(identity);
      if (!caller.permissions.canManageTickets) {
        return NextResponse.json(
          { error: 'You do not have permission to view support tickets.' },
          { status: 403 }
        );
      }
    }

    return NextResponse.json({ ticket });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Could not load ticket.' }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ ticketId: string }> }
) {
  try {
    const identity = await requireApiIdentity(req);
    const { ticketId } = await context.params;
    if (!ticketId || ticketId.includes('/')) {
      return NextResponse.json({ error: 'Invalid ticket ID.' }, { status: 400 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      action?: unknown;
      text?: unknown;
      resolutionNote?: unknown;
      priority?: unknown;
    };

    const action = typeof body.action === 'string' ? body.action.trim().toUpperCase() : 'REPLY';
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1000) : '';
    const resolutionNote =
      typeof body.resolutionNote === 'string' ? body.resolutionNote.trim().slice(0, 500) : '';

    const roles = getIdentityRoles(identity);
    const isAdminClaim = roles.includes('admin');
    let isAdmin = false;
    if (isAdminClaim) {
      const caller = await getCallerAdminPermissions(identity);
      isAdmin = caller.permissions.canManageTickets;
    }
    const ticketRef = adminDb.collection('tickets').doc(ticketId);
    const nowIso = new Date().toISOString();

    const updated = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ticketRef);
      if (!snap.exists) {
        throw new Error('NOT_FOUND');
      }
      const ticket = { ...(snap.data() as Omit<SupportTicket, 'id'>), id: snap.id };
      const isCustomer = ticket.customerId === identity.uid;
      const isSeller =
        roles.includes('vendor') &&
        (ticket.storeOwnerUid === identity.uid || ticket.storeId === identity.uid);

      if (!isAdmin && !isCustomer && !isSeller) {
        throw new Error('FORBIDDEN');
      }

      const senderRole: TicketSenderRole = isAdmin ? 'admin' : isSeller ? 'seller' : 'customer';
      const senderName = isAdmin
        ? 'HyloDirect Support'
        : isSeller
          ? ticket.storeName || 'Store Partner'
          : ticket.customerName || 'Customer';

      if ((action === 'CLOSE' || action === 'ESCALATE' || action === 'REOPEN') && !isAdmin) {
        throw new Error('ADMIN_ONLY_ACTION');
      }

      if (ticket.status === 'CLOSED' && !isAdmin) {
        throw new Error('TICKET_CLOSED');
      }

      const existingMessages = Array.isArray(ticket.messages) ? [...ticket.messages] : [];
      let nextStatus: TicketStatus = ticket.status;
      let nextPriority = ticket.priority;
      let nextResolutionNote = ticket.resolutionNote || '';
      let nextResolvedAt = ticket.resolvedAt;
      let nextResolvedBy = ticket.resolvedBy;

      if (action === 'REPLY') {
        if (!text) throw new Error('EMPTY_MESSAGE');
        const msg: TicketMessage = {
          id: `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          senderUid: identity.uid,
          senderRole,
          senderName,
          text,
          createdAt: nowIso,
        };
        existingMessages.push(msg);
        if ((isSeller || isAdmin) && ticket.status === 'OPEN') {
          nextStatus = 'IN_PROGRESS';
        }
      } else if (action === 'MARK_ADDRESSED' || action === 'RESOLVE') {
        if (!isSeller && !isAdmin) throw new Error('FORBIDDEN');
        nextStatus = 'RESOLVED';
        if (resolutionNote) nextResolutionNote = resolutionNote;
        nextResolvedAt = nowIso;
        nextResolvedBy = identity.uid;
        if (text || resolutionNote) {
          existingMessages.push({
            id: `msg_${Date.now().toString(36)}`,
            senderUid: identity.uid,
            senderRole,
            senderName,
            text: text || `Marked as resolved${resolutionNote ? `: ${resolutionNote}` : '.'}`,
            createdAt: nowIso,
          });
        }
      } else if (action === 'CLOSE') {
        nextStatus = 'CLOSED';
        if (resolutionNote) nextResolutionNote = resolutionNote;
        nextResolvedAt = nextResolvedAt || nowIso;
        nextResolvedBy = nextResolvedBy || identity.uid;
        if (text) {
          existingMessages.push({
            id: `msg_${Date.now().toString(36)}`,
            senderUid: identity.uid,
            senderRole: 'admin',
            senderName: 'HyloDirect Support',
            text,
            createdAt: nowIso,
          });
        }
      } else if (action === 'REOPEN') {
        nextStatus = 'IN_PROGRESS';
        if (text) {
          existingMessages.push({
            id: `msg_${Date.now().toString(36)}`,
            senderUid: identity.uid,
            senderRole: 'admin',
            senderName: 'HyloDirect Support',
            text,
            createdAt: nowIso,
          });
        }
      } else if (action === 'ESCALATE') {
        nextPriority = 'HIGH';
        if (ticket.status === 'OPEN') nextStatus = 'IN_PROGRESS';
        if (text) {
          existingMessages.push({
            id: `msg_${Date.now().toString(36)}`,
            senderUid: identity.uid,
            senderRole: 'admin',
            senderName: 'HyloDirect Support',
            text,
            createdAt: nowIso,
          });
        }
      } else {
        throw new Error('UNSUPPORTED_ACTION');
      }

      const patch: Record<string, unknown> = {
        messages: existingMessages,
        status: nextStatus,
        priority: nextPriority,
        updatedAt: nowIso,
      };
      if (nextResolutionNote) patch.resolutionNote = nextResolutionNote;
      if (nextResolvedAt) patch.resolvedAt = nextResolvedAt;
      if (nextResolvedBy) patch.resolvedBy = nextResolvedBy;

      tx.update(ticketRef, patch);

      return {
        ...ticket,
        ...patch,
      } as SupportTicket;
    });

    // Best-effort notifications to counterparty
    const notifyTargetUid =
      isAdmin || (roles.includes('vendor') && updated.storeOwnerUid === identity.uid)
        ? updated.customerId
        : updated.storeOwnerUid;
    if (notifyTargetUid && notifyTargetUid !== identity.uid) {
      await dispatchPersonalizedNotification({
        uid: notifyTargetUid,
        category: 'orders',
        title: `Ticket ${updated.ticketNo} Updated (${updated.status.replace('_', ' ')})`,
        message: text
          ? `${text.slice(0, 140)}`
          : `Ticket ${updated.ticketNo} for order #${updated.shortOrderNo} is now ${updated.status.replace('_', ' ').toLowerCase()}.`,
        referenceId: updated.id,
        actionHref:
          notifyTargetUid === updated.customerId
            ? '/en/account/tickets'
            : '/en/vendor/dashboard',
      }).catch(() => undefined);
    }

    return NextResponse.json({ ticket: updated });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    const msg = error instanceof Error ? error.message : 'UPDATE_FAILED';
    const map: Record<string, { status: number; text: string }> = {
      NOT_FOUND: { status: 404, text: 'Ticket not found.' },
      FORBIDDEN: { status: 403, text: 'Not authorized for this ticket.' },
      ADMIN_ONLY_ACTION: { status: 403, text: 'Only Admin can close, reopen, or escalate tickets.' },
      TICKET_CLOSED: { status: 409, text: 'This ticket is closed.' },
      EMPTY_MESSAGE: { status: 400, text: 'Enter a reply message.' },
      UNSUPPORTED_ACTION: { status: 400, text: 'Unsupported ticket action.' },
    };
    const hit = map[msg];
    return NextResponse.json(
      { error: hit?.text || 'Could not update ticket.' },
      { status: hit?.status || 400 }
    );
  }
}
