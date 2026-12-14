import { validateEnv } from './lib/env.js';
import { logger } from './lib/logger.js';
import { createApp, initServerSentry } from './app.js';
import { closeRateLimiters } from './middleware/rateLimiters.js';

// Load optional root .env cleanly and validate config with Zod
const env = validateEnv();
initServerSentry();

const app = createApp();
const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, nodeEnv: env.NODE_ENV }, 'CodeLens AI Server listening');
});

let shuttingDown = false;
async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutdown signal received; closing HTTP server');

  const forceTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  server.close(async () => {
    await closeRateLimiters();
    clearTimeout(forceTimer);
    logger.info('HTTP server closed cleanly');
    process.exit(0);
  });
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
