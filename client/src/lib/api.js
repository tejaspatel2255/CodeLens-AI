import { safeStorage } from './safeStorage';

let unauthorizedHandler = null;

// Cold-start tracking (scoped to the first server wake-up per session)
const COLD_START_BANNER_DELAY_MS = 3000;
const COLD_START_BUDGET_MS = 60000;

let serverAwake = false;
let isWaking = false;
const wakeListeners = new Set();

function notifyWakeListeners() {
  for (const listener of wakeListeners) {
    try {
      listener(isWaking);
    } catch {
      // Ignore UI subscriber errors
    }
  }
}

function setWakingState(next) {
  if (isWaking !== next) {
    isWaking = next;
    notifyWakeListeners();
  }
}

export function onServerWakeChange(listener) {
  if (typeof listener !== 'function') return () => {};
  wakeListeners.add(listener);
  listener(isWaking);
  return () => wakeListeners.delete(listener);
}

export function resetColdStartStateForTests() {
  serverAwake = false;
  setWakingState(false);
}

export function markServerAwakeForTests() {
  serverAwake = true;
  setWakingState(false);
}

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

function sleepWithAbort(ms, externalSignal) {
  return new Promise((resolve, reject) => {
    if (externalSignal?.aborted) {
      reject(new ApiError({ message: 'Request cancelled.', code: 'ABORTED', status: 0 }));
      return;
    }
    const timer = setTimeout(resolve, ms);
    if (!externalSignal) return;
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ApiError({ message: 'Request cancelled.', code: 'ABORTED', status: 0 }));
    };
    externalSignal.addEventListener('abort', onAbort, { once: true });
  });
}

function isColdStartTransientFailure(status, data) {
  // Network error or attempt timeout while server is cold-starting
  if (status === 0) return true;
  // Gateway/proxy 502/503/504 without an application error code from Express
  if ((status === 502 || status === 503 || status === 504) && !data?.code) {
    return true;
  }
  return false;
}

/**
 * Centralized API fetch wrapper:
 * - Enforces VITE_API_URL (no localhost fallback in production)
 * - Checks offline state
 * - Applies timeout + AbortController
 * - Handles Render free-tier cold start on the first session request:
 *   shows wake banner after 3s and retries with backoff up to 60s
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
    coldStartWake = true,
  } = {}
) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ApiError({
      message: 'You appear to be offline. Check your internet connection and try again.',
      code: 'OFFLINE',
      status: 0,
    });
  }

  if (externalSignal?.aborted) {
    throw new ApiError({ message: 'Request cancelled.', code: 'ABORTED', status: 0 });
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

  // Only enable cold-start 60s budget & banner on the initial request before server responds
  // and skip for explicitly tiny test timeouts (< 1000ms).
  const useColdStartHandling = !serverAwake && coldStartWake && timeoutMs >= 1000;
  const totalBudgetMs = useColdStartHandling ? Math.max(timeoutMs, COLD_START_BUDGET_MS) : timeoutMs;
  const deadlineAt = Date.now() + totalBudgetMs;

  let wakeBannerTimer = null;
  if (useColdStartHandling) {
    wakeBannerTimer = setTimeout(() => {
      if (!serverAwake) {
        setWakingState(true);
      }
    }, COLD_START_BANNER_DELAY_MS);
  }

  const serializedBody =
    body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined;

  let attempt = 0;

  try {
    while (true) {
      if (externalSignal?.aborted) {
        throw new ApiError({ message: 'Request cancelled.', code: 'ABORTED', status: 0 });
      }

      const remainingMs = deadlineAt - Date.now();
      if (remainingMs <= 0) {
        throw new ApiError({
          message: 'Request timed out. Please try again.',
          code: 'TIMEOUT',
          status: 504,
        });
      }

      const controller = new AbortController();
      const attemptTimeoutMs = useColdStartHandling
        ? Math.min(Math.max(timeoutMs, 20000), remainingMs)
        : timeoutMs;
      const timer = setTimeout(() => controller.abort(), attemptTimeoutMs);

      let onExternalAbort = null;
      if (externalSignal) {
        onExternalAbort = () => controller.abort();
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }

      let shouldRetry = false;
      let retryWaitMs = 0;

      try {
        const response = await fetch(url, {
          method,
          headers: mergedHeaders,
          body: serializedBody,
          signal: controller.signal,
        });

        const data = await response.json().catch(() => null);

        // If we get a non-gateway HTTP response (or any JSON API error from Express), the server is awake
        if (response.status < 500 || Boolean(data?.code || data?.requestId)) {
          serverAwake = true;
          setWakingState(false);
        }

        if (!response.ok) {
          if (useColdStartHandling && isColdStartTransientFailure(response.status, data)) {
            const backoff = Math.min(2000 * 2 ** attempt, 10000);
            const remAfter = deadlineAt - Date.now();
            if (remAfter > backoff + 500) {
              shouldRetry = true;
              retryWaitMs = backoff;
            }
          }

          if (!shouldRetry) {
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
        } else {
          serverAwake = true;
          setWakingState(false);
          return data;
        }
      } catch (err) {
        if (err instanceof ApiError) throw err;

        if (externalSignal?.aborted) {
          throw new ApiError({ message: 'Request cancelled.', code: 'ABORTED', status: 0 });
        }

        const isTimeoutAbort = err?.name === 'AbortError';
        if (useColdStartHandling) {
          const backoff = isTimeoutAbort ? 1000 : Math.min(2000 * 2 ** attempt, 10000);
          const remAfter = deadlineAt - Date.now();
          if (remAfter > backoff + 500) {
            shouldRetry = true;
            retryWaitMs = backoff;
          }
        }

        if (!shouldRetry) {
          if (isTimeoutAbort) {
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
        }
      } finally {
        clearTimeout(timer);
        if (externalSignal && onExternalAbort) {
          externalSignal.removeEventListener('abort', onExternalAbort);
        }
      }

      if (shouldRetry) {
        attempt += 1;
        setWakingState(true);
        await sleepWithAbort(retryWaitMs, externalSignal);
      }
    }
  } finally {
    if (wakeBannerTimer) {
      clearTimeout(wakeBannerTimer);
    }
    if (serverAwake) {
      setWakingState(false);
    } else if (useColdStartHandling) {
      // Clear banner once initial cold-start request exits with terminal error
      setWakingState(false);
    }
  }
}
