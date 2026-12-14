// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import ErrorBoundary from './ErrorBoundary';
import Analyze from '../pages/Analyze';
import { AppProvider } from '../context/AppContext';

afterEach(() => {
  cleanup();
});

function ThrowingChild() {
  throw new Error('Synthetic render crash');
}

describe('ErrorBoundary', () => {
  it('catches child render errors and renders the fallback UI', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary title="Test Boundary Error">
        <ThrowingChild />
      </ErrorBoundary>
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Test Boundary Error')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reload page/i })).toBeInTheDocument();
    spy.mockRestore();
  });
});

describe('Analyze Page Happy Path', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    globalThis.IntersectionObserver = class IntersectionObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    localStorage.setItem('codelens_auth_token', 'header.payload.signature');
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('submits code to mocked API and renders summary, steps, and AI notice', async () => {
    const mockAnalysisResponse = {
      id: '22222222-2222-4222-8222-222222222222',
      saved: true,
      language: 'JavaScript',
      summary: 'Computes the sum of two numbers reliably.',
      complexity: { time: 'O(1)', space: 'O(1)' },
      flow: 'Receive a & b -> Return a + b',
      concepts: ['Pure Functions'],
      optimizations: [],
      bugs: [],
      testCases: [],
      auditScorecard: { readability: 9, performance: 9, security: 10 },
      steps: [
        {
          step: 1,
          line: '1',
          title: 'Define add',
          explanation: 'Declares a function taking a and b.',
          backend: 'Allocated on call stack.',
        },
      ],
    };

    globalThis.fetch = vi.fn(async (url, opts) => {
      const target = String(url);
      if (target.includes('/api/auth/me')) {
        return new Response(
          JSON.stringify({ user: { id: '11111111-1111-4111-8111-111111111111', email: 'tester@example.com' } }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (target.includes('/api/history/')) {
        return new Response(JSON.stringify({ items: [], nextCursor: null, hasMore: false }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (target.includes('/api/analyze') && opts?.method === 'POST') {
        return new Response(JSON.stringify(mockAnalysisResponse), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
    });

    render(
      <MemoryRouter initialEntries={['/analyze']}>
        <AppProvider>
          <Analyze />
        </AppProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/auth/me'),
        expect.anything()
      );
    });

    const textbox = await screen.findByRole('textbox', { name: /source code editor/i });
    fireEvent.change(textbox, { target: { value: 'function add(a, b) { return a + b; }' } });

    const analyzeBtn = await screen.findByRole('button', { name: /analyze code/i });
    await waitFor(() => expect(analyzeBtn).not.toBeDisabled());
    fireEvent.click(analyzeBtn);

    await waitFor(() => {
      expect(screen.getByText(/AI can be wrong; review all explanations/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/Define add/i)).toBeInTheDocument();
  });
});
