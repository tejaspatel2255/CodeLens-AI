// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { safeStorage } from './safeStorage.js';
import { apiFetch, setUnauthorizedHandler } from './api.js';
import { parseGithubInput } from '../components/ProjectScannerModal.jsx';

describe('safeStorage', () => {
  it('stores, reads, and removes values without throwing', () => {
    safeStorage.set('test_key', 'hello');
    expect(safeStorage.get('test_key')).toBe('hello');
    safeStorage.remove('test_key');
    expect(safeStorage.get('test_key', 'fallback')).toBe('fallback');
  });

  it('falls back to in-memory storage when localStorage throws', () => {
    const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    const remSpy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    safeStorage.set('mem_key', 'mem_val');
    expect(safeStorage.get('mem_key')).toBe('mem_val');
    safeStorage.remove('mem_key');
    expect(safeStorage.get('mem_key', 'empty')).toBe('empty');

    getSpy.mockRestore();
    setSpy.mockRestore();
    remSpy.mockRestore();
  });
});

describe('parseGithubInput', () => {
  it('parses owner/repo, full URLs, .git suffix, and /tree/branch/subpath', () => {
    expect(parseGithubInput('facebook/react')).toEqual({
      owner: 'facebook',
      repo: 'react',
      branchHint: null,
      subPath: '',
    });

    expect(parseGithubInput('https://github.com/tejaspatel2255/CodeLens-AI.git')).toEqual({
      owner: 'tejaspatel2255',
      repo: 'CodeLens-AI',
      branchHint: null,
      subPath: '',
    });

    expect(parseGithubInput('https://github.com/owner/repo/tree/develop/src/utils')).toEqual({
      owner: 'owner',
      repo: 'repo',
      branchHint: 'develop',
      subPath: 'src/utils',
    });

    expect(parseGithubInput('invalid')).toBeNull();
  });

  it('strips .git suffix on deep branch URLs cleanly', () => {
    expect(parseGithubInput('https://github.com/org/project.git/tree/main/lib')).toEqual({
      owner: 'org',
      repo: 'project',
      branchHint: 'main',
      subPath: 'lib',
    });
  });
});

describe('apiFetch', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    setUnauthorizedHandler(null);
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    vi.restoreAllMocks();
  });

  it('normalizes 429 rate-limit errors with retryAfter', async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'Too many requests', code: 'RATE_LIMITED', retryAfter: 45 }), {
        status: 429,
        headers: { 'content-type': 'application/json', 'Retry-After': '45' },
      })
    );

    await expect(
      apiFetch('https://api.example.com/test', { includeAuth: false })
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 429,
      code: 'RATE_LIMITED',
      retryAfter: 45,
    });
  });

  it('invokes unauthorizedHandler on 401 when a token is stored unless skipUnauthorizedHandler is true', async () => {
    const onUnauth = vi.fn();
    setUnauthorizedHandler(onUnauth);
    safeStorage.set('codelens_auth_token', 'fake.jwt.token');
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'Expired' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      })
    );

    await expect(apiFetch('https://api.example.com/me', { includeAuth: true })).rejects.toMatchObject({ status: 401 });
    expect(onUnauth).toHaveBeenCalledTimes(1);

    await expect(
      apiFetch('https://api.example.com/me', { includeAuth: true, skipUnauthorizedHandler: true })
    ).rejects.toMatchObject({ status: 401 });
    expect(onUnauth).toHaveBeenCalledTimes(1);
    safeStorage.remove('codelens_auth_token');
  });

  it('rejects immediately with OFFLINE when navigator.onLine is false', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    await expect(
      apiFetch('https://api.example.com/test', { includeAuth: false })
    ).rejects.toMatchObject({ name: 'ApiError', code: 'OFFLINE', status: 0 });
  });

  it('normalizes request timeout to 504 TIMEOUT', async () => {
    globalThis.fetch = vi.fn((_url, init) => {
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          const abortErr = new Error('Aborted');
          abortErr.name = 'AbortError';
          reject(abortErr);
        });
      });
    });

    await expect(
      apiFetch('https://api.example.com/slow', { includeAuth: false, timeoutMs: 25 })
    ).rejects.toMatchObject({ name: 'ApiError', code: 'TIMEOUT', status: 504 });
  });
});
