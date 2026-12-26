import React from 'react';
import { Download } from 'lucide-react';
import { buildReportHtml } from '../../lib/reportBuilder';
import { safeCopy } from '../../lib/clipboard';

export default function ReportExportMenu({ currentAnalysis, onToast }) {
  if (!currentAnalysis) return null;

  const handleExportPDF = () => {
    const htmlContent = buildReportHtml(currentAnalysis);
    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.setAttribute('sandbox', 'allow-modals allow-same-origin');

    const cleanup = () => {
      URL.revokeObjectURL(url);
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    };

    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        onToast?.('Unable to open print dialog. Please allow pop-ups or printing in your browser.', 'error');
      } finally {
        setTimeout(cleanup, 60000);
      }
    };

    iframe.src = url;
    document.body.appendChild(iframe);
    onToast?.('Opening PDF Print Preview...');
  };

  const handleExportMarkdown = () => {
    let md = `# CodeLens AI — Execution Trace & Debugging Report\n\n`;
    md += `**Generated:** ${new Date().toLocaleString()}\n`;
    md += `**Target Language:** ${currentAnalysis.language || 'Detected'}\n`;
    if (currentAnalysis.complexity) {
      md += `**Time Complexity:** \`${currentAnalysis.complexity.time || 'N/A'}\` | **Space Complexity:** \`${currentAnalysis.complexity.space || 'N/A'}\`\n`;
      if (currentAnalysis.complexity.optimalComparison) {
        md += `**Status:** ${currentAnalysis.complexity.optimalComparison}\n`;
      }
    }
    md += `\n---\n\n## 1. Execution Flow Overview\n\n> "${currentAnalysis.flow || 'N/A'}"\n\n`;

    if (currentAnalysis.concepts?.length > 0) {
      const conceptNames = currentAnalysis.concepts
        .map((c) => (typeof c === 'string' ? c : c?.name))
        .filter(Boolean);
      md += `**Scanned Concepts:** ${conceptNames.map((c) => `\`${c}\``).join(', ')}\n\n`;
    }

    if (currentAnalysis.optimizations?.length > 0) {
      md += `### Suggested Optimizations\n`;
      currentAnalysis.optimizations.forEach((opt) => {
        md += `- ⚡ ${opt}\n`;
      });
      md += `\n`;
    }

    md += `## 2. Original Source Code\n\n\`\`\`${(currentAnalysis.language || '').toLowerCase()}\n${currentAnalysis.original_code || ''}\n\`\`\`\n\n`;

    if (currentAnalysis.bugs?.length > 0) {
      md += `## 3. Detected Defect Audit (${currentAnalysis.bugs.length})\n\n`;
      currentAnalysis.bugs.forEach((b, i) => {
        md += `### Defect #${i + 1}: ${b.issue}\n`;
        md += `- **Buggy Line:** \`${b.line}\` \n`;
        md += `- **Suggested Fix:** \`${b.fix}\` \n`;
        md += `- **Analysis:** ${b.why || 'N/A'}\n\n`;
      });
    }

    if (currentAnalysis.steps?.length > 0) {
      md += `## 4. Step-by-Step Execution Breakdown\n\n`;
      currentAnalysis.steps.forEach((s) => {
        md += `### Step #${s.step}: ${s.title || 'Execution Frame'}\n`;
        md += `- **Statement:** \`${s.line}\` \n`;
        md += `- **Explanation:** ${s.explanation}\n`;
        if (s.backend) md += `- **Under the Hood:** ${s.backend}\n`;
        if (s.analogy) md += `- **Analogy:** *${s.analogy}*\n`;
        md += `\n`;
      });
    }

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CodeLens_Report_${(currentAnalysis.language || 'Code').toLowerCase()}_${Date.now()}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onToast?.('Downloaded Markdown (.md) debugging report!');
  };

  const handleExportJSON = () => {
    const jsonStr = JSON.stringify(currentAnalysis, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `codelens_trace_dump_${currentAnalysis.id || Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onToast?.('Downloaded JSON trace dump!');
  };

  const handleExportMermaid = async () => {
    if (!currentAnalysis.steps || currentAnalysis.steps.length === 0) {
      onToast?.('No trace steps available to build Mermaid diagram.');
      return;
    }

    let mmd = `graph TD\n`;
    mmd += `    Start(["🚀 Start Execution"]) --> Step1\n`;

    currentAnalysis.steps.forEach((s, idx) => {
      const stepId = `Step${idx + 1}`;
      const titleClean = (s.title || `Step ${s.step}`).replace(/["\n\r]/g, "'");
      const lineClean = (s.line || '').replace(/["\n\r]/g, "'");

      mmd += `    ${stepId}["Step #${s.step}: ${titleClean}<br/><code>${lineClean}</code>"]\n`;
      if (idx < currentAnalysis.steps.length - 1) {
        mmd += `    ${stepId} --> Step${idx + 2}\n`;
      } else {
        mmd += `    ${stepId} --> End(["🏁 End Execution"])\n`;
      }
    });

    await safeCopy(mmd);
    const blob = new Blob([mmd], { type: 'text/vnd.mermaid;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `codelens_flowchart_${currentAnalysis.id || Date.now()}.mmd`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onToast?.('Downloaded .mmd Mermaid diagram!');
  };

  return (
    <div className="relative group">
      <button
        type="button"
        aria-haspopup="menu"
        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-accentPurple/40 bg-accentPurple/15 hover:bg-accentPurple/25 text-xs font-semibold text-accentPurple uppercase tracking-widest transition-all cursor-pointer shadow-[0_0_15px_rgba(124,109,250,0.15)]"
        title="Export analysis report in various formats"
      >
        <Download className="h-4 w-4" />
        <span>Export Suite</span>
      </button>
      <div
        role="menu"
        className="absolute right-0 top-full mt-1 w-52 bg-surface border border-border/80 rounded-xl shadow-2xl p-1.5 hidden group-hover:block group-focus-within:block z-40 animate-fade-in text-left"
      >
        <span className="text-[9px] uppercase font-mono font-bold text-mutedMain px-2 py-1 block border-b border-border/40">
          Select Export Format:
        </span>
        <button
          type="button"
          role="menuitem"
          onClick={handleExportPDF}
          className="w-full text-left px-3 py-2 rounded-lg text-xs font-heading font-bold text-textMain hover:bg-accentPurple/15 hover:text-accentPurple transition-colors cursor-pointer flex items-center gap-2"
        >
          <span>📄 PDF / Print Document</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={handleExportMarkdown}
          className="w-full text-left px-3 py-2 rounded-lg text-xs font-heading font-bold text-textMain hover:bg-accentCyan/15 hover:text-accentCyan transition-colors cursor-pointer flex items-center gap-2"
        >
          <span>📝 Markdown Report (.md)</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={handleExportJSON}
          className="w-full text-left px-3 py-2 rounded-lg text-xs font-heading font-bold text-textMain hover:bg-accentYellow/15 hover:text-accentYellow transition-colors cursor-pointer flex items-center gap-2"
        >
          <span>💾 JSON Trace Dump (.json)</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={handleExportMermaid}
          className="w-full text-left px-3 py-2 rounded-lg text-xs font-heading font-bold text-textMain hover:bg-emerald-500/15 hover:text-emerald-400 transition-colors cursor-pointer flex items-center gap-2"
        >
          <span>📐 Mermaid.js Diagram (.mmd)</span>
        </button>
      </div>
    </div>
  );
}
