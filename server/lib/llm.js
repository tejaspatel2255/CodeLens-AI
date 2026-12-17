import crypto from 'node:crypto';
import { logger } from './logger.js';

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';

export const DEFAULT_GENERATE_MODEL = 'llama-3.3-70b-versatile';
export const DEFAULT_REVIEW_MODEL = 'llama-3.3-70b-versatile';
export const DEFAULT_OPENROUTER_MODEL = 'meta-llama/llama-3.3-70b-instruct';

const MAX_RETRIES = 2;
const MAX_MODEL_TOKENS = 8192;

export class LlmError extends Error {
  constructor(code, statusCode, message, retryAfter = null) {
    super(message);
    this.name = 'LlmError';
    this.code = code;
    this.statusCode = statusCode;
    this.retryAfter = retryAfter;
  }
}

export function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      return;
    }
    const timer = setTimeout(resolve, ms);
    if (!signal) return;
    const onAbort = () => {
      clearTimeout(timer);
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function parseRetryAfterSeconds(response) {
  const header = response?.headers?.get?.('retry-after');
  if (!header) return null;
  const num = Number.parseFloat(header);
  if (!Number.isNaN(num) && num > 0) {
    return Math.ceil(num);
  }
  return null;
}

/**
 * Extract a JSON object from an assistant response string.
 * Handles markdown fences and leading/trailing text.
 */
export function extractJsonFromText(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('Empty model response');
  }

  let clean = rawText.trim();
  // Strip markdown code fences if present
  clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  const firstBrace = clean.indexOf('{');
  const lastBrace = clean.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    clean = clean.slice(firstBrace, lastBrace + 1);
  }

  return JSON.parse(clean);
}

/**
 * Lightweight local JSON repair for slightly truncated objects (unclosed strings/brackets).
 */
export function tryLocalJsonRepair(rawText) {
  if (typeof rawText !== 'string' || !rawText.includes('{')) return null;

  let text = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const start = text.indexOf('{');
  if (start === -1) return null;
  text = text.slice(start);

  // Try direct parse first
  try {
    return JSON.parse(text);
  } catch {
    // Continue to structural closure
  }

  let inString = false;
  let escaped = false;
  const stack = [];

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (ch === '{' || ch === '[') stack.push(ch);
      else if (ch === '}' && stack[stack.length - 1] === '{') stack.pop();
      else if (ch === ']' && stack[stack.length - 1] === '[') stack.pop();
    }
  }

  let repaired = text;
  if (inString) repaired += '"';
  repaired = repaired.replace(/,\s*$/, '');
  while (stack.length > 0) {
    const opener = stack.pop();
    repaired += opener === '{' ? '}' : ']';
  }

  try {
    return JSON.parse(repaired);
  } catch {
    return null;
  }
}

async function fetchWithAttemptTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(500, timeoutMs));
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function callSingleProviderAttempt({
  provider,
  apiKey,
  model,
  messages,
  temperature,
  maxTokens,
  jsonMode,
  timeoutMs,
  requestId,
}) {
  const url = provider === 'groq' ? GROQ_CHAT_URL : OPENROUTER_CHAT_URL;
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider === 'openrouter') {
    const firstAllowedOrigin = (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((o) => o.trim())
      .find(Boolean);
    headers['HTTP-Referer'] = process.env.APP_URL?.trim() || firstAllowedOrigin || 'https://code-lens-ai-gray.vercel.app';
    headers['X-Title'] = 'CodeLens AI';
  }

  const body = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
  };
  if (jsonMode) {
    body.response_format = { type: 'json_object' };
  }

  const response = await fetchWithAttemptTimeout(
    url,
    { method: 'POST', headers, body: JSON.stringify(body) },
    timeoutMs
  );

  if (!response.ok) {
    const rawBody = await response.text().catch(() => '');
    const retryAfterSec = parseRetryAfterSeconds(response);
    logger.error(
      { requestId, provider, status: response.status, model, preview: rawBody.slice(0, 300) },
      'LLM provider HTTP error'
    );
    const err = new Error(`${provider} HTTP ${response.status}`);
    err.httpStatus = response.status;
    err.retryAfter = retryAfterSec;
    err.isRetryable = response.status === 429 || response.status >= 500;
    throw err;
  }

  const data = await response.json();
  const choice = data?.choices?.[0];
  const content = choice?.message?.content;
  const finishReason = choice?.finish_reason || null;

  if (!content || typeof content !== 'string') {
    const err = new Error(`${provider} returned empty content`);
    err.isInvalidOutput = true;
    throw err;
  }

  return { content, finishReason };
}

async function executeProviderWithRetries({
  provider,
  apiKey,
  model,
  messages,
  temperature,
  maxTokens,
  maxModelTokens,
  jsonMode,
  deadlineAt,
  perAttemptTimeoutMs,
  requestId,
}) {
  let currentMaxTokens = maxTokens;
  let bumpedForLength = false;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const remaining = deadlineAt - Date.now();
    if (remaining < 1000) {
      throw new LlmError('TIMEOUT', 504, 'The AI request timed out. Please try again.');
    }

    try {
      const result = await callSingleProviderAttempt({
        provider,
        apiKey,
        model,
        messages,
        temperature,
        maxTokens: currentMaxTokens,
        jsonMode,
        timeoutMs: Math.min(perAttemptTimeoutMs, remaining),
        requestId,
      });

      // Detect truncation via finish_reason === "length"
      if (result.finishReason === 'length') {
        logger.warn({ requestId, provider, currentMaxTokens }, 'LLM output truncated (finish_reason=length)');
        if (!bumpedForLength && currentMaxTokens < maxModelTokens && deadlineAt - Date.now() > 2500) {
          bumpedForLength = true;
          currentMaxTokens = Math.min(maxModelTokens, Math.max(currentMaxTokens + 2048, Math.floor(currentMaxTokens * 1.5)));
          continue;
        }
        // Still truncated: mark for local/LLM repair or fallback
        return { ...result, truncated: true };
      }

      return { ...result, truncated: false };
    } catch (err) {
      if (err.name === 'AbortError') {
        logger.warn({ requestId, provider }, 'LLM attempt timed out');
        const timeoutErr = new LlmError('TIMEOUT', 504, 'The AI request timed out. Please try again.');
        timeoutErr.isRetryable = false;
        throw timeoutErr;
      }

      const isNetworkErr = !err.httpStatus && !err.isInvalidOutput;
      const canRetry = (err.isRetryable || isNetworkErr) && attempt < MAX_RETRIES;

      if (canRetry) {
        const remAfter = deadlineAt - Date.now();
        const backoffMs = err.retryAfter
          ? err.retryAfter * 1000
          : Math.min(1000 * 2 ** attempt, 8000);

        // Only wait if we still have room left in the request deadline budget
        if (backoffMs < remAfter - 1500) {
          logger.warn({ requestId, provider, backoffMs, attempt: attempt + 1, maxRetries: MAX_RETRIES }, 'Retrying LLM attempt');
          await sleep(backoffMs);
          continue;
        }
      }

      throw err;
    }
  }

  throw new LlmError('AI_UNAVAILABLE', 502, 'AI service is temporarily unavailable. Please try again shortly.');
}

async function repairJsonWithModel({ provider, apiKey, model, brokenText, deadlineAt, requestId }) {
  const remaining = deadlineAt - Date.now();
  if (remaining < 2000) return null;

  logger.warn({ requestId, provider }, 'Attempting single JSON repair');
  try {
    const repairResult = await callSingleProviderAttempt({
      provider,
      apiKey,
      model,
      messages: [
        {
          role: 'system',
          content: 'You repair malformed or truncated JSON. Output ONLY a valid JSON object preserving all data.',
        },
        {
          role: 'user',
          content: `Fix this JSON so it is strictly valid:\n\n${brokenText.slice(0, 14000)}`,
        },
      ],
      temperature: 0,
      maxTokens: 4096,
      jsonMode: true,
      timeoutMs: Math.min(15000, remaining),
      requestId,
    });
    return extractJsonFromText(repairResult.content);
  } catch (err) {
    logger.warn({ requestId, err: err.message }, 'JSON repair call failed');
    return null;
  }
}

function mapTerminalError(err) {
  if (err instanceof LlmError) return err;
  if (err?.httpStatus === 429) {
    return new LlmError(
      'RATE_LIMITED',
      429,
      'AI service is currently busy. Please wait a moment and try again.',
      err.retryAfter || 30
    );
  }
  if (err?.isInvalidOutput) {
    return new LlmError('INVALID_OUTPUT', 502, 'The AI returned an unusable answer, please try again');
  }
  if (err?.name === 'AbortError') {
    return new LlmError('TIMEOUT', 504, 'The AI request timed out. Please try again.');
  }
  return new LlmError('AI_UNAVAILABLE', 502, 'AI service is temporarily unavailable. Please try again shortly.');
}

/**
 * Unified JSON completion entrypoint across Groq (primary) and OpenRouter (fallback).
 */
export async function callLlmJson({
  task = 'llm',
  messages,
  temperature = 0.2,
  maxTokens = 4096,
  maxModelTokens = MAX_MODEL_TOKENS,
  deadlineMs = 45000,
  perAttemptTimeoutMs = 25000,
  model = DEFAULT_GENERATE_MODEL,
  validate = null,
  requestId = crypto.randomUUID().slice(0, 8),
}) {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  const openRouterModel = process.env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL;

  if (!groqKey && !openRouterKey) {
    throw new LlmError('AI_UNAVAILABLE', 500, 'AI service is not configured on the server.');
  }

  const deadlineAt = Date.now() + deadlineMs;
  const attempts = [];
  if (groqKey) attempts.push({ provider: 'groq', apiKey: groqKey, model });
  if (openRouterKey) attempts.push({ provider: 'openrouter', apiKey: openRouterKey, model: openRouterModel });

  let lastErr = null;

  for (const target of attempts) {
    if (deadlineAt - Date.now() < 1000) {
      lastErr = lastErr || new LlmError('TIMEOUT', 504, 'The AI request timed out. Please try again.');
      break;
    }

    try {
      logger.info({ requestId, task, provider: target.provider, model: target.model }, 'Calling LLM provider');
      const res = await executeProviderWithRetries({
        provider: target.provider,
        apiKey: target.apiKey,
        model: target.model,
        messages,
        temperature,
        maxTokens,
        maxModelTokens,
        jsonMode: true,
        deadlineAt,
        perAttemptTimeoutMs,
        requestId,
      });

      let parsed;
      try {
        parsed = extractJsonFromText(res.content);
      } catch {
        parsed = tryLocalJsonRepair(res.content);
        if (!parsed) {
          parsed = await repairJsonWithModel({
            provider: target.provider,
            apiKey: target.apiKey,
            model: target.model,
            brokenText: res.content,
            deadlineAt,
            requestId,
          });
        }
      }

      if (!parsed) {
        const parseErr = new LlmError('INVALID_OUTPUT', 502, 'The AI returned an unusable answer, please try again');
        parseErr.isInvalidOutput = true;
        throw parseErr;
      }

      if (validate) {
        try {
          return validate(parsed);
        } catch (schemaErr) {
          logger.warn({ requestId, provider: target.provider, err: schemaErr.message }, 'LLM schema validation failed');
          const repaired = await repairJsonWithModel({
            provider: target.provider,
            apiKey: target.apiKey,
            model: target.model,
            brokenText: JSON.stringify(parsed),
            deadlineAt,
            requestId,
          });
          if (repaired) {
            try {
              return validate(repaired);
            } catch {
              // Fall through to fallback provider
            }
          }
          const invalidErr = new LlmError('INVALID_OUTPUT', 502, 'The AI returned an unusable answer, please try again');
          invalidErr.isInvalidOutput = true;
          throw invalidErr;
        }
      }

      return parsed;
    } catch (err) {
      lastErr = err;
      logger.warn(
        { requestId, provider: target.provider, reason: err.code || err.httpStatus || err.message },
        'LLM provider failed'
      );
      // Continue to fallback provider if available
    }
  }

  throw mapTerminalError(lastErr);
}

/**
 * Unified text completion entrypoint (used by askAssistant) with deadline, retries, and fallback.
 */
export async function callLlmText({
  task = 'ask',
  messages,
  temperature = 0.4,
  maxTokens = 1500,
  deadlineMs = 35000,
  perAttemptTimeoutMs = 20000,
  model = DEFAULT_GENERATE_MODEL,
  requestId = crypto.randomUUID().slice(0, 8),
}) {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  const openRouterModel = process.env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL;

  if (!groqKey && !openRouterKey) {
    throw new LlmError('AI_UNAVAILABLE', 500, 'AI service is not configured on the server.');
  }

  const deadlineAt = Date.now() + deadlineMs;
  const attempts = [];
  if (groqKey) attempts.push({ provider: 'groq', apiKey: groqKey, model });
  if (openRouterKey) attempts.push({ provider: 'openrouter', apiKey: openRouterKey, model: openRouterModel });

  let lastErr = null;

  for (const target of attempts) {
    if (deadlineAt - Date.now() < 1000) {
      lastErr = lastErr || new LlmError('TIMEOUT', 504, 'The AI request timed out. Please try again.');
      break;
    }

    try {
      logger.info({ requestId, task, provider: target.provider, model: target.model }, 'Calling LLM provider');
      const res = await executeProviderWithRetries({
        provider: target.provider,
        apiKey: target.apiKey,
        model: target.model,
        messages,
        temperature,
        maxTokens,
        maxModelTokens: maxTokens,
        jsonMode: false,
        deadlineAt,
        perAttemptTimeoutMs,
        requestId,
      });
      return res.content.trim();
    } catch (err) {
      lastErr = err;
      logger.warn(
        { requestId, provider: target.provider, reason: err.code || err.httpStatus || err.message },
        'LLM provider failed'
      );
    }
  }

  throw mapTerminalError(lastErr);
}
