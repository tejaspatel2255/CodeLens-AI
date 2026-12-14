import { z } from 'zod';

const boundedString = (maxLen, fallback = '') =>
  z.preprocess(
    (val) => {
      if (val === null || val === undefined) return fallback;
      const str = typeof val === 'string' ? val : String(val);
      return str.length > maxLen ? str.slice(0, maxLen) : str;
    },
    z.string()
  );

const stringArray = (maxItems, maxItemLen) =>
  z.preprocess(
    (val) => (Array.isArray(val) ? val.slice(0, maxItems) : []),
    z.array(boundedString(maxItemLen))
  );

const conceptArraySchema = z.preprocess(
  (val) => {
    if (!Array.isArray(val)) return [];
    return val
      .slice(0, 20)
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object' && item.name !== undefined) {
          return String(item.name).trim();
        }
        return '';
      })
      .filter(Boolean);
  },
  z.array(boundedString(120))
);

const stepSchema = z
  .object({
    step: z.coerce.number().int().min(1).catch(1),
    line: boundedString(1000, ''),
    title: boundedString(300, 'Execution Step'),
    explanation: boundedString(2500, ''),
    backend: boundedString(2500, ''),
    analogy: boundedString(1200, ''),
    variables: z
      .preprocess(
        (val) => {
          if (!val || typeof val !== 'object' || Array.isArray(val)) return undefined;
          const out = {};
          for (const [k, v] of Object.entries(val).slice(0, 30)) {
            out[String(k).slice(0, 80)] =
              v === null || v === undefined ? '' : String(v).slice(0, 300);
          }
          return out;
        },
        z.record(z.string(), z.string()).optional()
      ),
  })
  .strip();

const bugSchema = z
  .object({
    line: boundedString(1000, ''),
    issue: boundedString(1000, 'Potential issue'),
    fix: boundedString(1000, ''),
    why: boundedString(1500, ''),
  })
  .strip();

const testCaseSchema = z
  .object({
    name: boundedString(200, 'Test Case'),
    input: boundedString(1000, ''),
    expectedOutput: boundedString(1000, ''),
    explanation: boundedString(1500, ''),
  })
  .strip();

const auditScorecardSchema = z
  .object({
    securityScore: z.coerce.number().min(0).max(100).catch(80),
    qualityScore: z.coerce.number().min(0).max(100).catch(80),
    securityVulnerabilities: z.preprocess(
      (val) => (Array.isArray(val) ? val.slice(0, 20) : []),
      z.array(
        z
          .object({
            severity: boundedString(40, 'Medium'),
            title: boundedString(200, 'Security Finding'),
            description: boundedString(1500, ''),
            recommendation: boundedString(1500, ''),
          })
          .strip()
      )
    ),
    refactoringSuggestions: z.preprocess(
      (val) => (Array.isArray(val) ? val.slice(0, 20) : []),
      z.array(
        z
          .object({
            principle: boundedString(120, 'Clean Code'),
            suggestion: boundedString(1500, ''),
          })
          .strip()
      )
    ),
  })
  .strip();

export const analyzeResultSchema = z
  .object({
    language: boundedString(80, 'Plain Text'),
    summary: boundedString(2000, ''),
    steps: z.preprocess(
      (val) => (Array.isArray(val) ? val.slice(0, 60) : []),
      z.array(stepSchema)
    ),
    flow: boundedString(4000, ''),
    bugs: z.preprocess(
      (val) => (Array.isArray(val) ? val.slice(0, 30) : []),
      z.array(bugSchema)
    ),
    optimizations: stringArray(20, 800),
    concepts: conceptArraySchema,
    complexity: z
      .object({
        time: boundedString(120, 'N/A'),
        space: boundedString(120, 'N/A'),
        timeExplanation: boundedString(1000, ''),
        spaceExplanation: boundedString(1000, ''),
        optimalComparison: boundedString(500, ''),
      })
      .strip()
      .optional(),
    testCases: z.preprocess(
      (val) => (Array.isArray(val) ? val.slice(0, 20) : []),
      z.array(testCaseSchema)
    ),
    auditScorecard: auditScorecardSchema.optional(),
  })
  .strip();

export const generateResultSchema = z
  .object({
    language: boundedString(80, 'Unknown'),
    code: z.preprocess(
      (val) => (typeof val === 'string' ? val.trim().slice(0, 50000) : ''),
      z.string().min(1, 'Generated code cannot be empty')
    ),
    explanation: boundedString(6000, ''),
    complexity: z
      .object({
        time: boundedString(120, 'N/A'),
        space: boundedString(120, 'N/A'),
      })
      .strip()
      .default({ time: 'N/A', space: 'N/A' }),
  })
  .strip();

export const convertResultSchema = z
  .object({
    convertedCode: z.preprocess(
      (val) => (typeof val === 'string' ? val.trim().slice(0, 50000) : ''),
      z.string().min(1, 'Converted code cannot be empty')
    ),
    explanation: boundedString(4000, ''),
    targetLanguage: boundedString(80, ''),
  })
  .strip();

export function validateAnalyzeResult(raw) {
  const parsed = analyzeResultSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error('Analyze result failed schema validation');
  }
  const data = parsed.data;
  if (!Array.isArray(data.steps) || data.steps.length === 0) {
    throw new Error('Analyze result must contain at least one step');
  }
  // Ensure sequential positive step numbers if missing/duplicated
  data.steps = data.steps.map((s, idx) => ({
    ...s,
    step: Number.isFinite(s.step) && s.step > 0 ? s.step : idx + 1,
  }));
  return data;
}

export function validateGenerateResult(raw) {
  const parsed = generateResultSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error('Generate result failed schema validation');
  }
  return parsed.data;
}

export function validateConvertResult(raw) {
  const parsed = convertResultSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error('Convert result failed schema validation');
  }
  return parsed.data;
}
