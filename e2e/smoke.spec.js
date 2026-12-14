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

test.describe('CodeLens AI Smoke Suite', () => {
  test('sign-in page loads with accessible email and password fields', async ({ page }) => {
    await page.goto('/auth?mode=login');
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel(/account password/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /sign in|login/i })).toBeVisible();
  });

  test('guest analyze executes with mocked API and shows AI disclaimer', async ({ page }) => {
    await page.route('**/api/history/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], nextCursor: null, hasMore: false }),
      });
    });

    await page.route('**/api/analyze', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_ANALYSIS),
      });
    });

    await page.goto('/analyze');
    const editor = page.getByRole('textbox', { name: /source code editor/i });
    await editor.fill('function sum(a, b) { return a + b; }');
    await editor.press('Control+Enter');

    await expect(page.getByRole('heading', { name: 'Return sum' })).toBeVisible();
    await expect(page.getByText(/AI can be wrong; review all explanations/i)).toBeVisible();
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
});
