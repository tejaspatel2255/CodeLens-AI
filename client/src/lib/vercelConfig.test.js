import { describe, it, expect } from 'vitest';
import { buildVercelConfig } from '../../scripts/generate-vercel-config.mjs';

describe('generate-vercel-config', () => {
  it('includes configured VITE_API_URL origin in connect-src without wildcards', () => {
    const cfg = buildVercelConfig({
      apiUrl: 'https://api.custom-codelens.example.org/v1',
      sentryDsn: 'https://abc123@o456.ingest.sentry.io/789',
      isProd: true,
    });

    const cspHeader = cfg.headers[0].headers.find((h) => h.key === 'Content-Security-Policy');
    expect(cspHeader).toBeTruthy();
    expect(cspHeader.value).toContain('https://api.custom-codelens.example.org');
    expect(cspHeader.value).toContain('https://o456.ingest.sentry.io');
    expect(cspHeader.value).not.toContain('*');
  });

  it('omits Sentry origin from connect-src when VITE_SENTRY_DSN is unset', () => {
    const cfg = buildVercelConfig({
      apiUrl: 'https://api.custom-codelens.example.org',
      sentryDsn: '',
      isProd: true,
    });
    const cspHeader = cfg.headers[0].headers.find((h) => h.key === 'Content-Security-Policy');
    expect(cspHeader.value).not.toContain('sentry.io');
  });

  it('rejects non-https VITE_API_URL in production', () => {
    expect(() =>
      buildVercelConfig({ apiUrl: 'http://localhost:5000', isProd: true })
    ).toThrow(/https:\/\//i);
  });
});
