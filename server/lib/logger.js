import pino from 'pino';
import crypto from 'crypto';

const isTest = process.env.NODE_ENV === 'test';

export const logger = pino({
  level: process.env.LOG_LEVEL || (isTest ? 'silent' : 'info'),
  base: {
    service: 'codelens-api',
    env: process.env.NODE_ENV || 'development',
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-session-id"]',
      'headers.authorization',
      'headers.cookie',
      'password',
      'newPassword',
      'password_hash',
      'pending_password_hash',
      'token',
      'resetToken',
      'otp',
      'otp_hash',
      'apiKey',
      'api_key',
      'secret',
      '*.password',
      '*.newPassword',
      '*.password_hash',
      '*.pending_password_hash',
      '*.token',
      '*.resetToken',
      '*.otp',
      '*.otp_hash',
      '*.apiKey',
      '*.api_key',
      '*.secret',
      '*.authorization',
    ],
    censor: '[REDACTED]',
  },
});

const SAFE_REQUEST_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * Attach a unique requestId (and response X-Request-Id header) + scoped child logger,
 * and emit a single concise access log line when the response finishes.
 */
export const attachRequestLogger = (req, res, next) => {
  const incomingId = typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'].trim() : '';
  const requestId = SAFE_REQUEST_ID_RE.test(incomingId) ? incomingId : crypto.randomUUID();

  req.id = requestId;
  req.log = logger.child({ requestId });
  res.setHeader('X-Request-Id', requestId);

  const startedAt = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const rawPath = (req.originalUrl || req.url || '').split('?')[0];
    const pathOnly = rawPath.replace(
      /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi,
      '/[REDACTED]'
    );
    logger.info(
      {
        requestId,
        method: req.method,
        path: pathOnly,
        statusCode: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
      },
      `${req.method} ${pathOnly} -> ${res.statusCode}`
    );
  });

  next();
};
