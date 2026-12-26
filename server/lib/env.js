import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { logger } from './logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load root .env only when core platform env vars are not already injected (never override platform env)
const hasPlatformEnv = Boolean(process.env.SUPABASE_URL && process.env.JWT_SECRET);
if (!hasPlatformEnv && process.env.NODE_ENV !== 'test') {
  const rootEnvPath = path.resolve(__dirname, '../../.env');
  if (fs.existsSync(rootEnvPath)) {
    dotenv.config({ path: rootEnvPath, override: false });
  }
}

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    JWT_SECRET: z.string().trim().min(16, 'JWT_SECRET must be at least 16 characters'),
    SUPABASE_URL: z.string().trim().url('SUPABASE_URL must be a valid URL'),
    SUPABASE_SERVICE_ROLE_KEY: z.string().trim().min(1, 'SUPABASE_SERVICE_ROLE_KEY is required'),
    GROQ_API_KEY: z.string().trim().optional().default(''),
    OPENROUTER_API_KEY: z.string().trim().optional().default(''),
    GROQ_GENERATE_REVIEW: z.enum(['true', 'false']).optional().default('false'),
    BREVO_API_KEY: z.string().trim().optional().default(''),
    BREVO_FROM_EMAIL: z.string().trim().optional().default(''),
    OTP_PEPPER: z.string().trim().optional().default(''),
    REDIS_URL: z.string().trim().optional().default(''),
    ALLOWED_ORIGINS: z.string().trim().optional().default(''),
    APP_URL: z.string().trim().optional().default(''),
    ALLOW_VERCEL_PREVIEWS: z.enum(['true', 'false']).optional().default('false'),
    VERCEL_PROJECT_PREFIX: z.string().trim().optional().default(''),
    SENTRY_DSN: z.string().trim().optional().default(''),
    SENTRY_RELEASE: z.string().trim().optional().default(''),
    RENDER_GIT_COMMIT: z.string().trim().optional().default(''),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional().default('info'),
    AI_USER_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(40),
    MAX_ANALYZE_CHARS: z.coerce.number().int().min(1000).default(15000),
    MAX_ASK_CODE_CHARS: z.coerce.number().int().min(1000).default(12000),
    MAX_ASK_QUESTION_CHARS: z.coerce.number().int().min(100).default(1500),
    MAX_CONVERT_CHARS: z.coerce.number().int().min(1000).default(15000),
  })
  .superRefine((val, ctx) => {
    if (!val.GROQ_API_KEY && !val.OPENROUTER_API_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['GROQ_API_KEY'],
        message: 'At least one AI provider key (GROQ_API_KEY or OPENROUTER_API_KEY) is required',
      });
    }
  });

export const validateEnv = () => {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join('.') || 'env'}: ${i.message}`).join('; ');
    const message = `Invalid server environment configuration: ${issues}`;
    logger.fatal({ issues: result.error.issues }, message);
    if (process.env.NODE_ENV === 'test') {
      throw new Error(message);
    }
    process.exit(1);
  }

  if (!result.data.BREVO_API_KEY || !result.data.BREVO_FROM_EMAIL) {
    logger.warn('BREVO_API_KEY or BREVO_FROM_EMAIL is not configured; email OTP routes will return 502.');
  }

  return result.data;
};

export const JWT_SECRET = process.env.JWT_SECRET?.trim();
