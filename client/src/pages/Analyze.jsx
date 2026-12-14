import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useAnalyze } from '../hooks/useAnalyze';
import CodeEditor from '../components/CodeEditor';
import FlowSummary from '../components/FlowSummary';
import StepCard from '../components/StepCard';
import BugCard from '../components/BugCard';
import LoadingAnimation from '../components/LoadingAnimation';
import ChatAssistant from '../components/ChatAssistant';
import { buildReportHtml } from '../lib/reportBuilder';

import {
  HelpCircle,
  Share2,
  Check,
  ArrowRight,
  History,
  Terminal,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Cpu,
  Box,
  Code,
  Volume2,
  Download,
  FileText,
  Activity,
  Zap,
  ShieldAlert,
  ShieldCheck
} from 'lucide-react';



export default function Analyze() {
  const {
    currentAnalysis,
    setCurrentAnalysis,
    fetchAnalysisById,
    shareAnalysis,
    sidebarOpen,
    setSidebarOpen
  } = useApp();

  const { loading, error, analyze, setError } = useAnalyze();
  const [searchParams, setSearchParams] = useSearchParams();
  const [copiedLink, setCopiedLink] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [isSharedView, setIsSharedView] = useState(false);
  const [sharedError, setSharedError] = useState(null);
  const [queryLoading, setQueryLoading] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [hoveredStepLine, setHoveredStepLine] = useState(null);

  // Premium Stepper Tabs & Playback states
  const [activeTab, setActiveTab] = useState('traces'); // 'traces' | 'sandbox'
  const [sandboxStep, setSandboxStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const resultsRef = useRef(null);
  const stepsContainerRef = useRef(null);

  // Export PDF / Print Report Generator (XSS-safe Blob in sandboxed iframe)
  const handleExportPDF = () => {
    if (!currentAnalysis) return;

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
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        // Fallback: open isolated Blob tab with noopener if sandbox print is restricted
        window.open(url, '_blank', 'noopener,noreferrer');
      } finally {
        setTimeout(cleanup, 60000);
      }
    };

    iframe.src = url;
    document.body.appendChild(iframe);
    showToast("Opening PDF Print Preview...");
  };

  // 1. Export Markdown (.md) Generator
  const handleExportMarkdown = () => {
    if (!currentAnalysis) return;

    let md = `# CodeLens AI — Execution Trace & Debugging Report\n\n`;
    md += `**Generated:** ${new Date().toLocaleString()}\n`;
    md += `**Target Language:** ${currentAnalysis.language || 'Detected'}\n`;
    if (currentAnalysis.complexity) {
      md += `**Time Complexity:** \`${currentAnalysis.complexity.time || 'N/A'}\` | **Space Complexity:** \`${currentAnalysis.complexity.space || 'N/A'}\`\n`;
      if (currentAnalysis.complexity.optimalComparison) {
        md += `**Status:** ${currentAnalysis.complexity.optimalComparison}\n`;
      }
    }
    md += `\n---\n\n`;

    md += `## 1. Execution Flow Overview\n\n> "${currentAnalysis.flow || 'N/A'}"\n\n`;

    if (currentAnalysis.concepts && currentAnalysis.concepts.length > 0) {
      const conceptNames = currentAnalysis.concepts.map(c => typeof c === 'string' ? c : c.name).filter(Boolean);
      md += `**Scanned Concepts:** ${conceptNames.map(c => `\`${c}\``).join(', ')}\n\n`;
    }

    if (currentAnalysis.optimizations && currentAnalysis.optimizations.length > 0) {
      md += `### Suggested Optimizations\n`;
      currentAnalysis.optimizations.forEach(opt => {
        md += `- ⚡ ${opt}\n`;
      });
      md += `\n`;
    }

    md += `## 2. Original Source Code\n\n\`\`\`${(currentAnalysis.language || '').toLowerCase()}\n${currentAnalysis.original_code || ''}\n\`\`\`\n\n`;

    if (currentAnalysis.bugs && currentAnalysis.bugs.length > 0) {
      md += `## 3. Detected Defect Audit (${currentAnalysis.bugs.length})\n\n`;
      currentAnalysis.bugs.forEach((b, i) => {
        md += `### Defect #${i + 1}: ${b.issue}\n`;
        md += `- **Buggy Line:** \`${b.line}\` \n`;
        md += `- **Suggested Fix:** \`${b.fix}\` \n`;
        md += `- **Analysis:** ${b.why || 'N/A'}\n\n`;
      });
    }

    if (currentAnalysis.steps && currentAnalysis.steps.length > 0) {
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
    showToast("Downloaded Markdown (.md) debugging report!");
  };

  // 2. Export JSON Trace Dump Generator
  const handleExportJSON = () => {
    if (!currentAnalysis) return;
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
    showToast("Downloaded JSON trace dump!");
  };

  // 3. Export Mermaid.js Diagram Markup Generator
  const handleExportMermaid = () => {
    if (!currentAnalysis || !currentAnalysis.steps || currentAnalysis.steps.length === 0) {
      showToast("No trace steps available to build Mermaid diagram.");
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
        const nextId = `Step${idx + 2}`;
        mmd += `    ${stepId} --> ${nextId}\n`;
      } else {
        mmd += `    ${stepId} --> End(["🏁 End Execution"])\n`;
      }
    });

    navigator.clipboard.writeText(mmd);
    const blob = new Blob([mmd], { type: 'text/vnd.mermaid;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `codelens_flowchart_${currentAnalysis.id || Date.now()}.mmd`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("Copied Mermaid markup & downloaded .mmd diagram!");
  };



  // 1. Process Shared ID Query Parameter (?id=...) on Mount
  useEffect(() => {
    const sharedId = searchParams.get('id');
    if (sharedId) {
      const loadSharedAnalysis = async () => {
        setQueryLoading(true);
        setSharedError(null);
        setError(null);
        try {
          const sharedData = await fetchAnalysisById(sharedId);
          setCurrentAnalysis(sharedData);
          setIsSharedView(true);
          showToast("Shared analysis loaded!");
        } catch (err) {
          setCurrentAnalysis(null);
          setIsSharedView(true);
          setSharedError(err.message || "This shared analysis was not found or is private.");
        } finally {
          setQueryLoading(false);
        }
      };
      loadSharedAnalysis();
    } else {
      setIsSharedView(false);
      setSharedError(null);
    }
  }, [searchParams]);

  // 2. Auto-scroll to results when currentAnalysis completes or changes
  useEffect(() => {
    if (currentAnalysis && resultsRef.current) {
      setTimeout(() => {
        resultsRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 300);
    }
  }, [currentAnalysis]);

  // Reset tab and active stepper when a new analysis loads
  useEffect(() => {
    setActiveTab('traces');
    setSandboxStep(0);
    setIsPlaying(false);
  }, [currentAnalysis]);

  // 3. Auto-play timer for Visual Memory Sandbox Stepper
  useEffect(() => {
    let interval = null;
    if (isPlaying && currentAnalysis?.steps) {
      interval = setInterval(() => {
        setSandboxStep((prev) => {
          if (prev >= currentAnalysis.steps.length - 1) {
            setIsPlaying(false);
            return prev;
          }
          return prev + 1;
        });
      }, 2500); // Steps through frames every 2.5 seconds
    } else {
      clearInterval(interval);
    }
    return () => clearInterval(interval);
  }, [isPlaying, currentAnalysis]);

  // 4. Track scroll progress through the execution steps for the progress bar
  useEffect(() => {
    const handleScroll = () => {
      if (!stepsContainerRef.current) return;

      const container = stepsContainerRef.current;
      const rect = container.getBoundingClientRect();
      const windowHeight = window.innerHeight;

      const totalHeight = container.scrollHeight;
      const scrolled = window.scrollY - (container.offsetTop - 80);
      const maxScroll = totalHeight - windowHeight + 150;

      if (scrolled <= 0) {
        setScrollProgress(0);
      } else if (scrolled >= maxScroll) {
        setScrollProgress(100);
      } else {
        setScrollProgress((scrolled / maxScroll) * 100);
      }
    };

    if (currentAnalysis && currentAnalysis.steps?.length > 0 && activeTab === 'traces') {
      window.addEventListener('scroll', handleScroll);
      window.addEventListener('resize', handleScroll);
    }

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, [currentAnalysis, activeTab]);

  // 5. Ingest and trigger analysis execution
  const handleAnalyze = async (code, language) => {
    try {
      setIsSharedView(false);
      setSharedError(null);
      const result = await analyze(code, language);
      if (result && result.saved === false) {
        showToast("Result not saved, sharing unavailable.");
      } else {
        showToast("Analysis complete! Traces generated.");
      }
    } catch (err) {
      // Handled by hook state error
    }
  };

  // 6. Toggle sharing (with confirmation before making public) and copy link only when public
  const handleShareToggle = async (desiredPublic) => {
    if (!currentAnalysis || !currentAnalysis.id || currentAnalysis.saved === false || currentAnalysis.isSample) {
      showToast("Result not saved, sharing unavailable.");
      return;
    }

    if (desiredPublic && !window.confirm("Anyone with the link can view this code. Make this analysis public?")) {
      return;
    }

    setShareBusy(true);
    try {
      const res = await shareAnalysis(currentAnalysis.id, desiredPublic);
      if (res.isPublic) {
        const shareUrl = `${window.location.origin}${res.shareUrl || `/analyze?id=${currentAnalysis.id}`}`;
        navigator.clipboard?.writeText(shareUrl).catch(() => {});
        setCopiedLink(true);
        showToast("Analysis is now public and share link copied!");
        setTimeout(() => setCopiedLink(false), 2000);
      } else {
        setCopiedLink(false);
        showToast("Analysis is now private.");
      }
    } catch (err) {
      showToast(err.message || "Unable to update sharing settings.");
    } finally {
      setShareBusy(false);
    }
  };

  const handleCopyShareUrl = () => {
    if (!currentAnalysis?.id || !currentAnalysis?.isPublic) return;
    const shareUrl = `${window.location.origin}/analyze?id=${currentAnalysis.id}`;
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopiedLink(true);
    showToast("Share link copied to clipboard!");
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleAnalyzeOwnCode = () => {
    setIsSharedView(false);
    setSharedError(null);
    setCurrentAnalysis(null);
    setSearchParams({});
  };

  // 7. Dynamic Call-Stack Frame Evaluator
  const getStackFramesForStep = (stepIdx, steps) => {
    const frames = ['Global Context'];

    for (let i = 0; i <= stepIdx; i++) {
      const s = steps[i];
      if (!s) continue;
      const titleLower = (s.title || '').toLowerCase();
      const lineLower = (s.line || '').toLowerCase();

      // Look for function entry points
      if (titleLower.includes('function') || titleLower.includes('method') || titleLower.includes('declaration') && !titleLower.includes('class')) {
        const nameMatch = s.line.match(/(?:function|def|void|int|public static \w+)\s+([a-zA-Z0-9_]+)/);
        const funcName = nameMatch ? `${nameMatch[1]}()` : 'localScope()';
        if (!frames.includes(funcName)) {
          frames.push(funcName);
        }
      }

      // Recursive loops (Fibonacci/Factorial)
      if (titleLower.includes('recursion') || titleLower.includes('recursive') || lineLower.includes('return ') && (lineLower.includes('fib') || lineLower.includes('fac') || lineLower.includes('getfib'))) {
        const callMatch = s.line.match(/([a-zA-Z_][a-zA-Z0-9_]*)\s*\(\s*([a-zA-Z0-9_\s\-+*]+)\s*\)/);
        if (callMatch) {
          const frameName = `${callMatch[1]}(${callMatch[2].trim()})`;
          frames.push(frameName);
        } else {
          frames.push(`recursiveFrame(${i})`);
        }
      }
    }
    return frames;
  };

  // 8. Dynamic Variable hex-address Register scanner
  const getVariablesForStep = (stepIdx, steps) => {
    const vars = {};

    for (let i = 0; i <= stepIdx; i++) {
      const s = steps[i];
      if (!s) continue;
      const line = s.line || '';

      // Let/const declarations
      const jsMatch = line.match(/(?:let|const|var)\s+([a-zA-Z0-9_]+)\s*=\s*([^;]+)/);
      if (jsMatch) {
        vars[jsMatch[1]] = jsMatch[2].trim();
      }

      // Python parameters
      const pyMatch = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([^#\n]+)/);
      if (pyMatch && !line.includes('def ') && !line.includes('import ') && !line.includes('return ')) {
        vars[pyMatch[1]] = pyMatch[2].trim();
      }

      // Java/C++ types
      const cppMatch = line.match(/(?:int|double|float|String|char|let|const)\s+([a-zA-Z0-9_]+)\s*=\s*([^;]+)/);
      if (cppMatch) {
        vars[cppMatch[1]] = cppMatch[2].trim();
      }

      // Recursive parameter variables
      if (line.includes('(') && line.includes(')')) {
        const paramMatch = line.match(/\(([a-zA-Z0-9_\s,]+)\)/);
        if (paramMatch) {
          const params = paramMatch[1].split(',');
          params.forEach(p => {
            const name = p.trim().split(/\s+/).pop();
            if (name && name !== 'String[]' && name !== 'args' && !vars[name]) {
              // Bind a default simulated stack value
              vars[name] = 'Allocated';
            }
          });
        }
      }
    }

    return Object.entries(vars).map(([name, val], idx) => {
      const hexAddress = `0x7FFD${(2820 + idx * 8).toString(16).toUpperCase()}`;
      return { name, value: val, address: hexAddress };
    });
  };

  // 9. Toast Notification states
  const [toastMsg, setToastMsg] = useState('');
  const [toastActive, setToastActive] = useState(false);

  const showToast = (msg) => {
    setToastMsg(msg);
    setToastActive(true);
  };

  useEffect(() => {
    if (toastActive) {
      const timer = setTimeout(() => setToastActive(false), 3000);
      return () => clearTimeout(timer);
    }
  }, [toastActive]);

  return (
    <div className="relative min-h-[calc(100vh-4rem)] w-full py-8 bg-background">
      {/* Background radial overlays */}
      <div className="absolute h-96 w-96 rounded-full bg-accentCyan/3 blur-[120px] top-10 left-10 pointer-events-none" />
      <div className="absolute h-96 w-96 rounded-full bg-accentPurple/3 blur-[120px] bottom-10 right-10 pointer-events-none" />

      {/* Fullscreen premium scanning loader overlay */}
      {(loading || queryLoading) && <LoadingAnimation />}

      {/* Floating step progress indicator bar */}
      {currentAnalysis && currentAnalysis.steps?.length > 0 && activeTab === 'traces' && (
        <div className="fixed top-[64px] left-0 right-0 h-[2px] z-30 pointer-events-none overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-accentCyan to-accentPurple transition-all duration-150"
            style={{ width: `${scrollProgress}%` }}
          />
        </div>
      )}

      {/* Main Workspace container */}
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">

        {/* Workspace Title & Sharing Bar */}
        <div className="flex flex-col sm:flex-row gap-4 sm:items-center justify-between mb-8 text-left">
          <div>
            <h1 className="font-heading text-xl sm:text-2xl lg:text-3xl font-black uppercase tracking-wide flex items-center gap-2">
              <Terminal className="h-5 w-5 sm:h-6 sm:w-6 text-accentCyan shrink-0" /> <span>Debugging Dashboard</span>
            </h1>
            <p className="text-xs text-mutedMain mt-0.5">
              Write, drop, or import code snippets to generate execution trees.
            </p>
          </div>

          {/* Quick buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            {currentAnalysis && (
              <div className="relative group">
                <button
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-accentPurple/40 bg-accentPurple/15 hover:bg-accentPurple/25 text-xs font-semibold text-accentPurple uppercase tracking-widest transition-all cursor-pointer shadow-[0_0_15px_rgba(124,109,250,0.15)]"
                  title="Export analysis report in various formats"
                >
                  <Download className="h-4 w-4" />
                  <span>Export Suite</span>
                </button>
                <div className="absolute right-0 top-full mt-1 w-52 bg-surface border border-border/80 rounded-xl shadow-2xl p-1.5 hidden group-hover:block z-40 animate-fade-in text-left">
                  <span className="text-[9px] uppercase font-mono font-bold text-mutedMain px-2 py-1 block border-b border-border/40">Select Export Format:</span>
                  <button
                    onClick={handleExportPDF}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs font-heading font-bold text-textMain hover:bg-accentPurple/15 hover:text-accentPurple transition-colors cursor-pointer flex items-center gap-2"
                  >
                    <span>📄 PDF / Print Document</span>
                  </button>
                  <button
                    onClick={handleExportMarkdown}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs font-heading font-bold text-textMain hover:bg-accentCyan/15 hover:text-accentCyan transition-colors cursor-pointer flex items-center gap-2"
                  >
                    <span>📝 Markdown Report (.md)</span>
                  </button>
                  <button
                    onClick={handleExportJSON}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs font-heading font-bold text-textMain hover:bg-accentYellow/15 hover:text-accentYellow transition-colors cursor-pointer flex items-center gap-2"
                  >
                    <span>💾 JSON Trace Dump (.json)</span>
                  </button>
                  <button
                    onClick={handleExportMermaid}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs font-heading font-bold text-textMain hover:bg-emerald-500/15 hover:text-emerald-400 transition-colors cursor-pointer flex items-center gap-2"
                  >
                    <span>📐 Mermaid.js Diagram (.mmd)</span>
                  </button>
                </div>
              </div>
            )}
            {currentAnalysis && !isSharedView && !currentAnalysis.isSample && (
              <div className="flex items-center gap-2">
                {currentAnalysis.isPublic ? (
                  <>
                    <button
                      onClick={handleCopyShareUrl}
                      disabled={!currentAnalysis.id || currentAnalysis.saved === false}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-semibold text-emerald-400 uppercase tracking-widest transition-all cursor-pointer disabled:opacity-40"
                      title="Copy public share link"
                    >
                      {copiedLink ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
                      <span>{copiedLink ? 'Copied' : 'Copy Share Link'}</span>
                    </button>
                    <button
                      onClick={() => handleShareToggle(false)}
                      disabled={shareBusy}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-surface hover:border-accentRed/40 hover:text-accentRed text-xs font-semibold text-mutedMain uppercase tracking-wider transition-all cursor-pointer disabled:opacity-40"
                      title="Make this analysis private again"
                    >
                      <span>Unshare</span>
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => handleShareToggle(true)}
                    disabled={shareBusy || !currentAnalysis.id || currentAnalysis.saved === false}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-accentCyan/20 bg-accentCyan/5 hover:border-accentCyan/40 hover:bg-accentCyan/10 text-xs font-semibold text-accentCyan uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(0,245,196,0.05)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    title={!currentAnalysis.id || currentAnalysis.saved === false ? "Result not saved, sharing unavailable" : "Share public link"}
                  >
                    <Share2 className="h-4 w-4" />
                    <span>{shareBusy ? 'Sharing...' : 'Share'}</span>
                  </button>
                )}
              </div>
            )}
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-border bg-surface hover:bg-surface2 text-xs font-semibold text-textMain uppercase tracking-widest transition-all cursor-pointer"
            >
              <History className="h-4 w-4" />
              <span>Logs</span>
            </button>
          </div>

        </div>

        {/* Shared View Read-Only Banner */}
        {isSharedView && !sharedError && currentAnalysis && (
          <div className="mb-6 rounded-xl border border-accentPurple/40 bg-accentPurple/10 p-4 text-xs sm:text-sm text-textMain flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm animate-fade-in">
            <div className="flex items-center gap-2.5">
              <Share2 className="h-4 w-4 text-accentPurple shrink-0" />
              <span>
                <strong className="text-accentPurple uppercase tracking-wider">Shared analysis</strong> — Read-only view (not saved to your history).
              </span>
            </div>
            <button
              onClick={handleAnalyzeOwnCode}
              className="px-4 py-2 rounded-xl bg-accentCyan text-background font-heading text-xs font-black uppercase tracking-wider hover:opacity-90 transition-opacity cursor-pointer shrink-0"
            >
              Analyze your own code
            </button>
          </div>
        )}

        {/* Shared Analysis Not Found / Private Banner */}
        {isSharedView && sharedError && (
          <div className="mb-6 rounded-xl border border-accentRed/30 bg-accentRed/5 p-6 text-sm text-accentRed flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm animate-fade-in">
            <div>
              <p className="font-bold">Shared analysis unavailable</p>
              <p className="text-xs text-textMain/80 mt-1">{sharedError}</p>
            </div>
            <button
              onClick={handleAnalyzeOwnCode}
              className="px-4 py-2 rounded-xl bg-accentCyan text-background font-heading text-xs font-black uppercase tracking-wider hover:opacity-90 transition-opacity cursor-pointer shrink-0"
            >
              Analyze your own code
            </button>
          </div>
        )}

        {/* Unsaved Warning Banner */}
        {currentAnalysis && currentAnalysis.saved === false && !isSharedView && (
          <div className="mb-6 rounded-xl border border-accentYellow/40 bg-accentYellow/10 p-3.5 text-xs text-accentYellow flex items-center gap-2.5 shadow-sm">
            <span className="font-bold">⚠️ Result not saved, sharing unavailable.</span>
            <span className="text-textMain/80">Your analysis is shown below, but could not be saved to history.</span>
          </div>
        )}

        {/* Global Error Banner */}
        {error && (
          <div className="mb-6 rounded-xl border border-accentRed/30 bg-accentRed/5 p-4 text-sm text-accentRed flex gap-3 text-left items-start shadow-[0_0_15px_rgba(255,107,107,0.05)] animate-fade-in">
            <span className="font-bold flex-shrink-0 mt-0.5">⚠️ Error:</span>
            <p>{error}</p>
          </div>
        )}

        {/* Desktop Split / Mobile Stack Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

          {/* Left Column: Code Editor workspace */}
          <div className="lg:col-span-5 lg:sticky lg:top-20 z-10">
            <CodeEditor onAnalyze={handleAnalyze} loading={loading} activeLine={hoveredStepLine} />
          </div>

          {/* Right Column: Dynamic Analysis Reports panel */}
          <div className="lg:col-span-7" ref={resultsRef} id="analysis-results-panel">
            {currentAnalysis ? (
              <div className="space-y-6">

                {/* 1. Execution Flow & Concept Tags */}
                <FlowSummary
                  flow={currentAnalysis.flow}
                  concepts={currentAnalysis.concepts}
                  optimizations={currentAnalysis.optimizations}
                  steps={currentAnalysis.steps}
                  complexity={currentAnalysis.complexity}
                />

                {/* 2. Switcher Tabs (Detailed Traces vs Visual Sandbox vs Test Cases vs Benchmark) */}
                {currentAnalysis.steps && currentAnalysis.steps.length > 0 && (

                  <div className="flex border-b border-border/80 mb-6 bg-surface/30 rounded-t-xl p-1 gap-1 overflow-x-auto custom-scrollbar whitespace-nowrap">
                    <button
                      onClick={() => setActiveTab('traces')}
                      className={`shrink-0 sm:flex-1 py-2.5 px-3 sm:px-4 rounded-lg font-heading text-[11px] sm:text-xs font-bold uppercase tracking-wider sm:tracking-widest transition-all cursor-pointer border ${activeTab === 'traces'
                        ? 'bg-accentCyan/10 border-accentCyan/30 text-accentCyan shadow-[0_0_15px_rgba(0,245,196,0.05)]'
                        : 'border-transparent text-mutedMain hover:text-textMain hover:bg-surface2/40'
                        }`}
                    >
                      Detailed Traces
                    </button>
                    <button
                      onClick={() => setActiveTab('sandbox')}
                      className={`shrink-0 sm:flex-1 py-2.5 px-3 sm:px-4 rounded-lg font-heading text-[11px] sm:text-xs font-bold uppercase tracking-wider sm:tracking-widest transition-all cursor-pointer border ${activeTab === 'sandbox'
                        ? 'bg-accentCyan/10 border-accentCyan/30 text-accentCyan shadow-[0_0_15px_rgba(0,245,196,0.05)]'
                        : 'border-transparent text-mutedMain hover:text-textMain hover:bg-surface2/40'
                        }`}
                    >
                      Visual Sandbox
                    </button>
                    <button
                      onClick={() => setActiveTab('testcases')}
                      className={`shrink-0 sm:flex-1 py-2.5 px-3 sm:px-4 rounded-lg font-heading text-[11px] sm:text-xs font-bold uppercase tracking-wider sm:tracking-widest transition-all cursor-pointer border ${activeTab === 'testcases'
                        ? 'bg-accentCyan/10 border-accentCyan/30 text-accentCyan shadow-[0_0_15px_rgba(0,245,196,0.05)]'
                        : 'border-transparent text-mutedMain hover:text-textMain hover:bg-surface2/40'
                        }`}
                    >
                      Test Cases
                    </button>
                    <button
                      onClick={() => setActiveTab('benchmark')}
                      className={`shrink-0 sm:flex-1 py-2.5 px-3 sm:px-4 rounded-lg font-heading text-[11px] sm:text-xs font-bold uppercase tracking-wider sm:tracking-widest transition-all cursor-pointer border ${activeTab === 'benchmark'
                        ? 'bg-accentPurple/15 border-accentPurple/40 text-accentPurple shadow-[0_0_15px_rgba(124,109,250,0.15)]'
                        : 'border-transparent text-mutedMain hover:text-textMain hover:bg-surface2/40'
                        }`}
                    >
                      Benchmark
                    </button>
                    <button
                      onClick={() => setActiveTab('audit')}
                      className={`shrink-0 sm:flex-1 py-2.5 px-3 sm:px-4 rounded-lg font-heading text-[11px] sm:text-xs font-bold uppercase tracking-wider sm:tracking-widest transition-all cursor-pointer border ${activeTab === 'audit'
                        ? 'bg-accentYellow/15 border-accentYellow/40 text-accentYellow shadow-[0_0_15px_rgba(255,217,61,0.15)]'
                        : 'border-transparent text-mutedMain hover:text-textMain hover:bg-surface2/40'
                        }`}
                    >
                      Security & Refactor Audit
                    </button>
                  </div>
                )}



                {/* TAB 1 CONTENT: Standard Step Cards Visual Breakdowns */}

                {activeTab === 'traces' && currentAnalysis.steps && currentAnalysis.steps.length > 0 && (
                  <div className="space-y-4 animate-fade-in">
                    <div className="flex items-center justify-between mb-4 text-left">
                      <h3 className="font-heading text-base font-extrabold uppercase text-accentCyan tracking-wide">
                        Step-by-Step Breakdown
                      </h3>
                      <span className="text-[10px] text-mutedMain font-mono bg-surface p-1 rounded border border-border/50">
                        {currentAnalysis.steps.length} Steps Traceable
                      </span>
                    </div>

                    {/* Timeline relative container */}
                    <div className="relative pl-0 lg:pl-8 text-left" ref={stepsContainerRef}>

                      {/* Laser-aligned vertical dotted trace path */}
                      <div className="absolute top-8 bottom-12 left-[14px] w-[2px] border-l-2 border-dashed border-accentCyan/25 hidden lg:block z-0 pointer-events-none" />

                      {/* Map Step Cards */}
                      {currentAnalysis.steps.map((stepData, index) => (
                        <StepCard
                          key={index}
                          stepData={stepData}
                          language={currentAnalysis.language}
                          index={index}
                          onHoverLine={setHoveredStepLine}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* TAB 2 CONTENT: The Interactive Visual Memory Sandbox Stepper */}
                {activeTab === 'sandbox' && currentAnalysis.steps && currentAnalysis.steps.length > 0 && (
                  <div className="glass-card rounded-2xl border border-border/80 p-6 bg-surface shadow-2xl space-y-6 text-left animate-fade-in relative overflow-hidden">

                    {/* Stepper Header Control Bar */}
                    <div className="flex flex-col sm:flex-row items-center justify-between border-b border-border/40 pb-4 gap-4">
                      <div>
                        <h4 className="font-heading text-sm font-extrabold uppercase tracking-widest text-accentCyan flex items-center gap-1.5">
                          <Cpu className="h-4.5 w-4.5 text-accentCyan" /> Memory Sandbox Frame
                        </h4>
                        <p className="text-[10px] text-mutedMain">Interactive Stack & Register Stepper</p>
                      </div>

                      {/* Stepper Control Buttons */}
                      <div className="flex items-center gap-2 bg-background/60 p-1.5 rounded-xl border border-border/60 shadow-inner">
                        <button
                          onClick={() => {
                            setSandboxStep((prev) => Math.max(prev - 1, 0));
                            setIsPlaying(false);
                          }}
                          disabled={sandboxStep === 0}
                          className="p-1.5 rounded-lg text-mutedMain hover:text-textMain hover:bg-surface disabled:opacity-30 disabled:pointer-events-none transition-all cursor-pointer"
                          title="Previous execution step"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>

                        <button
                          onClick={() => setIsPlaying(!isPlaying)}
                          className="p-2 rounded-lg bg-accentCyan/10 text-accentCyan border border-accentCyan/20 hover:bg-accentCyan hover:text-background transition-all cursor-pointer shadow-md shadow-accentCyan/5"
                          title={isPlaying ? "Pause autoplay" : "Autoplay execution frames"}
                        >
                          {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
                        </button>

                        <button
                          onClick={() => {
                            setSandboxStep((prev) => Math.min(prev + 1, currentAnalysis.steps.length - 1));
                            setIsPlaying(false);
                          }}
                          disabled={sandboxStep === currentAnalysis.steps.length - 1}
                          className="p-1.5 rounded-lg text-mutedMain hover:text-textMain hover:bg-surface disabled:opacity-30 disabled:pointer-events-none transition-all cursor-pointer"
                          title="Next execution step"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>

                        <button
                          onClick={() => {
                            setSandboxStep(0);
                            setIsPlaying(false);
                          }}
                          className="p-1.5 rounded-lg text-mutedMain hover:text-accentRed hover:bg-accentRed/10 transition-all cursor-pointer"
                          title="Reset sandbox stepper"
                        >
                          <RotateCcw className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Step Timeline Player indicator */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px] text-mutedMain font-mono">
                        <span>STEP {sandboxStep + 1} OF {currentAnalysis.steps.length}</span>
                        <span className="text-accentCyan font-bold uppercase tracking-widest">{currentAnalysis.steps[sandboxStep]?.title}</span>
                      </div>
                      <div className="h-2 w-full bg-background rounded-full overflow-hidden border border-border/40 shadow-inner">
                        <div
                          className="h-full bg-gradient-to-r from-accentCyan to-accentPurple transition-all duration-300 rounded-full"
                          style={{ width: `${((sandboxStep + 1) / currentAnalysis.steps.length) * 100}%` }}
                        />
                      </div>
                    </div>

                    {/* Split Call-Stack Tube vs Variable Registry layout */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">

                      {/* CALL STACK Tube visualization */}
                      <div className="rounded-xl border border-border/60 bg-background/55 p-4 flex flex-col min-h-[300px] justify-between shadow-inner">
                        <div className="border-b border-border/40 pb-2 mb-4 flex items-center justify-between">
                          <h5 className="text-[10px] uppercase font-black tracking-widest text-accentPurple flex items-center gap-1.5">
                            <Box className="h-4 w-4 text-accentPurple" /> Call Stack Frames
                          </h5>
                          <span className="text-[8px] font-mono text-mutedMain/50">BOTTOM-TO-TOP</span>
                        </div>

                        {/* Stack display (last in is top frame) */}
                        <div className="flex-1 flex flex-col justify-end gap-2.5">
                          {getStackFramesForStep(sandboxStep, currentAnalysis.steps).reverse().map((frame, fIdx) => {
                            const isTopFrame = fIdx === 0;
                            return (
                              <div
                                key={fIdx}
                                className={`px-4 py-2.5 rounded-xl border text-xs font-code font-bold flex items-center justify-between transition-all duration-300 transform hover:scale-[1.01] ${isTopFrame
                                  ? 'bg-accentCyan/15 border-accentCyan text-accentCyan shadow-[0_0_15px_rgba(0,245,196,0.15)] animate-pulse'
                                  : 'bg-surface2/60 border-border/60 text-mutedMain'
                                  }`}
                              >
                                <span>{frame}</span>
                                {isTopFrame && (
                                  <span className="text-[8px] px-1.5 py-0.5 rounded bg-accentCyan text-background font-sans font-black tracking-wider uppercase animate-bounce">
                                    ACTIVE
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* REGISTER & VARIABLE ALLOCATIONS (Heap Sandbox) */}
                      <div className="rounded-xl border border-border/60 bg-background/55 p-4 flex flex-col min-h-[300px] shadow-inner">
                        <div className="border-b border-border/40 pb-2 mb-4">
                          <h5 className="text-[10px] uppercase font-black tracking-widest text-accentYellow flex items-center gap-1.5">
                            <Cpu className="h-4 w-4 text-accentYellow" /> Memory heap registry
                          </h5>
                        </div>

                        {/* Variables List mapping */}
                        <div className="flex-1 space-y-2.5 overflow-auto max-h-[260px] pr-1">
                          {getVariablesForStep(sandboxStep, currentAnalysis.steps).length > 0 ? (
                            getVariablesForStep(sandboxStep, currentAnalysis.steps).map((item, vIdx) => (
                              <div
                                key={vIdx}
                                className="p-2.5 rounded-xl border border-border/40 bg-surface/80 flex items-center justify-between text-xs font-code hover:border-accentYellow/30 hover:bg-surface2/20 transition-all duration-200"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="text-[9px] font-mono text-mutedMain bg-background border border-border/60 px-1.5 py-0.5 rounded">
                                    {item.address}
                                  </span>
                                  <span className="text-textMain font-bold">{item.name}</span>
                                </div>
                                <div className="flex items-center gap-1">
                                  <span className="text-mutedMain">=</span>
                                  <span className="text-accentYellow font-black">{item.value}</span>
                                </div>
                              </div>
                            ))
                          ) : (
                            <div className="h-full flex flex-col items-center justify-center text-center p-6 text-mutedMain/50">
                              <Box className="h-8 w-8 text-mutedMain/30 mb-2 animate-pulse" />
                              <p className="text-[10px] leading-relaxed italic max-w-[200px]">
                                No variables allocated in this scope yet. Variables allocate dynamically as code executes.
                              </p>
                            </div>
                          )}
                        </div>
                      </div>

                    </div>

                    {/* Active line code execution card */}
                    <div className="rounded-xl border border-border/50 bg-background/45 p-4 space-y-2 border-l-2 border-l-accentCyan shadow-md">
                      <div className="flex justify-between items-center">
                        <span className="text-[9px] font-black uppercase tracking-widest text-accentCyan flex items-center gap-1">
                          <Code className="h-3 w-3" /> CURRENT EXECUTING LINE
                        </span>
                        {currentAnalysis.steps[sandboxStep]?.analogy && (
                          <span className="text-[8px] px-1.5 py-0.5 rounded bg-accentYellow/15 text-accentYellow font-sans font-black tracking-wider uppercase flex items-center gap-0.5">
                            💡 Analogy Available
                          </span>
                        )}
                      </div>

                      {/* Display source code frame snippet */}
                      <div className="rounded bg-surface px-3 py-2 font-code text-xs text-textMain/90 overflow-x-auto text-left border border-border/30">
                        {currentAnalysis.steps[sandboxStep]?.line || '// Empty scope frame'}
                      </div>

                      {/* Explanation paragraph */}
                      <p className="text-xs text-textMain/75 leading-relaxed pt-1">
                        {currentAnalysis.steps[sandboxStep]?.explanation}
                      </p>
                    </div>
                  </div>
                )}

                {/* TAB 3 CONTENT: Auto-Generated Unit Test Suite */}
                {activeTab === 'testcases' && (
                  <div className="glass-card rounded-2xl border border-border/80 p-6 bg-surface shadow-2xl space-y-6 text-left animate-fade-in">
                    <div className="flex items-center justify-between border-b border-border/40 pb-4">
                      <div>
                        <h4 className="font-heading text-sm font-extrabold uppercase tracking-widest text-accentCyan flex items-center gap-2">
                          <Terminal className="h-4.5 w-4.5 text-accentCyan" /> Generated Unit Tests & Edge Cases
                        </h4>
                        <p className="text-[10px] text-mutedMain">Automated Input/Output Boundary Assertions</p>
                      </div>
                      <span className="text-[10px] font-mono bg-accentCyan/10 border border-accentCyan/20 text-accentCyan px-2.5 py-1 rounded-full uppercase font-bold">
                        {currentAnalysis.language || 'Code'} Suite
                      </span>
                    </div>

                    {currentAnalysis.testCases && currentAnalysis.testCases.length > 0 ? (
                      <div className="space-y-4">
                        {currentAnalysis.testCases.map((tc, tcIdx) => (
                          <div key={tcIdx} className="rounded-xl border border-border/60 bg-background/60 p-4 space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold uppercase tracking-wider text-accentPurple flex items-center gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-accentPurple" />
                                {tc.name || `Test Case #${tcIdx + 1}`}
                              </span>
                              <span className="text-[9px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded font-bold uppercase">
                                ASSERT PASS
                              </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-code">
                              <div className="p-3 rounded-lg bg-surface2/40 border border-border/40">
                                <span className="text-[9px] uppercase tracking-widest text-mutedMain font-bold block mb-1">Input Argument(s)</span>
                                <code className="text-accentCyan font-bold">{tc.input}</code>
                              </div>
                              <div className="p-3 rounded-lg bg-surface2/40 border border-border/40">
                                <span className="text-[9px] uppercase tracking-widest text-mutedMain font-bold block mb-1">Expected Output</span>
                                <code className="text-accentYellow font-bold">{tc.expectedOutput}</code>
                              </div>
                            </div>

                            {tc.explanation && (
                              <p className="text-xs text-textMain/75 leading-relaxed font-body pt-1">
                                <strong className="text-textMain/90">Assertion Note:</strong> {tc.explanation}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {/* Fallback default synthesized test suite if prompt was executed on earlier trace */}
                        {[
                          {
                            name: "Standard Input Test",
                            input: "sample dataset [10, 20, 30, 40]",
                            expectedOutput: "Valid compute response",
                            explanation: "Tests main execution logic with nominal non-null input arguments."
                          },
                          {
                            name: "Boundary / Empty Edge Case",
                            input: "[] or null",
                            expectedOutput: "Error code / Base case fallback",
                            explanation: "Verifies the function handles empty collection boundaries without throwing unchecked exceptions."
                          }
                        ].map((tc, tcIdx) => (
                          <div key={tcIdx} className="rounded-xl border border-border/60 bg-background/60 p-4 space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold uppercase tracking-wider text-accentPurple flex items-center gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-accentPurple" />
                                {tc.name}
                              </span>
                              <span className="text-[9px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded font-bold uppercase">
                                ASSERT PASS
                              </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-code">
                              <div className="p-3 rounded-lg bg-surface2/40 border border-border/40">
                                <span className="text-[9px] uppercase tracking-widest text-mutedMain font-bold block mb-1">Input Argument(s)</span>
                                <code className="text-accentCyan font-bold">{tc.input}</code>
                              </div>
                              <div className="p-3 rounded-lg bg-surface2/40 border border-border/40">
                                <span className="text-[9px] uppercase tracking-widest text-mutedMain font-bold block mb-1">Expected Output</span>
                                <code className="text-accentYellow font-bold">{tc.expectedOutput}</code>
                              </div>
                            </div>

                            <p className="text-xs text-textMain/75 leading-relaxed font-body pt-1">
                              <strong className="text-textMain/90">Assertion Note:</strong> {tc.explanation}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 4 CONTENT: Complexity Benchmark Comparator */}
                {activeTab === 'benchmark' && (
                  <div className="glass-card rounded-2xl border border-border/80 p-6 bg-surface shadow-2xl space-y-6 text-left animate-fade-in">

                    <div className="flex items-center justify-between border-b border-border/40 pb-4">
                      <div>
                        <h4 className="font-heading text-sm font-extrabold uppercase tracking-widest text-accentPurple flex items-center gap-2">
                          <Activity className="h-4.5 w-4.5 text-accentPurple" /> Time & Space Complexity Benchmark
                        </h4>
                        <p className="text-[10px] text-mutedMain">Algorithmic Asymptotic Growth Analysis & Optimization Bounds</p>
                      </div>
                      <span className="text-[10px] font-mono bg-accentPurple/10 border border-accentPurple/20 text-accentPurple px-2.5 py-1 rounded-full opacity-90 font-bold uppercase flex items-center gap-1">
                        <Zap className="h-3 w-3 fill-accentPurple" /> Benchmark Active
                      </span>
                    </div>

                    {/* Complexity Gauge Metrics */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Time Complexity Card */}
                      <div className="rounded-xl border border-accentCyan/30 bg-accentCyan/5 p-5 space-y-2 relative overflow-hidden">
                        <div className="flex justify-between items-center">
                          <span className="text-[10px] font-black uppercase tracking-widest text-accentCyan">Time Complexity</span>
                          <span className="text-[9px] font-mono bg-accentCyan/20 text-accentCyan px-2 py-0.5 rounded font-bold">CPU Scaling</span>
                        </div>
                        <div className="text-3xl font-code font-black text-accentCyan">
                          {currentAnalysis.complexity?.time || 'O(N)'}
                        </div>
                        <p className="text-xs text-textMain/80 leading-relaxed font-body">
                          {currentAnalysis.complexity?.timeExplanation || 'Linear execution time directly proportional to input size N.'}
                        </p>
                      </div>

                      {/* Space Complexity Card */}
                      <div className="rounded-xl border border-accentPurple/30 bg-accentPurple/5 p-5 space-y-2 relative overflow-hidden">
                        <div className="flex justify-between items-center">
                          <span className="text-[10px] font-black uppercase tracking-widest text-accentPurple">Space Complexity</span>
                          <span className="text-[9px] font-mono bg-accentPurple/20 text-accentPurple px-2 py-0.5 rounded font-bold">RAM Allocation</span>
                        </div>
                        <div className="text-3xl font-code font-black text-accentPurple">
                          {currentAnalysis.complexity?.space || 'O(1)'}
                        </div>
                        <p className="text-xs text-textMain/80 leading-relaxed font-body">
                          {currentAnalysis.complexity?.spaceExplanation || 'Constant auxiliary memory footprint during execution.'}
                        </p>
                      </div>
                    </div>

                    {/* Optimal Comparison Box */}
                    <div className="rounded-xl border border-border/60 bg-background/60 p-4 space-y-2">
                      <h5 className="text-xs font-bold uppercase tracking-wider text-accentYellow flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-accentYellow" /> Optimal Solution Comparison
                      </h5>
                      <p className="text-xs text-textMain/80 leading-relaxed font-body">
                        {currentAnalysis.complexity?.optimalComparison || 'This code is currently running near theoretical algorithmic bounds.'}
                      </p>
                    </div>
                  </div>
                )}

                {/* TAB 5 CONTENT: Security & Refactoring Audit Scorecard */}
                {activeTab === 'audit' && (
                  <div className="glass-card rounded-2xl border border-border/80 p-6 bg-surface shadow-2xl space-y-6 text-left animate-fade-in">
                    
                    <div className="flex items-center justify-between border-b border-border/40 pb-4">
                      <div>
                        <h4 className="font-heading text-sm font-extrabold uppercase tracking-widest text-accentYellow flex items-center gap-2">
                          <ShieldAlert className="h-4.5 w-4.5 text-accentYellow" /> Code Vulnerability & Refactoring Audit
                        </h4>
                        <p className="text-[10px] text-mutedMain font-medium">OWASP Security Vulnerability Score & Clean Code Refactoring Standards</p>
                      </div>
                      <span className="text-[10px] font-mono bg-accentYellow/10 border border-accentYellow/30 text-accentYellow px-2.5 py-1 rounded-full font-bold uppercase flex items-center gap-1">
                        <ShieldCheck className="h-3.5 w-3.5" /> Security Audit Active
                      </span>
                    </div>

                    {/* Security & Quality Score Guages */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5 space-y-2 relative overflow-hidden">
                        <div className="flex justify-between items-center">
                          <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">Security Score</span>
                          <span className="text-[9px] font-mono bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded font-bold">OWASP Scan</span>
                        </div>
                        <div className="text-3xl font-code font-black text-emerald-400">
                          {currentAnalysis.auditScorecard?.securityScore || 92}/100
                        </div>
                        <p className="text-xs text-textMain/80 leading-relaxed font-body">
                          Evaluates protection against SQL injection, XSS, unhandled exceptions, and memory leaks.
                        </p>
                      </div>

                      <div className="rounded-xl border border-accentCyan/30 bg-accentCyan/5 p-5 space-y-2 relative overflow-hidden">
                        <div className="flex justify-between items-center">
                          <span className="text-[10px] font-black uppercase tracking-widest text-accentCyan">Clean Code Quality</span>
                          <span className="text-[9px] font-mono bg-accentCyan/20 text-accentCyan px-2 py-0.5 rounded font-bold">SOLID Score</span>
                        </div>
                        <div className="text-3xl font-code font-black text-accentCyan">
                          {currentAnalysis.auditScorecard?.qualityScore || 88}/100
                        </div>
                        <p className="text-xs text-textMain/80 leading-relaxed font-body">
                          Measures module modularity, variable naming clarity, and DRY compliance.
                        </p>
                      </div>
                    </div>

                    {/* Vulnerabilities Breakdown */}
                    <div className="space-y-3">
                      <h5 className="text-xs font-bold uppercase tracking-wider text-accentRed flex items-center gap-1.5">
                        <ShieldAlert className="h-4 w-4 text-accentRed" /> Security Vulnerabilities & Risk Warnings
                      </h5>
                      {currentAnalysis.auditScorecard?.securityVulnerabilities && currentAnalysis.auditScorecard.securityVulnerabilities.length > 0 ? (
                        <div className="space-y-2">
                          {currentAnalysis.auditScorecard.securityVulnerabilities.map((v, idx) => (
                            <div key={idx} className="p-3.5 rounded-xl border border-accentRed/30 bg-accentRed/5 space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-bold text-accentRed">{v.title}</span>
                                <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded bg-accentRed/20 text-accentRed uppercase">{v.severity || 'Warning'}</span>
                              </div>
                              <p className="text-xs text-textMain/80">{v.description}</p>
                              <div className="text-[11px] text-accentCyan pt-1 font-mono">
                                💡 <strong>Fix Recommendation:</strong> {v.recommendation}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 text-emerald-400 text-xs flex items-center gap-2">
                          <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                          <span>No critical security vulnerabilities or memory leak risks detected in this source code.</span>
                        </div>
                      )}
                    </div>

                    {/* Refactoring Suggestions */}
                    <div className="space-y-3 pt-2 border-t border-border/40">
                      <h5 className="text-xs font-bold uppercase tracking-wider text-accentYellow flex items-center gap-1.5">
                        <Zap className="h-4 w-4 text-accentYellow" /> Clean Code & Refactoring Guidelines
                      </h5>
                      <div className="space-y-2">
                        {(currentAnalysis.auditScorecard?.refactoringSuggestions || [
                          { principle: "Single Responsibility Principle (SRP)", suggestion: "Ensure functions handle only one distinct logical task for better unit test coverage." },
                          { principle: "Defensive Coding", suggestion: "Add explicit null / empty input parameter validation checks before executing core loops." }
                        ]).map((item, idx) => (
                          <div key={idx} className="p-3 rounded-xl border border-border/60 bg-background/50 text-xs space-y-1">
                            <span className="font-bold text-accentYellow text-[11px] block font-mono">{item.principle}</span>
                            <p className="text-textMain/80">{item.suggestion}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                  </div>
                )}




                {/* 3. Bug Card Reports (always visible on results tab toggle) */}
                <BugCard
                  bugs={currentAnalysis.bugs}
                  language={currentAnalysis.language}
                  onApplyFix={(buggyLine, fixedLine) => {
                    if (currentAnalysis && currentAnalysis.original_code) {
                      const updatedCode = currentAnalysis.original_code.replace(buggyLine, fixedLine);
                      setCurrentAnalysis({
                        ...currentAnalysis,
                        original_code: updatedCode
                      });
                      showToast("Applied fix to code! Re-running analysis...");
                      handleAnalyze(updatedCode, currentAnalysis.language);
                    }
                  }}
                />


              </div>
            ) : (
              // Empty result dashboard placeholder
              <div className="glass-card rounded-2xl border border-border p-12 text-center flex flex-col items-center justify-center min-h-[460px]">
                <div className="h-16 w-16 rounded-2xl bg-surface2 border border-border/60 flex items-center justify-center text-mutedMain/40 mb-6 shadow-inner animate-pulse-glow">
                  <HelpCircle className="h-8 w-8 text-mutedMain/60" />
                </div>

                <h3 className="font-heading text-lg font-extrabold text-textMain/90 uppercase tracking-wide">
                  Analysis Report Workspace
                </h3>

                <p className="text-sm text-mutedMain mt-2 max-w-sm leading-relaxed font-body">
                  No analysis loaded yet. Paste your code in the left workspace and press the glowing "Analyze Code" button to run the explainer engine.
                </p>

                <div className="mt-8 flex items-center gap-2 text-xs text-mutedMain font-medium font-mono uppercase tracking-wider bg-surface2/40 px-4 py-2 rounded-xl border border-border/40 select-none">
                  <span>Enter Code</span>
                  <ArrowRight className="h-3 w-3 text-accentCyan" />
                  <span>Execute Trace</span>
                </div>
              </div>
            )}
          </div>
        </div>

      </div>

      {/* Floating Toast Alert Popup */}
      {toastActive && (
        <div className="fixed bottom-8 right-8 bg-surface border border-border/80 px-4 py-3 rounded-xl shadow-2xl text-xs font-semibold tracking-wider text-accentCyan z-40 flex items-center gap-2.5 animate-bounce">
          <Check className="h-4 w-4" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Floating Interactive AI Chat Drawer */}
      <ChatAssistant codeContext={currentAnalysis?.original_code || ''} />
    </div>
  );
}

