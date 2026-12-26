import { describe, it, expect } from 'vitest';
import { escapeHtml } from './escapeHtml.js';
import { buildReportHtml } from './reportBuilder.js';

describe('escapeHtml', () => {
  it('handles null and undefined safely', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
  });

  it('coerces non-strings via String()', () => {
    expect(escapeHtml(42)).toBe('42');
    expect(escapeHtml(false)).toBe('false');
  });

  it('escapes &, <, >, ", \', and backtick', () => {
    expect(escapeHtml('&<>"\'`')).toBe('&amp;&lt;&gt;&quot;&#39;&#96;');
  });

  it('neutralizes XSS payloads', () => {
    const imgPayload = '<img src=x onerror=alert(1)>';
    expect(escapeHtml(imgPayload)).toBe('&lt;img src=x onerror=alert(1)&gt;');

    const scriptBreakout = '</script><script>alert(1)</script>';
    expect(escapeHtml(scriptBreakout)).toBe('&lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});

describe('buildReportHtml', () => {
  it('escapes hostile payloads across all AI-generated fields and emits no script tags', () => {
    const imgXss = '<img src=x onerror=alert(1)>';
    const scriptXss = '</script><script>alert(1)</script>';
    const quoteXss = '"\' onclick="alert(1)" `test`';

    const html = buildReportHtml({
      language: `JavaScript${scriptXss}`,
      flow: `Flow ${imgXss}`,
      original_code: `const x = "${scriptXss}";`,
      complexity: {
        time: `O(N) ${imgXss}`,
        timeExplanation: `Linear ${quoteXss}`,
        space: `O(1) ${scriptXss}`,
        spaceExplanation: `Constant ${imgXss}`,
        optimalComparison: `Optimal ${quoteXss}`,
      },
      concepts: [
        `Closures ${imgXss}`,
        { name: `Scope ${scriptXss}` },
        null,
      ],
      optimizations: [`Avoid eval ${imgXss}`, null, ''],
      bugs: [
        {
          issue: `XSS ${imgXss}`,
          line: `eval(input) ${scriptXss}`,
          fix: `escapeHtml(input) ${quoteXss}`,
          why: `Prevents injection ${imgXss}`,
        },
      ],
      steps: [
        {
          step: `1${imgXss}`,
          title: `Init ${scriptXss}`,
          line: `const a = ${quoteXss}`,
          explanation: `Assigns ${imgXss}`,
          backend: `Heap ${scriptXss}`,
        },
      ],
    });

    // No executable script tags or unescaped event handlers should appear
    expect(html.toLowerCase()).not.toContain('<script');
    expect(html.toLowerCase()).not.toContain('</script>');
    expect(html.toLowerCase()).not.toContain('<img');
    expect(html).toContain('http-equiv="Content-Security-Policy"');
    expect(html).toContain("default-src 'none'");

    // Escaped versions must be present
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&quot;&#39; onclick=&quot;alert(1)&quot; &#96;test&#96;');
    // Title must also be escaped
    expect(html).toContain('<title>CodeLens AI — Analysis Report (JavaScript&lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt;)</title>');
  });

  it('handles missing or malformed arrays/objects gracefully', () => {
    const html = buildReportHtml({
      language: null,
      concepts: null,
      optimizations: 'not-an-array',
      bugs: [null, 'invalid'],
      steps: undefined,
    });
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Target Language: <strong>Detected</strong>');
  });
});
