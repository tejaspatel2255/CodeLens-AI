import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { validateEnv } from './lib/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Root .env is the single source of truth
dotenv.config({ path: path.resolve(__dirname, '../.env'), override: true });

// Validate environment variables on boot
validateEnv();


import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import analyzeRouter from './routes/analyze.js';
import historyRouter from './routes/history.js';
import authRouter from './routes/authRoutes.js';
import generateRouter from './routes/generate.js';

const app = express();
const PORT = process.env.PORT || 5000;

// Trust reverse proxy headers (required for Render / Vercel rate limiters)
app.set('trust proxy', 1);

const isProduction = process.env.NODE_ENV === 'production';

// Security HTTP headers tailored for a cross-origin JSON API
app.use(helmet({
  frameguard: false,
  hsts: isProduction ? { maxAge: 31536000, includeSubDomains: true } : false,
  referrerPolicy: { policy: 'no-referrer' },
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

// Parse CORS allowed origins from environment variable (https required in production)
const rawOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(o => o.trim().replace(/\/$/, '')).filter(Boolean)
  : (isProduction ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:5000']);

const allowedOrigins = isProduction
  ? rawOrigins.filter((origin) => {
      if (origin.startsWith('https://')) return true;
      console.warn(`⚠️ Ignoring non-HTTPS origin in production ALLOWED_ORIGINS: ${origin}`);
      return false;
    })
  : rawOrigins;

// Optional strict Vercel preview origin matching (only if explicitly enabled with project prefix)
const allowVercelPreviews = process.env.ALLOW_VERCEL_PREVIEWS === 'true';
const vercelProjectPrefix = (process.env.VERCEL_PROJECT_PREFIX || '').trim();
const vercelPreviewRegex =
  allowVercelPreviews && vercelProjectPrefix
    ? new RegExp(`^https://${vercelProjectPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-[a-z0-9-]+\\.vercel\\.app$`)
    : null;

// Enable CORS with exact origin matching (no wildcard *.vercel.app)
app.use(cors({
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
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['Retry-After'],
  maxAge: 600,
}));

// Setup JSON body parsing with explicit 100kb payload limit
app.use(express.json({ limit: '100kb' }));

// Routes
app.use('/api/analyze', analyzeRouter);
app.use('/api/history', historyRouter);
app.use('/api/auth', authRouter);
app.use('/api/generate', generateRouter);

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'OK', service: 'CodeLens AI Server' });
});

// Catch-all 404 handler
app.use((req, res, next) => {
  res.status(404).json({ error: `Cannot ${req.method} ${req.originalUrl} - Endpoint not found.` });
});

// Global error handling middleware
app.use((err, req, res, next) => {
  if (err.isCorsError) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }
  if (err.type === 'entity.too.large' || err.status === 413) {
    return res.status(413).json({ error: 'Request payload is too large. Maximum allowed size is 100KB.' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON payload.' });
  }

  console.error('Unhandled Server Error:', err);
  const statusCode = err.status || err.statusCode || 500;
  res.status(statusCode).json({
    error: process.env.NODE_ENV === 'production'
      ? 'An unexpected internal server error occurred.'
      : err.message || 'Internal Server Error'
  });
});

// Start listening
app.listen(PORT, () => {
  console.log(`🚀 CodeLens AI Server is active and listening on port ${PORT}`);
});




