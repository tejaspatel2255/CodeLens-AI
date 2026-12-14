import { rateLimit } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { createClient } from 'redis';
import { logger } from '../lib/logger.js';

let redisClient = null;
const redisUrl = process.env.REDIS_URL?.trim();

if (redisUrl) {
  redisClient = createClient({ url: redisUrl });
  redisClient.on('error', (err) => {
    logger.error({ err: err?.message || 'connection_error' }, 'Redis rate-limit client error');
  });
  redisClient.connect().catch((err) => {
    logger.error({ err: err?.message || 'connection_error' }, 'Failed to connect Redis rate-limit client');
  });
} else if (process.env.NODE_ENV === 'production') {
  logger.warn(
    'REDIS_URL is not configured; using in-memory rate-limit store. Limits will reset on restart and are not shared across instances.'
  );
}

export async function closeRateLimiters() {
  if (redisClient && redisClient.isOpen) {
    await redisClient.quit().catch(() => {});
  }
}

function getStore(prefix) {
  if (!redisClient) return undefined;
  return new RedisStore({
    sendCommand: (...args) => redisClient.sendCommand(args),
    prefix: `codelens:rl:${prefix}:`,
  });
}

function normalizeEmail(req) {
  return req.body?.email?.toString().trim().toLowerCase() || '';
}

function formatWaitText(seconds) {
  if (seconds >= 60) {
    const mins = Math.ceil(seconds / 60);
    return `${mins} minute${mins === 1 ? '' : 's'}`;
  }
  return `${seconds} second${seconds === 1 ? '' : 's'}`;
}

function createLimitHandler(actionLabel) {
  return (req, res, _next, options) => {
    const resetMs = req.rateLimit?.resetTime
      ? req.rateLimit.resetTime.getTime() - Date.now()
      : options.windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil(resetMs / 1000));
    const waitText = formatWaitText(retryAfterSeconds);

    res.setHeader('Retry-After', String(retryAfterSeconds));
    return res.status(options.statusCode).json({
      error: `Too many ${actionLabel}. Please wait ${waitText} before trying again.`,
      retryAfterSeconds,
    });
  };
}

function buildLimiter({ prefix, windowMs, max, keyGenerator, skip, skipFailedRequests = false, requestWasSuccessful, actionLabel }) {
  return rateLimit({
    windowMs,
    max,
    store: getStore(prefix),
    keyGenerator,
    skip,
    skipFailedRequests,
    requestWasSuccessful,
    validate: { default: false },
    standardHeaders: true,
    legacyHeaders: false,
    handler: createLimitHandler(actionLabel),
  });
}

// 1. AI Rate Limiter: max 10 requests per 10 minutes per IP (backstop)
export const aiLimiter = buildLimiter({
  prefix: 'ai-ip',
  windowMs: 10 * 60 * 1000,
  max: 10,
  actionLabel: 'AI requests from this IP',
});

// 1b. Authenticated Per-User AI Rate Limiter: configurable via AI_USER_RATE_LIMIT_MAX (default 40/hour)
// 5xx/502 invalid AI responses do not burn the user's quota.
const parsedUserAiMax = parseInt(process.env.AI_USER_RATE_LIMIT_MAX, 10);
const userAiMax = Number.isFinite(parsedUserAiMax) && parsedUserAiMax > 0 ? parsedUserAiMax : 40;

export const userAiLimiter = buildLimiter({
  prefix: 'ai-user',
  windowMs: 60 * 60 * 1000,
  max: userAiMax,
  skip: (req) => !req.user?.id,
  skipFailedRequests: true,
  requestWasSuccessful: (_req, res) => res.statusCode < 500,
  keyGenerator: (req) => req.user?.id || req.ip,
  actionLabel: 'AI requests for your account',
});

// 2. Login Limiter: 10 per 15 min keyed by IP + normalized email
export const loginLimiter = buildLimiter({
  prefix: 'auth-login',
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => {
    const email = normalizeEmail(req);
    return email ? `${req.ip}:${email}` : req.ip;
  },
  actionLabel: 'login attempts',
});

// 3. Signup Limiters: 5 per hour per IP AND 3 per hour per email
export const signupIpLimiter = buildLimiter({
  prefix: 'auth-signup-ip',
  windowMs: 60 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => req.ip,
  actionLabel: 'signup attempts from this IP',
});

export const signupEmailLimiter = buildLimiter({
  prefix: 'auth-signup-email',
  windowMs: 60 * 60 * 1000,
  max: 3,
  keyGenerator: (req) => normalizeEmail(req) || req.ip,
  actionLabel: 'signup attempts for this email',
});

// 4. Resend OTP / Forgot Password Limiter: 3 per 15 min per email
export const resendForgotLimiter = buildLimiter({
  prefix: 'auth-resend-forgot',
  windowMs: 15 * 60 * 1000,
  max: 3,
  keyGenerator: (req) => normalizeEmail(req) || req.ip,
  actionLabel: 'code requests for this email',
});

// 5. Verify OTP Limiter: 5 per 15 min per email
export const verifyOtpLimiter = buildLimiter({
  prefix: 'auth-verify-otp',
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => normalizeEmail(req) || req.ip,
  actionLabel: 'OTP verification attempts for this email',
});

// 6. Reset Password Limiter: 5 per 15 min per IP
export const resetPasswordLimiter = buildLimiter({
  prefix: 'auth-reset-password',
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => req.ip,
  actionLabel: 'password reset attempts',
});
