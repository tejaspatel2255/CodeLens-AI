import { describe, it, expect } from 'vitest';
import { highlight } from './highlight';

describe('highlight helper', () => {
  it('highlights supported languages and aliases safely', () => {
    const jsHtml = highlight('const x = 42;', 'js');
    expect(jsHtml).toContain('hljs-');

    const pyHtml = highlight('def fib(n):\n  return n', 'python');
    expect(pyHtml).toContain('hljs-');
  });

  it('falls back to escaped plain text for unknown languages and never throws', () => {
    const html = highlight('<img src=x onerror=alert(1)>', 'brainfuck-unknown');
    expect(html).toBe('&lt;img src=x onerror=alert(1)&gt;');
    expect(() => highlight(null, undefined)).not.toThrow();
    expect(highlight(null, undefined)).toBe('');
  });
});
