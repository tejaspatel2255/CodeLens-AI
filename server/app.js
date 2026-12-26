import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import * as Sentry from '@sentry/node';
import analyzeRouter from './routes/analyze.js';
import historyRouter from './routes/history.js';
import authRouter from './routes/authRoutes.js';
import generateRouter from './routes/generate.js';
import { supabase } from './lib/supabase.js';
import { logger, attachRequestLogger } from './lib/logger.js';
import { scrubServerSentryEvent } from './lib/sentryScrub.js';
import { getActiveRateLimitStoreType } from './middleware/rateLimiters.js';

let sentryInitialized = false;
export function initServerSentry() {
  const dsn = process.env.SENTRY_DSN?.trim();
  if (dsn && !sentryInitialized) {
    const release =
      process.env.SENTRY_RELEASE?.trim() || process.env.RENDER_GIT_COMMIT?.trim() || undefined;
    Sentry.init({
      dsn,
      environment: process.env.NODE_ENV || 'development',
      release,
      sendDefaultPii: false,
      tracesSampleRate: 0.05,
      beforeSend: scrubServerSentryEvent,
    });
    sentryInitialized = true;
    logger.info({ release: release || 'unset' }, 'Sentry server error reporting enabled');
  }
}

async function defaultReadinessCheck() {
  const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());
  const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY?.trim());
  const aiStatus =
    hasGroq && hasOpenRouter
      ? 'groq+openrouter'
      : hasGroq
      ? 'groq'
      : hasOpenRouter
      ? 'openrouter'
      : 'missing_key';
  let dbOk = false;

  if (process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    try {
      const { error } = await Promise.race([
        supabase.from('codelens_users').select('id').limit(1),
        new Promise((_, reject) => setTimeout(() => reject(new Error('DB readiness timeout')), 3000)),
      ]);
      dbOk = !error;
    } catch {
      dbOk = false;
    }
  }

  return {
    ready: (hasGroq || hasOpenRouter) && dbOk,
    checks: {
      ai: aiStatus,
      database: dbOk ? 'ok' : 'unreachable',
      ratelimitStore: getActiveRateLimitStoreType(),
    },
  };
}

export function createApp({ checkReady = defaultReadinessCheck } = {}) {
  const app = express();
  const isProduction = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.use(compression());
  app.use(attachRequestLogger);

  app.use(
    helmet({
      frameguard: false,
      hsts: isProduction ? { maxAge: 31536000, includeSubDomains: true } : false,
      referrerPolicy: { policy: 'no-referrer' },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const rawOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean)
    : isProduction
      ? []
      : ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:5000'];

  const allowedOrigins = isProduction
    ? rawOrigins.filter((origin) => {
        if (origin.startsWith('https://')) return true;
        logger.warn({ origin }, 'Ignoring non-HTTPS origin in production ALLOWED_ORIGINS');
        return false;
      })
    : rawOrigins;

  const allowVercelPreviews = process.env.ALLOW_VERCEL_PREVIEWS === 'true';
  const vercelProjectPrefix = (process.env.VERCEL_PROJECT_PREFIX || '').trim();
  const vercelPreviewRegex =
    allowVercelPreviews && vercelProjectPrefix
      ? new RegExp(`^https://${vercelProjectPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-[a-z0-9-]+\\.vercel\\.app$`)
      : null;

  app.use(
    cors({
      origin: function (origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        if (vercelPreviewRegex && vercelPreviewRegex.test(origin)) {
          return callback(null, true);
        }
        const corsErr = new Error('Origin not allowed');
        corsErr.statusCode = 403;
        corsErr.isCorsError = true;
        return callback(corsErr, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Session-Id'],
      exposedHeaders: ['Retry-After', 'X-Request-Id'],
      maxAge: 600,
    })
  );

  app.use(express.json({ limit: '100kb' }));

  // Liveness endpoint (process up)
  app.get('/health', (req, res) => {
    res.status(200).json({ status: 'OK', service: 'CodeLens AI Server', requestId: req.id });
  });

  // Readiness endpoint (dependencies reachable)
  app.get('/ready', async (req, res) => {
    try {
      const result = await checkReady();
      if (!result.ready) {
        return res.status(503).json({
          status: 'NOT_READY',
          checks: result.checks,
          requestId: req.id,
        });
      }
      return res.status(200).json({
        status: 'READY',
        checks: result.checks,
        requestId: req.id,
      });
    } catch (err) {
      req.log?.error({ err: err?.message }, 'Readiness check failed');
      return res.status(503).json({
        status: 'NOT_READY',
        checks: { ai: 'unknown', database: 'unreachable', ratelimitStore: getActiveRateLimitStoreType() },
        requestId: req.id,
      });
    }
  });

  // API routes
  app.use('/api/analyze', analyzeRouter);
  app.use('/api/history', historyRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/generate', generateRouter);

  // Catch-all 404 handler
  app.use((req, res) => {
    res.status(404).json({
      error: `Cannot ${req.method} ${req.originalUrl} - Endpoint not found.`,
      requestId: req.id,
    });
  });

  // Global error handler
  app.use((err, req, res, _next) => {
    const requestId = req.id;

    if (err.isCorsError) {
      return res.status(403).json({ error: 'Origin not allowed', requestId });
    }
    if (err.type === 'entity.too.large' || err.status === 413) {
      return res.status(413).json({
        error: 'Request payload is too large. Maximum allowed size is 100KB.',
        requestId,
      });
    }
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON payload.', requestId });
    }

    if (sentryInitialized) {
      Sentry.captureException(err, { tags: { requestId } });
    }

    (req.log || logger).error(
      { err: err?.message, stack: process.env.NODE_ENV === 'production' ? undefined : err?.stack, requestId },
      'Unhandled Server Error'
    );

    const statusCode = err.status || err.statusCode || 500;
    res.status(statusCode).json({
      error:
        process.env.NODE_ENV === 'production'
          ? 'An unexpected internal server error occurred.'
          : err.message || 'Internal Server Error',
      requestId,
    });
  });

  return app;
}
