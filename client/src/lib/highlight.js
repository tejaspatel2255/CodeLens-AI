import hljs from 'highlight.js/lib/core';
import 'highlight.js/styles/tokyo-night-dark.css';

import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import java from 'highlight.js/lib/languages/java';
import python from 'highlight.js/lib/languages/python';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import go from 'highlight.js/lib/languages/go';
import rust from 'highlight.js/lib/languages/rust';
import csharp from 'highlight.js/lib/languages/csharp';
import kotlin from 'highlight.js/lib/languages/kotlin';
import sql from 'highlight.js/lib/languages/sql';
import php from 'highlight.js/lib/languages/php';
import xml from 'highlight.js/lib/languages/xml';
import css from 'highlight.js/lib/languages/css';
import json from 'highlight.js/lib/languages/json';
import bash from 'highlight.js/lib/languages/bash';
import plaintext from 'highlight.js/lib/languages/plaintext';

import { escapeHtml } from './escapeHtml';

hljs.registerLanguage('c', c);
hljs.registerLanguage('cpp', cpp);
hljs.registerLanguage('java', java);
hljs.registerLanguage('python', python);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('go', go);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('csharp', csharp);
hljs.registerLanguage('kotlin', kotlin);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('php', php);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('css', css);
hljs.registerLanguage('json', json);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('plaintext', plaintext);

hljs.registerAliases(['js'], { languageName: 'javascript' });
hljs.registerAliases(['ts'], { languageName: 'typescript' });
hljs.registerAliases(['py'], { languageName: 'python' });
hljs.registerAliases(['cs'], { languageName: 'csharp' });
hljs.registerAliases(['sh'], { languageName: 'bash' });
hljs.registerAliases(['html'], { languageName: 'xml' });

const LANGUAGE_ALIASES = {
  'c++': 'cpp',
  'c#': 'csharp',
  js: 'javascript',
  ts: 'typescript',
  py: 'python',
  cs: 'csharp',
  sh: 'bash',
  shell: 'bash',
  html: 'xml',
};

function resolveLanguage(language) {
  if (!language || typeof language !== 'string') return '';
  const key = language.trim().toLowerCase();
  const mapped = LANGUAGE_ALIASES[key] || key;
  return hljs.getLanguage(mapped) ? mapped : '';
}

/**
 * Safely highlights `code` for known languages and falls back to escaped plain text.
 * Never throws on unknown languages or malformed inputs.
 */
export function highlight(code, language) {
  const raw = code === null || code === undefined ? '' : String(code);
  const resolved = resolveLanguage(language);

  try {
    if (resolved) {
      return hljs.highlight(raw, { language: resolved, ignoreIllegals: true }).value;
    }
    return escapeHtml(raw);
  } catch {
    return escapeHtml(raw);
  }
}

/**
 * Applies syntax highlighting to a DOM <code> element safely without throwing.
 */
export function highlightElementSafe(element, code, language) {
  if (!element) return;
  const resolved = resolveLanguage(language);
  element.className = resolved ? `hljs language-${resolved}` : 'hljs';
  element.innerHTML = highlight(code, resolved);
}
