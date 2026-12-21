'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  addDoc,
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  type QueryDocumentSnapshot,
  type Timestamp,
} from 'firebase/firestore';
import { MessageCircle, RefreshCw, Send, X } from 'lucide-react';
import { clientAuth, clientDb } from '@/lib/firebase/client';
import type { OrderRecord } from '@/types/order';

const MESSAGE_PAGE_SIZE = 20;

function isNetworkError(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (!error || typeof error !== 'object' || !('code' in error)) return false;
  const code = String(error.code);
  return (
    ['unavailable', 'deadline-exceeded'].includes(code) ||
    code.endsWith('network-request-failed')
  );
}

interface ChatMessage {
  id: string;
  senderUid: string;
  body: string;
  createdAt?: Timestamp;
}

interface OrderChatSheetProps {
  order: Pick<OrderRecord, 'id' | 'customerUid' | 'storeName'>;
  viewerUid: string;
  locale: 'en' | 'kn';
  onClose: () => void;
}

export function OrderChatSheet({ order, viewerUid, locale, onClose }: OrderChatSheetProps) {
  const isKn = locale === 'kn';
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [lastDocument, setLastDocument] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authUid, setAuthUid] = useState<string | null | undefined>(undefined);

  const messagesRef = useMemo(
    () => collection(clientDb, 'orders', order.id, 'messages'),
    [order.id]
  );

  useEffect(
    () =>
      onAuthStateChanged(
        clientAuth,
        (authUser) => setAuthUid(authUser?.uid || null),
        (authError) => {
          console.error('[order-chat] Firebase Auth state failed:', authError);
          setAuthUid(null);
          if (isNetworkError(authError)) {
            setError(
              isKn
                ? 'ನೆಟ್‌ವರ್ಕ್ ಲಭ್ಯವಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
                : 'Network unavailable. Please try again.'
            );
          }
        }
      ),
    [isKn]
  );

  const refreshMessages = useCallback(async () => {
    if (authUid !== viewerUid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const page = await getDocs(
        query(messagesRef, orderBy('createdAt', 'desc'), limit(MESSAGE_PAGE_SIZE))
      );
      setMessages(
        page.docs.map((message) => ({
          id: message.id,
          ...(message.data() as Omit<ChatMessage, 'id'>),
        }))
      );
      setLastDocument(page.docs[page.docs.length - 1] || null);
      setHasMore(page.docs.length === MESSAGE_PAGE_SIZE);
    } catch (loadError) {
      console.error('[order-chat] Failed to load messages:', loadError);
      if (isNetworkError(loadError)) {
        setError(
          isKn
            ? 'ನೆಟ್‌ವರ್ಕ್ ಲಭ್ಯವಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
            : 'Network unavailable. Please try again.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [authUid, isKn, messagesRef, viewerUid]);

  useEffect(() => {
    if (authUid === undefined) return;
    if (authUid !== viewerUid) {
      setMessages([]);
      setLastDocument(null);
      setHasMore(false);
      setLoading(false);
      return;
    }
    void refreshMessages();
  }, [authUid, refreshMessages, viewerUid]);

  const loadOlderMessages = async () => {
    if (authUid !== viewerUid || !lastDocument || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await getDocs(
        query(
          messagesRef,
          orderBy('createdAt', 'desc'),
          startAfter(lastDocument),
          limit(MESSAGE_PAGE_SIZE)
        )
      );
      setMessages((previous) => [
        ...previous,
        ...page.docs.map((message) => ({
          id: message.id,
          ...(message.data() as Omit<ChatMessage, 'id'>),
        })),
      ]);
      setLastDocument(page.docs[page.docs.length - 1] || lastDocument);
      setHasMore(page.docs.length === MESSAGE_PAGE_SIZE);
    } catch (loadError) {
      console.error('[order-chat] Failed to load older messages:', loadError);
      if (isNetworkError(loadError)) {
        setError(
          isKn
            ? 'ನೆಟ್‌ವರ್ಕ್ ಲಭ್ಯವಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
            : 'Network unavailable. Please try again.'
        );
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || body.length > 2000 || sending) return;
    const authUser = clientAuth.currentUser;
    if (authUid !== viewerUid || !authUser || authUser.uid !== viewerUid) {
      return;
    }

    setSending(true);
    setError(null);
    try {
      await addDoc(messagesRef, {
        senderUid: authUser.uid,
        body,
        createdAt: serverTimestamp(),
      });
      setDraft('');
      await refreshMessages();
    } catch (sendError) {
      console.error('[order-chat] Failed to send message:', sendError);
      if (isNetworkError(sendError)) {
        setError(
          isKn
            ? 'ನೆಟ್‌ವರ್ಕ್ ಲಭ್ಯವಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
            : 'Network unavailable. Please try again.'
        );
      }
    } finally {
      setSending(false);
    }
  };

  const storeName = order.storeName?.[locale] || order.storeName?.en || (isKn ? 'ಅಂಗಡಿ' : 'Store');

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/55 sm:items-center sm:p-4">
      <button
        type="button"
        aria-label={isKn ? 'ಚಾಟ್ ಮುಚ್ಚಿ' : 'Close order chat'}
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={`order-chat-title-${order.id}`}
        className="relative z-10 flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl"
      >
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5">
          <div className="min-w-0">
            <h2 id={`order-chat-title-${order.id}`} className="truncate text-sm font-extrabold text-slate-950">
              {isKn ? 'ಆರ್ಡರ್ ಚಾಟ್' : 'Order chat'} · #{order.id.slice(0, 8)}
            </h2>
            <p className="truncate text-xs text-slate-600">{storeName}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => void refreshMessages()}
              disabled={loading}
              aria-label={isKn ? 'ಸಂದೇಶಗಳನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಿ' : 'Refresh messages'}
              className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isKn ? 'ಮುಚ್ಚಿ' : 'Close'}
              className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        <div className="min-h-36 flex-1 space-y-3 overflow-y-auto p-4">
          {hasMore && (
            <button
              type="button"
              onClick={() => void loadOlderMessages()}
              disabled={loadingMore}
              className="mx-auto flex min-h-11 items-center rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700 disabled:opacity-50"
            >
              {loadingMore
                ? (isKn ? 'ಲೋಡ್ ಆಗುತ್ತಿದೆ...' : 'Loading...')
                : (isKn ? 'ಹಳೆಯ ಸಂದೇಶಗಳನ್ನು ಲೋಡ್ ಮಾಡಿ' : 'Load older messages')}
            </button>
          )}
          {loading && messages.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              {isKn ? 'ಸಂದೇಶಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...' : 'Loading messages...'}
            </p>
          ) : authUid !== viewerUid ? (
            <p className="py-8 text-center text-xs text-slate-500">
              {isKn ? 'ಚಾಟ್‌ಗೆ ಮತ್ತೆ ಸೈನ್ ಇನ್ ಮಾಡಿ.' : 'Sign in again to load this chat.'}
            </p>
          ) : messages.length === 0 ? (
            <div className="py-8 text-center">
              <MessageCircle className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
              <p className="mt-2 text-sm font-bold text-slate-800">
                {isKn ? 'ಇನ್ನೂ ಸಂದೇಶಗಳಿಲ್ಲ' : 'No messages yet'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {isKn ? 'ಆರ್ಡರ್ ಕುರಿತು ಅಂಗಡಿಗೆ ಸಂದೇಶ ಕಳುಹಿಸಿ.' : 'Send the store a message about this order.'}
              </p>
            </div>
          ) : (
            [...messages].reverse().map((message) => {
              const isOwnMessage = message.senderUid === viewerUid;
              const isCustomerMessage = message.senderUid === order.customerUid;
              const sender = isOwnMessage
                ? (isKn ? 'ನೀವು' : 'You')
                : isCustomerMessage
                  ? (isKn ? 'ಗ್ರಾಹಕ' : 'Customer')
                  : storeName;
              const createdAt = message.createdAt?.toDate();
              return (
                <article
                  key={message.id}
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 ${
                    isOwnMessage
                      ? 'ml-auto bg-[#1E3A8A] text-white'
                      : 'mr-auto bg-slate-100 text-slate-900'
                  }`}
                >
                  <p className="text-xs font-bold opacity-80">{sender}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">{message.body}</p>
                  {createdAt && (
                    <time
                      dateTime={createdAt.toISOString()}
                      className="mt-1 block text-right text-xs opacity-70"
                    >
                      {createdAt.toLocaleTimeString(locale === 'kn' ? 'kn-IN' : 'en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </time>
                  )}
                </article>
              );
            })
          )}
        </div>

        {error && (
          <p role="alert" className="mx-4 mb-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
            {error}
          </p>
        )}
        <form onSubmit={sendMessage} className="flex items-end gap-2 border-t border-slate-200 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <label className="sr-only" htmlFor={`order-chat-input-${order.id}`}>
            {isKn ? 'ಸಂದೇಶ' : 'Message'}
          </label>
          <textarea
            id={`order-chat-input-${order.id}`}
            value={draft}
            onChange={(event) => setDraft(event.target.value.slice(0, 2000))}
            maxLength={2000}
            rows={2}
            placeholder={isKn ? 'ಸಂದೇಶ ಬರೆಯಿರಿ...' : 'Write a message...'}
            className="min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
          />
          <button
            type="submit"
            disabled={!draft.trim() || sending || authUid !== viewerUid}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 text-xs font-extrabold text-white disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>{sending ? (isKn ? 'ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ' : 'Sending') : (isKn ? 'ಕಳುಹಿಸಿ' : 'Send')}</span>
          </button>
        </form>
      </section>
    </div>
  );
}
