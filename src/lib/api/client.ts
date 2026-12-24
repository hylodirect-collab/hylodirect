'use client';

const CSRF_COOKIE_NAME = 'hylo_csrf';

function getCookieValue(name: string): string {
  const prefix = `${name}=`;
  const item = document.cookie.split('; ').find((cookie) => cookie.startsWith(prefix));
  return item ? decodeURIComponent(item.slice(prefix.length)) : '';
}

export async function apiFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
  options: { suppressSessionExpired?: boolean } = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  const method = (init.method || 'GET').toUpperCase();
  const safeMethod = ['GET', 'HEAD', 'OPTIONS'].includes(method);

  if (!safeMethod) {
    const csrfToken = getCookieValue(CSRF_COOKIE_NAME);
    if (!csrfToken) {
      throw new Error('Your session needs to be refreshed. Please sign in again.');
    }
    headers.set('x-csrf-token', csrfToken);
  }

  const response = await fetch(input, {
    ...init,
    headers,
    credentials: 'same-origin',
  });

  if (
    !options.suppressSessionExpired &&
    response.status === 401 &&
    typeof window !== 'undefined' &&
    !String(input).includes('/api/v1/auth/session')
  ) {
    window.dispatchEvent(new CustomEvent('hylo:session-expired'));
  }

  return response;
}
