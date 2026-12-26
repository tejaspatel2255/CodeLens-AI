import { rateLimit, MemoryStore } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { createClient } from 'redis';
import { logger } from '../lib/logger.js';

let redisClient = null;
let redisReady = false;
let redisDegradedWarned = false;

const redisUrl = process.env.REDIS_URL?.trim();

function logRedisFallbackOnce(reason) {
  if (!redisDegradedWarned) {
    redisDegradedWarned = true;
    logger.warn(
      { reason: reason || 'unreachable' },
      'Redis unavailable for rate limiting; falling back to in-memory store.'
    );
  }
}

export function resetRedisFallbackStateForTests() {
  redisDegradedWarned = false;
}

export function getActiveRateLimitStoreType() {
  return redisClient && redisReady ? 'redis' : 'memory';
}

export function buildRedisClientOptions(url) {
  const isTls = typeof url === 'string' && url.startsWith('rediss://');
  return {
    url,
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 5000,
      reconnectStrategy: (retries) => {
        if (retries > 5) {
          return false;
        }
        return Math.min(retries * 500, 3000);
      },
      ...(isTls ? { tls: true } : {}),
    },
  };
}

if (redisUrl) {
  redisClient = createClient(buildRedisClientOptions(redisUrl));
  redisClient.on('ready', () => {
    redisReady = true;
    redisDegradedWarned = false;
  });
  redisClient.on('end', () => {
    redisReady = false;
  });
  redisClient.on('error', (err) => {
    redisReady = false;
    logRedisFallbackOnce(err?.message || 'connection_error');
  });
  redisClient.connect().catch((err) => {
    redisReady = false;
    logRedisFallbackOnce(err?.message || 'connect_failed');
  });
} else if (process.env.NODE_ENV === 'production') {
  logger.warn(
    'REDIS_URL is not configured; using in-memory rate-limit store. Limits will reset on restart and are not shared across instances.'
  );
}

/**
 * Production-safe rate-limit store wrapper:
 * Uses RedisStore when Redis is connected and responsive, and seamlessly falls back
 * to a per-limiter MemoryStore on connection drops or command errors without ever returning 500.
 */
export class ResilientRateLimitStore {
  constructor(
    prefix,
    {
      getClient = () => redisClient,
      isRedisReady = () => Boolean(redisClient && redisReady),
      onFallback = logRedisFallbackOnce,
    } = {}
  ) {
    this.prefix = prefix;
    this.getClient = getClient;
    this.isRedisReady = isRedisReady;
    this.onFallback = onFallback;
    this.memoryStore = new MemoryStore();
    this.redisStore = null;
    this.redisInitPromise = null;
    this.options = null;
  }

  init(options) {
    this.options = options;
    this.memoryStore.init(options);
    if (this.isRedisReady()) {
      void this.ensureRedisStore().catch(() => {});
    }
  }

  async ensureRedisStore() {
    const client = this.getClient();
    if (!client || !this.isRedisReady() || !this.options) {
      return null;
    }

    if (this.redisStore) {
      return this.redisStore;
    }

    if (!this.redisInitPromise) {
      const store = new RedisStore({
        sendCommand: (...args) => client.sendCommand(args),
        prefix: `codelens:rl:${this.prefix}:`,
      });
      this.redisInitPromise = Promise.resolve(store.init(this.options))
        .then(() => {
          this.redisStore = store;
          return store;
        })
        .catch((err) => {
          this.redisStore = null;
          this.onFallback(err?.message || 'redis_init_failed');
          return null;
        })
        .finally(() => {
          this.redisInitPromise = null;
        });
    }

    return this.redisInitPromise;
  }

  handleRedisError(err) {
    this.redisStore = null;
    this.onFallback(err?.message || 'redis_command_failed');
  }

  async get(key) {
    const store = await this.ensureRedisStore();
    if (store) {
      try {
        return await store.get(key);
      } catch (err) {
        this.handleRedisError(err);
      }
    }
    return this.memoryStore.get(key);
  }

  async increment(key) {
    const store = await this.ensureRedisStore();
    if (store) {
      try {
        return await store.increment(key);
      } catch (err) {
        this.handleRedisError(err);
      }
    }
    return this.memoryStore.increment(key);
  }

  async decrement(key) {
    const store = await this.ensureRedisStore();
    if (store) {
      try {
        await store.decrement(key);
        return;
      } catch (err) {
        this.handleRedisError(err);
      }
    }
    await this.memoryStore.decrement(key);
  }

  async resetKey(key) {
    const store = await this.ensureRedisStore();
    if (store) {
      try {
        await store.resetKey(key);
        return;
      } catch (err) {
        this.handleRedisError(err);
      }
    }
    await this.memoryStore.resetKey(key);
  }

  shutdown() {
    this.memoryStore.shutdown?.();
  }
}

const activeStores = [];

export async function closeRateLimiters() {
  for (const store of activeStores) {
    store.shutdown?.();
  }
  if (redisClient && redisClient.isOpen) {
    await redisClient.quit().catch(() => {});
  }
  redisReady = false;
}

function getStore(prefix) {
  if (!redisUrl) return undefined;
  const store = new ResilientRateLimitStore(prefix);
  activeStores.push(store);
  return store;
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
