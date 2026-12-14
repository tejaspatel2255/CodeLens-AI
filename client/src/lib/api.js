import { safeStorage } from './safeStorage';

let unauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = typeof fn === 'function' ? fn : null;
}

export function getApiBaseUrl() {
  const configured = import.meta.env.VITE_API_URL?.trim().replace(/\/$/, '');
  if (configured) return configured;

  if (import.meta.env.DEV) {
    return 'http://localhost:5000';
  }

  throw new Error('VITE_API_URL is missing in production build.');
}

function formatWaitText(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'a moment';
  if (seconds >= 60) {
    const mins = Math.ceil(seconds / 60);
    return `${mins} minute${mins === 1 ? '' : 's'}`;
  }
  return `${seconds} second${seconds === 1 ? '' : 's'}`;
}

export class ApiError extends Error {
  constructor({ message, code = 'API_ERROR', status = 0, retryAfter = null }) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/**
 * Centralized API fetch wrapper:
 * - Enforces VITE_API_URL (no localhost fallback in production)
 * - Checks offline state
 * - Applies timeout + AbortController
 * - Attaches Authorization Bearer token and optional headers
 * - Normalizes errors to `{ message, code, status, retryAfter }`
 * - Handles 401 session expiration cleanly
 */
export async function apiFetch(
  path,
  {
    method = 'GET',
    body,
    headers = {},
    timeoutMs = 30000,
    signal: externalSignal,
    includeAuth = true,
    skipUnauthorizedHandler = false,
  } = {}
) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ApiError({
      message: 'You appear to be offline. Check your internet connection and try again.',
      code: 'OFFLINE',
      status: 0,
    });
  }

  const baseUrl = getApiBaseUrl();
  const url = path.startsWith('http') ? path : `${baseUrl}${path.startsWith('/') ? '' : '/'}${path}`;

  const mergedHeaders = { ...headers };
  if (body !== undefined && !mergedHeaders['Content-Type']) {
    mergedHeaders['Content-Type'] = 'application/json';
  }

  if (includeAuth && !mergedHeaders['Authorization']) {
    const token = safeStorage.get('codelens_auth_token');
    if (token) {
      mergedHeaders['Authorization'] = `Bearer ${token}`;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let onExternalAbort = null;
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      throw new ApiError({ message: 'Request cancelled.', code: 'ABORTED', status: 0 });
    }
    onExternalAbort = () => controller.abort();
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const response = await fetch(url, {
      method,
      headers: mergedHeaders,
      body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
      signal: controller.signal,
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const retryHeader = Number.parseInt(response.headers.get('Retry-After'), 10);
      const retryAfter = Number.isFinite(data?.retryAfterSeconds)
        ? data.retryAfterSeconds
        : Number.isFinite(data?.retryAfter)
        ? data.retryAfter
        : Number.isFinite(retryHeader) && retryHeader > 0
        ? retryHeader
        : null;

      if (response.status === 401 && !skipUnauthorizedHandler && safeStorage.get('codelens_auth_token')) {
        unauthorizedHandler?.();
      }

      let message = data?.error || `Request failed (${response.status}).`;
      if (response.status === 429 && retryAfter && !/wait|retry/i.test(message)) {
        message = `Too many requests. Please wait ${formatWaitText(retryAfter)} and try again.`;
      }

      throw new ApiError({
        message,
        code: data?.code || (response.status === 429 ? 'RATE_LIMITED' : 'HTTP_ERROR'),
        status: response.status,
        retryAfter,
      });
    }

    return data;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err?.name === 'AbortError') {
      throw new ApiError({
        message: 'Request timed out. Please try again.',
        code: 'TIMEOUT',
        status: 504,
      });
    }
    throw new ApiError({
      message: 'Unable to reach the server. Please check your connection and try again.',
      code: 'NETWORK_ERROR',
      status: 0,
    });
  } finally {
    clearTimeout(timer);
    if (externalSignal && onExternalAbort) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}
