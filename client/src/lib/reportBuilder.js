import { escapeHtml } from './escapeHtml.js';

function asArray(val) {
  return Array.isArray(val) ? val : [];
}

function normalizeConcept(concept) {
  if (concept === null || concept === undefined) return '';
  if (typeof concept === 'string') return concept;
  if (typeof concept === 'object' && concept.name !== undefined) {
    return String(concept.name);
  }
  return String(concept);
}

/**
 * Builds an XSS-safe standalone HTML document string for printing/exporting an analysis report.
 * Contains no inline <script> tags and escapes every interpolated value.
 */
export function buildReportHtml(analysis) {
  const safeAnalysis = analysis && typeof analysis === 'object' ? analysis : {};
  const language = escapeHtml(safeAnalysis.language || 'Code');
  const displayLanguage = escapeHtml(safeAnalysis.language || 'Detected');
  const generatedAt = escapeHtml(new Date().toLocaleString());

  const complexity =
    safeAnalysis.complexity && typeof safeAnalysis.complexity === 'object'
      ? safeAnalysis.complexity
      : null;

  const concepts = asArray(safeAnalysis.concepts)
    .map(normalizeConcept)
    .map((c) => c.trim())
    .filter(Boolean);

  const optimizations = asArray(safeAnalysis.optimizations).filter(
    (opt) => opt !== null && opt !== undefined && String(opt).trim() !== ''
  );

  const bugs = asArray(safeAnalysis.bugs).filter((b) => b && typeof b === 'object');
  const steps = asArray(safeAnalysis.steps).filter((s) => s && typeof s === 'object');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;" />
  <title>CodeLens AI — Analysis Report (${language})</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; padding: 40px; color: #0f172a; line-height: 1.6; background: #fff; }
    .header { border-bottom: 3px solid #00f5c4; padding-bottom: 16px; margin-bottom: 24px; }
    h1 { color: #0f172a; margin: 0 0 6px 0; font-size: 24px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; }
    .subtitle { color: #64748b; font-size: 13px; font-weight: 600; }
    .complexity-bar { display: flex; gap: 12px; margin: 20px 0; }
    .comp-card { background: #f8fafc; border: 1px solid #cbd5e1; padding: 12px 16px; border-radius: 8px; flex: 1; }
    .comp-label { font-size: 10px; font-weight: 800; text-transform: uppercase; color: #64748b; margin-bottom: 4px; }
    .comp-val { font-size: 18px; font-weight: 900; font-family: monospace; color: #0284c7; }
    .section { margin-bottom: 28px; }
    .section-title { font-size: 14px; font-weight: 800; text-transform: uppercase; color: #334155; letter-spacing: 1px; margin-bottom: 12px; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
    .code-box { background: #080c14; color: #00f5c4; padding: 16px; border-radius: 8px; font-family: monospace; white-space: pre-wrap; font-size: 13px; line-height: 1.5; border: 1px solid #1e2d45; }
    .step-card { border: 1px solid #e2e8f0; padding: 14px 16px; border-radius: 8px; margin-bottom: 10px; background: #f8fafc; }
    .step-num { font-weight: 800; color: #7c6dfa; font-size: 13px; margin-bottom: 4px; display: block; }
    .bug-card { border: 1px solid #fca5a5; background: #fff1f2; padding: 14px 16px; border-radius: 8px; margin-bottom: 10px; }
    .bug-title { color: #e11d48; font-weight: 800; font-size: 13px; margin-bottom: 4px; }
    .badge { display: inline-block; background: #e0f2fe; color: #0369a1; padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; margin-right: 6px; margin-bottom: 6px; }
    .opt-item { background: #fefce8; border: 1px solid #fef08a; color: #854d0e; padding: 10px 14px; border-radius: 8px; font-size: 12px; margin-bottom: 8px; font-weight: 600; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <div class="header">
    <h1>CodeLens AI — Debugging &amp; Trace Report</h1>
    <div class="subtitle">Generated: ${generatedAt} | Target Language: <strong>${displayLanguage}</strong></div>
  </div>

  ${complexity ? `
    <div class="complexity-bar">
      <div class="comp-card">
        <div class="comp-label">Time Complexity</div>
        <div class="comp-val">${escapeHtml(complexity.time || 'O(N)')}</div>
        <div style="font-size: 11px; color: #64748b; margin-top: 4px;">${escapeHtml(complexity.timeExplanation)}</div>
      </div>
      <div class="comp-card">
        <div class="comp-label">Space Complexity</div>
        <div class="comp-val" style="color: #7c6dfa;">${escapeHtml(complexity.space || 'O(1)')}</div>
        <div style="font-size: 11px; color: #64748b; margin-top: 4px;">${escapeHtml(complexity.spaceExplanation)}</div>
      </div>
      ${complexity.optimalComparison ? `
        <div class="comp-card">
          <div class="comp-label">Efficiency Status</div>
          <div class="comp-val" style="color: #10b981; font-size: 14px;">${escapeHtml(complexity.optimalComparison)}</div>
        </div>
      ` : ''}
    </div>
  ` : ''}

  <div class="section">
    <div class="section-title">1. Execution Flow &amp; Concept Overview</div>
    <p style="font-style: italic; color: #334155; margin-bottom: 12px;">"${escapeHtml(safeAnalysis.flow || 'No summary available.')}"</p>
    <div>
      ${concepts.map((name) => `<span class="badge">${escapeHtml(name)}</span>`).join('')}
    </div>
  </div>

  ${optimizations.length > 0 ? `
    <div class="section">
      <div class="section-title">Suggested Performance Optimizations</div>
      ${optimizations.map((opt) => `<div class="opt-item">⚡ ${escapeHtml(opt)}</div>`).join('')}
    </div>
  ` : ''}

  <div class="section">
    <div class="section-title">2. Original Source Code</div>
    <div class="code-box">${escapeHtml(safeAnalysis.original_code)}</div>
  </div>

  ${bugs.length > 0 ? `
    <div class="section">
      <div class="section-title">3. Detected Code Bugs (${bugs.length})</div>
      ${bugs.map((b, i) => `
        <div class="bug-card">
          <div class="bug-title">Defect #${i + 1}: ${escapeHtml(b.issue)}</div>
          <p style="margin: 4px 0;"><strong>Buggy Line:</strong> <code>${escapeHtml(b.line)}</code></p>
          <p style="margin: 4px 0;"><strong>Suggested Fix:</strong> <code>${escapeHtml(b.fix)}</code></p>
          <p style="margin: 4px 0;"><strong>Reasoning:</strong> ${escapeHtml(b.why || 'N/A')}</p>
        </div>
      `).join('')}
    </div>
  ` : ''}

  <div class="section">
    <div class="section-title">4. Step-by-Step Execution Breakdown</div>
    ${steps.map((s) => `
      <div class="step-card">
        <span class="step-num">Step #${escapeHtml(s.step)}: ${escapeHtml(s.title || 'Execution Frame')}</span>
        <p style="margin: 4px 0;"><strong>Statement:</strong> <code>${escapeHtml(s.line)}</code></p>
        <p style="margin: 4px 0;"><strong>Explanation:</strong> ${escapeHtml(s.explanation)}</p>
        ${s.backend ? `<p style="margin: 4px 0; font-size: 12px; color: #64748b;"><strong>Under the Hood:</strong> ${escapeHtml(s.backend)}</p>` : ''}
      </div>
    `).join('')}
  </div>
</body>
</html>`;
}
