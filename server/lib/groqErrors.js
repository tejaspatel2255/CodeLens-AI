/**
 * Turn provider HTTP error statuses into safe, user-friendly messages without leaking raw provider bodies.
 */
export function formatGroqApiError(status) {
  if (status === 401 || status === 403) {
    return 'AI service authentication failed. Please try again later.';
  }
  if (status === 429) {
    return 'AI service is currently busy. Please wait 30–60 seconds and try again.';
  }
  if (status >= 500) {
    return 'AI service is temporarily unavailable. Please try again shortly.';
  }
  return 'Unable to process AI request right now. Please try again.';
}
