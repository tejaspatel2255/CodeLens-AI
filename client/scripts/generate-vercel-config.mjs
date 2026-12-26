import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDir = path.resolve(__dirname, '..');

function parseEnvFile(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    out[key] = val;
  }
  return out;
}

export function buildVercelConfig({ apiUrl, sentryDsn = '', isProd = true } = {}) {
  const rawApi = String(apiUrl || '').trim();
  if (!rawApi) {
    throw new Error('Build aborted: VITE_API_URL is required to generate Content-Security-Policy.');
  }

  let parsedApi;
  try {
    parsedApi = new URL(rawApi);
  } catch {
    throw new Error(`Build aborted: VITE_API_URL ("${rawApi}") is not a valid URL.`);
  }

  if (isProd && parsedApi.protocol !== 'https:') {
    throw new Error(`Build aborted: VITE_API_URL must use https:// in production (got "${rawApi}").`);
  }

  const connectSources = ["'self'", parsedApi.origin, 'https://api.github.com', 'https://raw.githubusercontent.com'];

  const rawSentry = String(sentryDsn || '').trim();
  if (rawSentry) {
    try {
      const parsedSentry = new URL(rawSentry);
      if (!connectSources.includes(parsedSentry.origin)) {
        connectSources.push(parsedSentry.origin);
      }
    } catch {
      throw new Error('Build aborted: VITE_SENTRY_DSN is not a valid URL.');
    }
  }

  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data:",
    `connect-src ${connectSources.join(' ')}`,
    "frame-src 'self' blob:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');

  return {
    framework: 'vite',
    installCommand: 'npm ci',
    buildCommand: 'npm run build',
    outputDirectory: 'dist',
    headers: [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ],
    rewrites: [{ source: '/(.*)', destination: '/index.html' }],
  };
}

export function buildRobotsTxt(canonicalUrl) {
  const base = canonicalUrl.replace(/\/$/, '');
  return `User-agent: *\nAllow: /\nSitemap: ${base}/sitemap.xml\n`;
}

export function buildSitemapXml(canonicalUrl) {
  const base = canonicalUrl.replace(/\/$/, '');
  const routes = ['/', '/analyze', '/generate', '/history', '/auth', '/privacy', '/terms'];
  const urls = routes
    .map((route) => `  <url>\n    <loc>${base}${route}</loc>\n  </url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function buildSecurityTxt({ contactEmail = '', canonicalUrl = 'https://code-lens-ai-gray.vercel.app' } = {}) {
  const cleanBase = String(canonicalUrl || 'https://code-lens-ai-gray.vercel.app').trim().replace(/\/$/, '');
  const mail = String(contactEmail || '').trim();
  const contactLine = mail ? `Contact: mailto:${mail}` : `Contact: ${cleanBase}/privacy`;
  const expires = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  return `${contactLine}\nCanonical: ${cleanBase}/.well-known/security.txt\nExpires: ${expires}\nPreferred-Languages: en\n`;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const localEnv = {
    ...parseEnvFile(path.resolve(clientDir, '../.env')),
    ...parseEnvFile(path.resolve(clientDir, '.env')),
    ...process.env,
  };

  const isProd =
    localEnv.NODE_ENV === 'production' ||
    localEnv.VERCEL === '1' ||
    localEnv.CI === 'true' ||
    !String(localEnv.VITE_API_URL || '').includes('localhost');

  const config = buildVercelConfig({
    apiUrl: localEnv.VITE_API_URL,
    sentryDsn: localEnv.VITE_SENTRY_DSN,
    isProd,
  });

  fs.writeFileSync(path.resolve(clientDir, 'vercel.json'), `${JSON.stringify(config, null, 2)}\n`, 'utf8');

  const canonicalUrl = (localEnv.VITE_CANONICAL_URL || 'https://code-lens-ai-gray.vercel.app').trim().replace(/\/$/, '');
  const publicDir = path.resolve(clientDir, 'public');
  fs.writeFileSync(path.resolve(publicDir, 'robots.txt'), buildRobotsTxt(canonicalUrl), 'utf8');
  fs.writeFileSync(path.resolve(publicDir, 'sitemap.xml'), buildSitemapXml(canonicalUrl), 'utf8');

  const wellKnownDir = path.resolve(publicDir, '.well-known');
  fs.mkdirSync(wellKnownDir, { recursive: true });
  fs.writeFileSync(
    path.resolve(wellKnownDir, 'security.txt'),
    buildSecurityTxt({ contactEmail: localEnv.VITE_CONTACT_EMAIL, canonicalUrl }),
    'utf8'
  );
}
