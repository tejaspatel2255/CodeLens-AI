const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;',
};

const HTML_ESCAPE_REGEX = /[&<>"'`]/g;

/**
 * Escapes HTML special characters (`&`, `<`, `>`, `"`, `'`, `` ` ``).
 * Safely returns an empty string for `null`/`undefined` and coerces other values via `String()`.
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value).replace(HTML_ESCAPE_REGEX, (ch) => HTML_ESCAPE_MAP[ch]);
}
