// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import ErrorBoundary from './ErrorBoundary';
import ConfirmDialog from './ConfirmDialog';
import ToastRegion from './ToastRegion';
import ReportExportMenu from './analyze/ReportExportMenu';
import { buildReportHtml } from '../lib/reportBuilder';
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

describe('ConfirmDialog Accessibility', () => {
  it('traps focus, closes on Escape, and restores focus', () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'Open';
    document.body.appendChild(trigger);
    trigger.focus();

    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    const { unmount } = render(
      <ConfirmDialog
        open={true}
        title="Confirm Share"
        message="Anyone with the link can view this code."
        confirmLabel="Share Publicly"
        cancelLabel="Cancel"
        destructive={true}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });
    const confirmBtn = screen.getByRole('button', { name: 'Share Publicly' });
    expect(document.activeElement).toBe(cancelBtn);

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(confirmBtn);

    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(cancelBtn);

    fireEvent.click(confirmBtn);
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);

    unmount();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });
});

describe('ReportExportMenu & reportBuilder', () => {
  it('builds escaped PDF report HTML with zero unescaped script tags', () => {
    const html = buildReportHtml({
      language: 'JavaScript',
      flow: '<script>alert(1)</script>',
      concepts: [{ name: '<img src=x onerror=alert(1)>' }],
      steps: [{ step: 1, line: '1', title: 'Step', explanation: 'Ok' }],
      bugs: [],
      optimizations: [],
    });
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('triggers Markdown download and Mermaid export via clipboard', async () => {
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-md');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    const onToast = vi.fn();

    render(
      <ReportExportMenu
        currentAnalysis={{
          language: 'Python',
          flow: 'Read -> Print',
          concepts: ['IO'],
          steps: [{ step: 1, title: 'Print', explanation: 'Prints text' }],
          bugs: [],
          optimizations: [],
        }}
        onToast={onToast}
      />
    );

    fireEvent.click(screen.getByRole('menuitem', { name: /Markdown Report/i }));
    expect(createUrl).toHaveBeenCalled();
    expect(anchorClick).toHaveBeenCalled();
    expect(revokeUrl).toHaveBeenCalledWith('blob:mock-md');

    fireEvent.click(screen.getByRole('menuitem', { name: /Mermaid\.js Diagram/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining('graph TD'));
    });

    createUrl.mockRestore();
    revokeUrl.mockRestore();
    anchorClick.mockRestore();
  });
});

describe('ToastRegion Accessibility', () => {
  it('announces status toasts inside an aria-live polite region and supports dismiss', () => {
    const onDismiss = vi.fn();
    render(
      <ToastRegion
        toasts={[
          { id: 't1', message: 'Saved successfully', type: 'info' },
          { id: 't2', message: 'Failed action', type: 'error' },
        ]}
        onDismiss={onDismiss}
      />
    );

    const statuses = screen.getAllByRole('status');
    expect(statuses).toHaveLength(2);
    expect(screen.getByText('Saved successfully')).toBeInTheDocument();
    const dismissButtons = screen.getAllByRole('button', { name: /dismiss notification/i });
    fireEvent.click(dismissButtons[0]);
    expect(onDismiss).toHaveBeenCalledWith('t1');
  });
});

describe('Analyze Page Flows', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    globalThis.IntersectionObserver = class IntersectionObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('submits code to mocked API, renders steps & AI notice, and toggles sharing with confirmation', async () => {
    localStorage.setItem('codelens_auth_token', 'header.payload.signature');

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

    let shareCalledWith = null;
    globalThis.fetch = vi.fn(async (url, opts) => {
      const target = String(url);
      if (target.includes('/api/auth/me')) {
        return new Response(
          JSON.stringify({ user: { id: '11111111-1111-4111-8111-111111111111', email: 'tester@example.com' } }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (target.includes('/api/history/22222222-2222-4222-8222-222222222222/share')) {
        shareCalledWith = JSON.parse(opts.body);
        return new Response(
          JSON.stringify({ isPublic: shareCalledWith.isPublic, shareUrl: '/analyze?id=22222222-2222-4222-8222-222222222222' }),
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

    // Share toggle triggers confirmation dialog, then updates public status
    const shareBtn = screen.getByRole('button', { name: /share/i });
    fireEvent.click(shareBtn);
    const confirmShare = await screen.findByRole('button', { name: /make public/i });
    fireEvent.click(confirmShare);

    await waitFor(() => {
      expect(shareCalledWith).toEqual({ isPublic: true });
    });
  });

  it('loads shared-link view (/analyze?id=...) read-only banner and handles 404 private notice', async () => {
    const sharedId = '33333333-3333-4333-8333-333333333333';
    const missingId = '44444444-4444-4444-8444-444444444444';

    globalThis.fetch = vi.fn(async (url) => {
      const target = String(url);
      if (target.includes(`/api/history/detail/${sharedId}`)) {
        return new Response(
          JSON.stringify({
            id: sharedId,
            language: 'Python',
            summary: 'Shared read-only summary',
            flow: 'Input -> Return',
            steps: [{ step: 1, line: 'return x', title: 'Shared Step', explanation: 'Returns x' }],
            bugs: [],
            optimizations: [],
            concepts: ['Functions'],
            original_code: 'def f(x):\n  return x',
            isPublic: true,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (target.includes(`/api/history/detail/${missingId}`)) {
        return new Response(JSON.stringify({ error: 'Analysis not found' }), {
          status: 404,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ items: [], nextCursor: null, hasMore: false }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={[`/analyze?id=${sharedId}`]}>
        <AppProvider>
          <Analyze />
        </AppProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Shared analysis')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /analyze your own code/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^share$/i })).not.toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter initialEntries={[`/analyze?id=${missingId}`]}>
        <AppProvider>
          <Analyze />
        </AppProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/not found or is private/i)).toBeInTheDocument();
    });
  });
});
