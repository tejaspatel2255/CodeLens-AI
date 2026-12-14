import { describe, it, expect, vi, afterEach } from 'vitest';
import { safeStorage } from './safeStorage.js';
import { apiFetch, ApiError } from './api.js';
import { parseGithubInput } from '../components/ProjectScannerModal.jsx';

describe('safeStorage', () => {
  it('stores, reads, and removes values without throwing', () => {
    safeStorage.set('test_key', 'hello');
    expect(safeStorage.get('test_key')).toBe('hello');
    safeStorage.remove('test_key');
    expect(safeStorage.get('test_key', 'fallback')).toBe('fallback');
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
});

describe('apiFetch', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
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
});
