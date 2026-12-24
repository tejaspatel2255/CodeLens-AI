import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useAnalyze } from '../hooks/useAnalyze';
import CodeEditor from '../components/CodeEditor';
import FlowSummary from '../components/FlowSummary';
import BugCard from '../components/BugCard';
import LoadingAnimation from '../components/LoadingAnimation';
import ChatAssistant from '../components/ChatAssistant';
import ErrorBoundary from '../components/ErrorBoundary';
import ReportExportMenu from '../components/analyze/ReportExportMenu';
import ResultTabs from '../components/analyze/ResultTabs';
import { safeCopy } from '../lib/clipboard';
import {
  HelpCircle,
  Share2,
  Check,
  ArrowRight,
  History,
  Terminal,
  AlertCircle,
} from 'lucide-react';

export default function Analyze() {
  const {
    currentAnalysis,
    setCurrentAnalysis,
    fetchAnalysisById,
    shareAnalysis,
    sidebarOpen,
    setSidebarOpen,
    confirmAction,
    notify,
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

  const [activeTab, setActiveTab] = useState('traces');
  const [sandboxStep, setSandboxStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const resultsRef = useRef(null);
  const stepsContainerRef = useRef(null);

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
          showToast('Shared analysis loaded!');
        } catch (err) {
          setCurrentAnalysis(null);
          setIsSharedView(true);
          setSharedError(err.message || 'This shared analysis was not found or is private.');
        } finally {
          setQueryLoading(false);
        }
      };
      loadSharedAnalysis();
    } else {
      setIsSharedView(false);
      setSharedError(null);
    }
  }, [searchParams, fetchAnalysisById, setCurrentAnalysis, setError]);

  useEffect(() => {
    if (currentAnalysis && resultsRef.current) {
      setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 300);
    }
  }, [currentAnalysis]);

  useEffect(() => {
    setActiveTab('traces');
    setSandboxStep(0);
    setIsPlaying(false);
  }, [currentAnalysis]);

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
      }, 2500);
    } else {
      clearInterval(interval);
    }
    return () => clearInterval(interval);
  }, [isPlaying, currentAnalysis]);

  useEffect(() => {
    const handleScroll = () => {
      if (!stepsContainerRef.current) return;
      const container = stepsContainerRef.current;
      const windowHeight = window.innerHeight;
      const totalHeight = container.scrollHeight;
      const scrolled = window.scrollY - (container.offsetTop - 80);
      const maxScroll = totalHeight - windowHeight + 150;

      if (scrolled <= 0) setScrollProgress(0);
      else if (scrolled >= maxScroll) setScrollProgress(100);
      else setScrollProgress((scrolled / maxScroll) * 100);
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

  const handleAnalyze = async (code, language) => {
    try {
      setIsSharedView(false);
      setSharedError(null);
      const result = await analyze(code, language);
      if (result && result.saved === false) {
        showToast('Result not saved, sharing unavailable.');
      } else {
        showToast('Analysis complete! Traces generated.');
      }
    } catch {
      // Handled by hook error state
    }
  };

  const handleShareToggle = async (desiredPublic) => {
    if (!currentAnalysis || !currentAnalysis.id || currentAnalysis.saved === false || currentAnalysis.isSample) {
      showToast('Result not saved, sharing unavailable.');
      return;
    }

    if (desiredPublic) {
      const ok = await confirmAction({
        title: 'Make Analysis Public?',
        message: 'Anyone with the link can view this code.',
        confirmLabel: 'Make Public & Copy Link',
      });
      if (!ok) return;
    }

    setShareBusy(true);
    try {
      const res = await shareAnalysis(currentAnalysis.id, desiredPublic);
      if (res.isPublic) {
        const shareUrl = `${window.location.origin}${res.shareUrl || `/analyze?id=${currentAnalysis.id}`}`;
        const copied = await safeCopy(shareUrl);
        if (copied.ok) {
          setCopiedLink(true);
          showToast('Analysis is now public and share link copied!');
          setTimeout(() => setCopiedLink(false), 2000);
        } else {
          notify?.('Analysis is public. Copy link from the Copy Share Link button.', 'info');
        }
      } else {
        setCopiedLink(false);
        showToast('Analysis is now private.');
      }
    } catch (err) {
      notify?.(err.message || 'Unable to update sharing settings.', 'error');
    } finally {
      setShareBusy(false);
    }
  };

  const handleCopyShareUrl = async () => {
    if (!currentAnalysis?.id || !currentAnalysis?.isPublic) return;
    const shareUrl = `${window.location.origin}/analyze?id=${currentAnalysis.id}`;
    const res = await safeCopy(shareUrl);
    if (res.ok) {
      setCopiedLink(true);
      showToast('Share link copied to clipboard!');
      setTimeout(() => setCopiedLink(false), 2000);
    } else {
      notify?.('Copy failed. Please copy the URL from your address bar.', 'error');
    }
  };

  const handleAnalyzeOwnCode = () => {
    setIsSharedView(false);
    setSharedError(null);
    setCurrentAnalysis(null);
    setSearchParams({});
  };

  return (
    <div className="relative min-h-[calc(100vh-4rem)] w-full py-8 bg-background">
      <div className="absolute h-96 w-96 rounded-full bg-accentCyan/3 blur-[120px] top-10 left-10 pointer-events-none" />
      <div className="absolute h-96 w-96 rounded-full bg-accentPurple/3 blur-[120px] bottom-10 right-10 pointer-events-none" />

      {(loading || queryLoading) && <LoadingAnimation />}

      {currentAnalysis && currentAnalysis.steps?.length > 0 && activeTab === 'traces' && (
        <div className="fixed top-[64px] left-0 right-0 h-[2px] z-30 pointer-events-none overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-accentCyan to-accentPurple transition-all duration-150"
            style={{ width: `${scrollProgress}%` }}
          />
        </div>
      )}

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row gap-4 sm:items-center justify-between mb-8 text-left">
          <div>
            <h1 className="font-heading text-xl sm:text-2xl lg:text-3xl font-black uppercase tracking-wide flex items-center gap-2">
              <Terminal className="h-5 w-5 sm:h-6 sm:w-6 text-accentCyan shrink-0" /> <span>Debugging Dashboard</span>
            </h1>
            <p className="text-xs text-mutedMain mt-0.5">
              Write, drop, or import code snippets to generate execution trees.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <ReportExportMenu currentAnalysis={currentAnalysis} onToast={showToast} />

            {currentAnalysis && !isSharedView && !currentAnalysis.isSample && (
              <div className="flex items-center gap-2">
                {currentAnalysis.isPublic ? (
                  <>
                    <button
                      type="button"
                      onClick={handleCopyShareUrl}
                      disabled={!currentAnalysis.id || currentAnalysis.saved === false}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-semibold text-emerald-400 uppercase tracking-widest transition-all cursor-pointer disabled:opacity-40"
                      title="Copy public share link"
                    >
                      {copiedLink ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
                      <span>{copiedLink ? 'Copied' : 'Copy Share Link'}</span>
                    </button>
                    <button
                      type="button"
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
                    type="button"
                    onClick={() => handleShareToggle(true)}
                    disabled={shareBusy || !currentAnalysis.id || currentAnalysis.saved === false}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-accentCyan/20 bg-accentCyan/5 hover:border-accentCyan/40 hover:bg-accentCyan/10 text-xs font-semibold text-accentCyan uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(0,245,196,0.05)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    title={!currentAnalysis.id || currentAnalysis.saved === false ? 'Result not saved, sharing unavailable' : 'Share public link'}
                  >
                    <Share2 className="h-4 w-4" />
                    <span>{shareBusy ? 'Sharing...' : 'Share'}</span>
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-border bg-surface hover:bg-surface2 text-xs font-semibold text-textMain uppercase tracking-widest transition-all cursor-pointer"
            >
              <History className="h-4 w-4" />
              <span>Logs</span>
            </button>
          </div>
        </div>

        {isSharedView && !sharedError && currentAnalysis && (
          <div className="mb-6 rounded-xl border border-accentPurple/40 bg-accentPurple/10 p-4 text-xs sm:text-sm text-textMain flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm animate-fade-in">
            <div className="flex items-center gap-2.5">
              <Share2 className="h-4 w-4 text-accentPurple shrink-0" />
              <span>
                <strong className="text-accentPurple uppercase tracking-wider">Shared analysis</strong> — Read-only view (not saved to your history).
              </span>
            </div>
            <button
              type="button"
              onClick={handleAnalyzeOwnCode}
              className="px-4 py-2 rounded-xl bg-accentCyan text-background font-heading text-xs font-black uppercase tracking-wider hover:opacity-90 transition-opacity cursor-pointer shrink-0"
            >
              Analyze your own code
            </button>
          </div>
        )}

        {isSharedView && sharedError && (
          <div role="alert" className="mb-6 rounded-xl border border-accentRed/30 bg-accentRed/5 p-6 text-sm text-accentRed flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm animate-fade-in">
            <div>
              <p className="font-bold">Shared analysis unavailable</p>
              <p className="text-xs text-textMain/80 mt-1">{sharedError}</p>
            </div>
            <button
              type="button"
              onClick={handleAnalyzeOwnCode}
              className="px-4 py-2 rounded-xl bg-accentCyan text-background font-heading text-xs font-black uppercase tracking-wider hover:opacity-90 transition-opacity cursor-pointer shrink-0"
            >
              Analyze your own code
            </button>
          </div>
        )}

        {currentAnalysis && currentAnalysis.saved === false && !isSharedView && (
          <div role="status" className="mb-6 rounded-xl border border-accentYellow/40 bg-accentYellow/10 p-3.5 text-xs text-accentYellow flex items-center gap-2.5 shadow-sm">
            <span className="font-bold">⚠️ Result not saved, sharing unavailable.</span>
            <span className="text-textMain/80">Your analysis is shown below, but could not be saved to history.</span>
          </div>
        )}

        {error && (
          <div role="alert" className="mb-6 rounded-xl border border-accentRed/30 bg-accentRed/5 p-4 text-sm text-accentRed flex gap-3 text-left items-start shadow-[0_0_15px_rgba(255,107,107,0.05)] animate-fade-in">
            <span className="font-bold flex-shrink-0 mt-0.5">⚠️ Error:</span>
            <p>{error}</p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 lg:sticky lg:top-20 z-10">
            <CodeEditor onAnalyze={handleAnalyze} loading={loading} activeLine={hoveredStepLine} />
          </div>

          <div className="lg:col-span-7" ref={resultsRef} id="analysis-results-panel">
            <ErrorBoundary
              title="Unable to render analysis results"
              description="The AI response contained an unexpected shape. You can reset the panel and run your analysis again."
              resetLabel="Reset Results Panel"
              onReset={() => setCurrentAnalysis(null)}
            >
              {currentAnalysis ? (
                <div className="space-y-6">
                  <div
                    role="note"
                    className="rounded-xl border border-accentYellow/30 bg-accentYellow/10 px-4 py-2.5 text-xs text-accentYellow flex items-center gap-2"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>AI can be wrong; review all explanations, complexity notes, and suggested fixes before use.</span>
                  </div>

                  <FlowSummary
                    flow={currentAnalysis.flow}
                    concepts={currentAnalysis.concepts}
                    optimizations={currentAnalysis.optimizations}
                    steps={currentAnalysis.steps}
                    complexity={currentAnalysis.complexity}
                  />

                  <ResultTabs
                    currentAnalysis={currentAnalysis}
                    activeTab={activeTab}
                    setActiveTab={setActiveTab}
                    sandboxStep={sandboxStep}
                    setSandboxStep={setSandboxStep}
                    isPlaying={isPlaying}
                    setIsPlaying={setIsPlaying}
                    stepsContainerRef={stepsContainerRef}
                    setHoveredStepLine={setHoveredStepLine}
                  />

                  <BugCard
                    bugs={currentAnalysis.bugs}
                    language={currentAnalysis.language}
                    onApplyFix={
                      isSharedView
                        ? undefined
                        : (buggyLine, fixedLine) => {
                            if (currentAnalysis && currentAnalysis.original_code) {
                              const updatedCode = currentAnalysis.original_code.replace(buggyLine, fixedLine);
                              setCurrentAnalysis({
                                ...currentAnalysis,
                                original_code: updatedCode,
                              });
                              showToast('Applied fix to code! Re-running analysis...');
                              handleAnalyze(updatedCode, currentAnalysis.language);
                            }
                          }
                    }
                  />
                </div>
              ) : (
                <div className="glass-card rounded-2xl border border-border p-12 text-center flex flex-col items-center justify-center min-h-[460px]">
                  <div className="h-16 w-16 rounded-2xl bg-surface2 border border-border/60 flex items-center justify-center text-mutedMain/40 mb-6 shadow-inner animate-pulse-glow">
                    <HelpCircle className="h-8 w-8 text-mutedMain/60" />
                  </div>
                  <h3 className="font-heading text-lg font-extrabold text-textMain/90 uppercase tracking-wide">
                    Analysis Report Workspace
                  </h3>
                  <p className="text-sm text-mutedMain mt-2 max-w-sm leading-relaxed font-body">
                    No analysis loaded yet. Paste your code in the left workspace and press "Analyze Code" to run the explainer engine.
                  </p>
                  <div className="mt-8 flex items-center gap-2 text-xs text-mutedMain font-medium font-mono uppercase tracking-wider bg-surface2/40 px-4 py-2 rounded-xl border border-border/40 select-none">
                    <span>Enter Code</span>
                    <ArrowRight className="h-3 w-3 text-accentCyan" />
                    <span>Execute Trace</span>
                  </div>
                </div>
              )}
            </ErrorBoundary>
          </div>
        </div>
      </div>

      {toastActive && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-8 right-8 bg-surface border border-border/80 px-4 py-3 rounded-xl shadow-2xl text-xs font-semibold tracking-wider text-accentCyan z-40 flex items-center gap-2.5"
        >
          <Check className="h-4 w-4" />
          <span>{toastMsg}</span>
        </div>
      )}

      <ChatAssistant codeContext={currentAnalysis?.original_code || ''} />
    </div>
  );
}
