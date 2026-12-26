import '../lib/env.js';
import * as Sentry from '@sentry/node';
import { initServerSentry } from '../app.js';

const dsn = process.env.SENTRY_DSN?.trim();
if (!dsn) {
  console.error('SENTRY_DSN is not configured in environment/.env. Nothing sent.');
  process.exit(1);
}

initServerSentry();

const eventId = Sentry.withScope((scope) => {
  scope.setTag('source', 'sentry-test-script');
  scope.setTag('requestId', 'verify-001');
  // Intentionally include synthetic sensitive fields to confirm beforeSend scrubs them
  scope.setExtra('email', 'verify-scrub@example.com');
  scope.setExtra('code', 'const secretSourceCode = "should_be_redacted";');
  scope.setExtra('password', 'SuperSecretPassword123!');
  scope.setExtra('token', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0.signature123');
  return Sentry.captureException(new Error('CodeLens Sentry verification event'));
});

const flushed = await Sentry.flush(5000);
console.log(JSON.stringify({ ok: flushed, eventId: eventId || null }));
process.exit(flushed ? 0 : 1);
