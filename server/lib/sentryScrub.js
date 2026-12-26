const SENSITIVE_KEY_PATTERN =
  /^(password|currentpassword|newpassword|otp|otp_hash|token|resettoken|secret|apikey|api_key|authorization|cookie|set-cookie|email|code|original_code|codecontext|prompt|requirements|user_code)$/i;

const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const JWT_REGEX = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const API_KEY_REGEX = /\b(?:gsk_|sk-or-v1-|xsmtpsib-|sb_secret_|sbp_)[A-Za-z0-9_-]{8,}\b/g;

export function scrubString(value) {
  if (typeof value !== 'string') return value;
  return value
    .replace(EMAIL_REGEX, '[REDACTED_EMAIL]')
    .replace(JWT_REGEX, '[REDACTED_JWT]')
    .replace(API_KEY_REGEX, '[REDACTED_KEY]');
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
      ? scrubString(parsed.toString())
      : scrubString(`${parsed.pathname}${parsed.search}`);
  } catch {
    return scrubString(rawUrl);
  }
}

export function scrubObject(value, depth = 0) {
  if (value === null || value === undefined || depth > 5) return value;
  if (typeof value === 'string') return scrubString(value);
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => scrubObject(item, depth + 1));
  if (typeof value !== 'object') return value;

  const cleaned = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      cleaned[key] = '[REDACTED]';
    } else {
      cleaned[key] = scrubObject(val, depth + 1);
    }
  }
  return cleaned;
}

/**
 * Strips emails, passwords, OTPs, tokens, auth headers, request bodies, and user code
 * from Sentry server events before transmission.
 */
export function scrubServerSentryEvent(event) {
  if (!event || typeof event !== 'object') return event;

  if (event.message) {
    event.message = scrubString(event.message);
  }

  if (event.user) {
    const safeId = event.user.id;
    event.user = safeId ? { id: String(safeId) } : undefined;
  }

  if (event.request) {
    if (event.request.url) {
      event.request.url = scrubUrl(event.request.url);
    }
    if (event.request.query_string) {
      event.request.query_string = '[REDACTED]';
    }
    if (event.request.data !== undefined) {
      event.request.data = '[REDACTED]';
    }
    if (event.request.cookies) {
      event.request.cookies = '[REDACTED]';
    }
    if (event.request.headers && typeof event.request.headers === 'object') {
      const nextHeaders = {};
      for (const [k, v] of Object.entries(event.request.headers)) {
        if (/^(authorization|cookie|set-cookie|x-session-id|x-api-key)$/i.test(k)) {
          nextHeaders[k] = '[REDACTED]';
        } else {
          nextHeaders[k] = scrubString(String(v));
        }
      }
      event.request.headers = nextHeaders;
    }
  }

  if (event.extra) {
    event.extra = scrubObject(event.extra);
  }

  if (event.contexts) {
    event.contexts = scrubObject(event.contexts);
  }

  if (Array.isArray(event.breadcrumbs)) {
    event.breadcrumbs = event.breadcrumbs.map((crumb) => ({
      ...crumb,
      message: crumb.message ? scrubString(crumb.message) : crumb.message,
      data: crumb.data ? scrubObject(crumb.data) : crumb.data,
    }));
  }

  if (event.exception?.values) {
    event.exception.values = event.exception.values.map((ex) => ({
      ...ex,
      value: ex.value ? scrubString(ex.value) : ex.value,
    }));
  }

  return event;
}
