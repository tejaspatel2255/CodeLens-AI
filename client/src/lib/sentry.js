import * as Sentry from '@sentry/browser';

const SENSITIVE_KEY_PATTERN =
  /^(password|currentpassword|newpassword|otp|token|resettoken|secret|authorization|email|code|original_code|codecontext|steps|bugs|optimizations|user_code|prompt|requirements)$/i;

const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const JWT_REGEX = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;

let clientSentryReady = false;

export function scrubClientString(value) {
  if (typeof value !== 'string') return value;
  return value.replace(EMAIL_REGEX, '[REDACTED_EMAIL]').replace(JWT_REGEX, '[REDACTED_JWT]');
}

function scrubUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return rawUrl;
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    for (const key of [...parsed.searchParams.keys()]) {
      if (SENSITIVE_KEY_PATTERN.test(key) || /session|token|code|email/i.test(key)) {
        parsed.searchParams.set(key, '[REDACTED]');
      }
    }
    return rawUrl.startsWith('http')
      ? scrubClientString(parsed.toString())
      : scrubClientString(`${parsed.pathname}${parsed.search}`);
  } catch {
    return scrubClientString(rawUrl);
  }
}

export function scrubClientObject(value, depth = 0) {
  if (value === null || value === undefined || depth > 5) return value;
  if (typeof value === 'string') return scrubClientString(value);
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => scrubClientObject(item, depth + 1));
  if (typeof value !== 'object') return value;

  const cleaned = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      cleaned[key] = '[REDACTED]';
    } else {
      cleaned[key] = scrubClientObject(val, depth + 1);
    }
  }
  return cleaned;
}

/**
 * Removes user source code, emails, and auth tokens from client Sentry events before send.
 */
export function scrubClientSentryEvent(event) {
  if (!event || typeof event !== 'object') return event;

  if (event.message) {
    event.message = scrubClientString(event.message);
  }

  if (event.user) {
    const safeId = event.user.id;
    event.user = safeId ? { id: String(safeId) } : undefined;
  }

  if (event.request) {
    if (event.request.url) {
      event.request.url = scrubUrl(event.request.url);
    }
    if (event.request.data !== undefined) {
      event.request.data = '[REDACTED]';
    }
    if (event.request.headers && typeof event.request.headers === 'object') {
      const nextHeaders = {};
      for (const [k, v] of Object.entries(event.request.headers)) {
        if (/^(authorization|cookie|x-session-id)$/i.test(k)) {
          nextHeaders[k] = '[REDACTED]';
        } else {
          nextHeaders[k] = scrubClientString(String(v));
        }
      }
      event.request.headers = nextHeaders;
    }
  }

  if (event.extra) {
    event.extra = scrubClientObject(event.extra);
  }

  if (event.contexts) {
    event.contexts = scrubClientObject(event.contexts);
  }

  if (Array.isArray(event.breadcrumbs)) {
    event.breadcrumbs = event.breadcrumbs.map((crumb) => ({
      ...crumb,
      message: crumb.message ? scrubClientString(crumb.message) : crumb.message,
      data: crumb.data ? scrubClientObject(crumb.data) : crumb.data,
    }));
  }

  if (event.exception?.values) {
    event.exception.values = event.exception.values.map((ex) => ({
      ...ex,
      value: ex.value ? scrubClientString(ex.value) : ex.value,
    }));
  }

  return event;
}

export function initClientSentry() {
  const sentryDsn = import.meta.env.VITE_SENTRY_DSN?.trim();
  if (!sentryDsn || clientSentryReady) return false;

  const release = import.meta.env.VITE_SENTRY_RELEASE?.trim() || undefined;
  Sentry.init({
    dsn: sentryDsn,
    environment: import.meta.env.MODE,
    release,
    sendDefaultPii: false,
    tracesSampleRate: 0.05,
    beforeSend: scrubClientSentryEvent,
  });
  clientSentryReady = true;
  return true;
}

export function captureClientException(error, extra = {}) {
  if (!import.meta.env.VITE_SENTRY_DSN?.trim()) return;
  Sentry.captureException(error, { extra: scrubClientObject(extra) });
}
