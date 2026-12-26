import '../lib/env.js';
import { callLlmJson, DEFAULT_GENERATE_MODEL } from '../lib/llm.js';
import { validateAnalyzeResult } from '../lib/schemas.js';
import systemPrompt from '../prompts/systemPrompt.js';

function buildSample15kProgram() {
  const header = '// 15,000-char synthetic benchmark program\nfunction summarizeMetric(values) {\n  return values.reduce((acc, v) => acc + v, 0);\n}\n\n';
  const unit =
    'export function processBatchItem(id, items) {\n  if (!Array.isArray(items) || items.length === 0) return { id, total: 0 };\n  let total = 0;\n  for (let i = 0; i < items.length; i += 1) {\n    total += Number(items[i]) || 0;\n  }\n  return { id, total, average: total / items.length };\n}\n\n';
  let out = header;
  let idx = 0;
  while (out.length + unit.length <= 15000) {
    out += unit.replace('processBatchItem', `processBatchItem_${idx}`);
    idx += 1;
  }
  return out;
}

const realGroqKey = process.env.GROQ_API_KEY?.trim() || '';
const realOpenRouterKey = process.env.OPENROUTER_API_KEY?.trim() || '';

if (!realOpenRouterKey) {
  console.error(JSON.stringify({ ok: false, error: 'OPENROUTER_API_KEY is required to test fallback.' }));
  process.exit(1);
}

const smallCode = 'function add(a, b) {\n  return a + b;\n}';

// Step A: Force Groq failure with an invalid key and confirm OpenRouter answers cleanly
const fallbackStart = Date.now();
let fallbackOk = false;
let fallbackSteps = 0;
process.env.GROQ_API_KEY = 'gsk_invalid_fallback_verification_key';

try {
  const fallbackResult = await callLlmJson({
    task: 'fallback-verify',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: `Language Hint: JavaScript\n\n<user_code>\n${smallCode}\n</user_code>` },
    ],
    temperature: 0.2,
    maxTokens: 2500,
    deadlineMs: 45000,
    perAttemptTimeoutMs: 20000,
    model: process.env.GROQ_GENERATE_MODEL?.trim() || DEFAULT_GENERATE_MODEL,
    validate: validateAnalyzeResult,
    requestId: 'verify-fb',
  });
  fallbackOk = Array.isArray(fallbackResult?.steps) && fallbackResult.steps.length > 0;
  fallbackSteps = fallbackResult?.steps?.length || 0;
} finally {
  process.env.GROQ_API_KEY = realGroqKey;
}

const fallbackDurationMs = Date.now() - fallbackStart;
console.log(
  JSON.stringify({
    step: 'groq_invalid_key_openrouter_fallback',
    ok: fallbackOk,
    stepsCount: fallbackSteps,
    durationMs: fallbackDurationMs,
  })
);

// Step B: Time a ~15,000-character sample analysis and confirm JSON + schema validation
const largeProgram = buildSample15kProgram();
const maxChars = Number.parseInt(process.env.MAX_ANALYZE_CHARS, 10) || 15000;
const payload = largeProgram.slice(0, maxChars);

const largeStart = Date.now();
const largeResult = await callLlmJson({
  task: 'large-verify',
  messages: [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: `Language Hint: JavaScript\n\n<user_code>\n${payload}\n</user_code>` },
  ],
  temperature: 0.2,
  maxTokens: 6000,
  maxModelTokens: 8192,
  deadlineMs: 45000,
  perAttemptTimeoutMs: 25000,
  model: process.env.GROQ_GENERATE_MODEL?.trim() || DEFAULT_GENERATE_MODEL,
  validate: validateAnalyzeResult,
  requestId: 'verify-15k',
});

const largeDurationMs = Date.now() - largeStart;
const largeOk = Array.isArray(largeResult?.steps) && largeResult.steps.length > 0;

console.log(
  JSON.stringify({
    step: 'max_budget_program_analyze',
    ok: largeOk,
    inputChars: payload.length,
    stepsCount: largeResult?.steps?.length || 0,
    schemaValidated: true,
    durationMs: largeDurationMs,
  })
);

process.exit(fallbackOk && largeOk ? 0 : 1);
