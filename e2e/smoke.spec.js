import { test, expect } from '@playwright/test';

const SAMPLE_ANALYSIS_ID = '22222222-2222-4222-8222-222222222222';

const MOCK_ANALYSIS = {
  id: SAMPLE_ANALYSIS_ID,
  saved: true,
  language: 'JavaScript',
  summary: 'Sums two inputs and returns the result.',
  complexity: { time: 'O(1)', space: 'O(1)' },
  flow: 'Receive inputs -> Add -> Return sum',
  concepts: ['Arithmetic'],
  optimizations: [],
  bugs: [],
  testCases: [],
  auditScorecard: { readability: 9, performance: 9, security: 10 },
  original_code: 'function sum(a, b) { return a + b; }',
  steps: [
    {
      step: 1,
      line: '1',
      title: 'Return sum',
      explanation: 'Adds a and b and returns immediately.',
      backend: 'Stack frame evaluated.',
    },
  ],
};

test.describe('CodeLens AI E2E Smoke Suite', () => {
  test('sign-in page supports keyboard navigation and shows login error messages', async ({ page }) => {
    await page.route('**/api/auth/login', async (route) => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Invalid email or password.' }),
      });
    });

    await page.goto('/auth?mode=login');
    const emailInput = page.getByLabel(/email/i);
    const passwordInput = page.getByLabel(/account password/i);
    await expect(emailInput).toBeVisible();
    await expect(passwordInput).toBeVisible();

    await emailInput.focus();
    await page.keyboard.type('tester@example.com');
    await page.keyboard.press('Tab'); // Forgot Password? button
    await page.keyboard.press('Tab'); // Account Password input
    await expect(passwordInput).toBeFocused();
    await page.keyboard.type('WrongPass1!');
    await page.keyboard.press('Enter');

    await expect(page.getByText(/Invalid email or password/i)).toBeVisible();
  });

  test('sign-up form enforces password strength constraints interactively', async ({ page }) => {
    await page.goto('/auth?mode=register');
    await page.getByLabel(/email/i).fill('newuser@example.com');
    await page.getByLabel(/secure password/i).fill('weak');

    await expect(page.getByText('8+ Characters')).toBeVisible();
    const submitBtn = page.getByRole('button', { name: /create account|register|sign up/i });
    await expect(submitBtn).toBeDisabled();
  });

  test('guest analyze handles 422 NOT_CODE, 429 Retry-After, share/unshare, and disclaimer', async ({ page }) => {
    let callNum = 0;
    await page.route('**/api/history/**', async (route) => {
      const url = route.request().url();
      if (url.endsWith('/share')) {
        const body = route.request().postDataJSON();
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ isPublic: Boolean(body.isPublic), shareUrl: `/analyze?id=${SAMPLE_ANALYSIS_ID}` }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], nextCursor: null, hasMore: false }),
      });
    });

    await page.route('**/api/analyze', async (route) => {
      callNum += 1;
      if (callNum === 1) {
        return route.fulfill({
          status: 422,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Input does not appear to be programming source code.', code: 'NOT_CODE' }),
        });
      }
      if (callNum === 2) {
        return route.fulfill({
          status: 429,
          headers: { 'Retry-After': '30' },
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Too many requests', code: 'RATE_LIMITED', retryAfter: 30 }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_ANALYSIS),
      });
    });

    await page.goto('/analyze');
    const editor = page.getByRole('textbox', { name: /source code editor/i });

    // 1. 422 NOT_CODE
    await editor.fill('Hello how are you doing today');
    await editor.press('Control+Enter');
    await expect(page.getByText(/does not appear to be programming source code/i)).toBeVisible();

    // 2. 429 RATE_LIMITED with Retry-After hint
    await editor.fill('function sum(a, b) { return a + b; }');
    await editor.press('Control+Enter');
    await expect(page.getByText(/Retry in ~30s/i)).toBeVisible();

    // 3. Successful guest analyze + share & unshare flow
    await editor.press('Control+Enter');
    await expect(page.getByRole('heading', { name: 'Return sum' })).toBeVisible();
    await expect(page.getByText(/AI can be wrong; review all explanations/i)).toBeVisible();

    await page.getByRole('button', { name: /^Share$/i }).click();
    await page.getByRole('button', { name: /Make Public/i }).click();
    await expect(page.getByRole('button', { name: /^Unshare$/i })).toBeVisible();

    await page.getByRole('button', { name: /^Unshare$/i }).click();
    await expect(page.getByRole('button', { name: /^Share$/i })).toBeVisible();
  });

  test('shared-link view displays read-only shared analysis banner', async ({ page }) => {
    await page.route(`**/api/history/detail/${SAMPLE_ANALYSIS_ID}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...MOCK_ANALYSIS, isPublic: true }),
      });
    });

    await page.goto(`/analyze?id=${SAMPLE_ANALYSIS_ID}`);
    await expect(page.getByText('Shared analysis', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Analyze your own code/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Return sum' })).toBeVisible();
  });

  test('all core routes load with zero console errors or CSP violations', async ({ page }) => {
    const consoleErrors = [];
    const cspViolations = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.addInitScript(() => {
      window.__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (e) => {
        window.__cspViolations.push(`${e.violatedDirective}: ${e.blockedURI}`);
      });
    });

    for (const route of ['/', '/analyze', '/generate', '/history', '/auth', '/privacy', '/terms']) {
      await page.goto(route);
      await page.waitForLoadState('domcontentloaded');
      const routeCsp = await page.evaluate(() => window.__cspViolations || []);
      cspViolations.push(...routeCsp);
    }

    expect(consoleErrors).toEqual([]);
    expect(cspViolations).toEqual([]);
  });
});
