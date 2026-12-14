import {
  callLlmJson,
  sleep,
  extractJsonFromText,
  DEFAULT_GENERATE_MODEL,
  DEFAULT_REVIEW_MODEL,
} from './llm.js';

export { sleep, DEFAULT_GENERATE_MODEL, DEFAULT_REVIEW_MODEL };

export const parseGroqJsonContent = extractJsonFromText;

export async function groqJsonCompletion({
  messages,
  temperature = 0.15,
  max_tokens = 4096,
  model = DEFAULT_GENERATE_MODEL,
}) {
  return callLlmJson({
    task: 'legacy',
    messages,
    temperature,
    maxTokens: max_tokens,
    model,
  });
}
