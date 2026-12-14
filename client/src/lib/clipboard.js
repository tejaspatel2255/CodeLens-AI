/**
 * Safely copies text to the clipboard with a fallback textarea selection method.
 * Never throws; returns `{ ok: boolean }`.
 */
export async function safeCopy(text) {
  if (!text) return { ok: false };

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return { ok: true };
    }
  } catch {
    // Fall through to execCommand fallback
  }

  try {
    if (typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return { ok: Boolean(copied) };
    }
  } catch {
    // ignore
  }

  return { ok: false };
}

/**
 * Safely reads text from the clipboard if permitted.
 */
export async function safePaste() {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
      const text = await navigator.clipboard.readText();
      return { ok: true, text };
    }
  } catch {
    // Clipboard read blocked
  }
  return { ok: false, text: '' };
}
