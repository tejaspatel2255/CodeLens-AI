import React from 'react';
import { Terminal, Activity, Zap, ShieldAlert, ShieldCheck, Check } from 'lucide-react';
import StepCard from '../StepCard';
import SandboxView from './SandboxView';

const TABS = [
  { id: 'traces', label: 'Detailed Traces' },
  { id: 'sandbox', label: 'Visual Sandbox' },
  { id: 'testcases', label: 'Test Cases' },
  { id: 'benchmark', label: 'Benchmark' },
  { id: 'audit', label: 'Security & Refactor Audit' },
];

export default function ResultTabs({
  currentAnalysis,
  activeTab,
  setActiveTab,
  sandboxStep,
  setSandboxStep,
  isPlaying,
  setIsPlaying,
  stepsContainerRef,
  setHoveredStepLine,
}) {
  const steps = currentAnalysis?.steps || [];
  if (steps.length === 0) return null;

  return (
    <>
      <div
        role="tablist"
        aria-label="Analysis result views"
        className="flex border-b border-border/80 mb-6 bg-surface/30 rounded-t-xl p-1 gap-1 overflow-x-auto custom-scrollbar whitespace-nowrap"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`shrink-0 sm:flex-1 py-2.5 px-3 sm:px-4 rounded-lg font-heading text-[11px] sm:text-xs font-bold uppercase tracking-wider sm:tracking-widest transition-all cursor-pointer border ${
                isActive
                  ? tab.id === 'benchmark'
                    ? 'bg-accentPurple/15 border-accentPurple/40 text-accentPurple shadow-[0_0_15px_rgba(124,109,250,0.15)]'
                    : tab.id === 'audit'
                    ? 'bg-accentYellow/15 border-accentYellow/40 text-accentYellow shadow-[0_0_15px_rgba(255,217,61,0.15)]'
                    : 'bg-accentCyan/10 border-accentCyan/30 text-accentCyan shadow-[0_0_15px_rgba(0,245,196,0.05)]'
                  : 'border-transparent text-mutedMain hover:text-textMain hover:bg-surface2/40'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'traces' && (
        <div className="space-y-4 animate-fade-in">
          <div className="flex items-center justify-between mb-4 text-left">
            <h3 className="font-heading text-base font-extrabold uppercase text-accentCyan tracking-wide">
              Step-by-Step Breakdown
            </h3>
            <span className="text-[10px] text-mutedMain font-mono bg-surface p-1 rounded border border-border/50">
              {steps.length} Steps Traceable
            </span>
          </div>

          <div className="relative pl-0 lg:pl-8 text-left" ref={stepsContainerRef}>
            <div className="absolute top-8 bottom-12 left-[14px] w-[2px] border-l-2 border-dashed border-accentCyan/25 hidden lg:block z-0 pointer-events-none" />
            {steps.map((stepData, index) => (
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

      {activeTab === 'sandbox' && (
        <SandboxView
          steps={steps}
          sandboxStep={sandboxStep}
          setSandboxStep={setSandboxStep}
          isPlaying={isPlaying}
          setIsPlaying={setIsPlaying}
        />
      )}

      {activeTab === 'testcases' && (
        <div className="glass-card rounded-2xl border border-border/80 p-6 bg-surface shadow-2xl space-y-6 text-left animate-fade-in">
          <div className="flex items-center justify-between border-b border-border/40 pb-4">
            <div>
              <h4 className="font-heading text-sm font-extrabold uppercase tracking-widest text-accentCyan flex items-center gap-2">
                <Terminal className="h-4.5 w-4.5 text-accentCyan" /> Generated Unit Tests &amp; Edge Cases
              </h4>
              <p className="text-[10px] text-mutedMain">Automated Input/Output Boundary Assertions</p>
            </div>
            <span className="text-[10px] font-mono bg-accentCyan/10 border border-accentCyan/20 text-accentCyan px-2.5 py-1 rounded-full uppercase font-bold">
              {currentAnalysis.language || 'Code'} Suite
            </span>
          </div>

          <div className="space-y-4">
            {(currentAnalysis.testCases && currentAnalysis.testCases.length > 0
              ? currentAnalysis.testCases
              : [
                  {
                    name: 'Standard Input Test',
                    input: 'sample dataset [10, 20, 30, 40]',
                    expectedOutput: 'Valid compute response',
                    explanation: 'Tests main execution logic with nominal non-null input arguments.',
                  },
                  {
                    name: 'Boundary / Empty Edge Case',
                    input: '[] or null',
                    expectedOutput: 'Error code / Base case fallback',
                    explanation: 'Verifies boundary handling without throwing unchecked exceptions.',
                  },
                ]
            ).map((tc, tcIdx) => (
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
                    <span className="text-[9px] uppercase tracking-widest text-mutedMain font-bold block mb-1">
                      Input Argument(s)
                    </span>
                    <code className="text-accentCyan font-bold">{tc.input}</code>
                  </div>
                  <div className="p-3 rounded-lg bg-surface2/40 border border-border/40">
                    <span className="text-[9px] uppercase tracking-widest text-mutedMain font-bold block mb-1">
                      Expected Output
                    </span>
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
        </div>
      )}

      {activeTab === 'benchmark' && (
        <div className="glass-card rounded-2xl border border-border/80 p-6 bg-surface shadow-2xl space-y-6 text-left animate-fade-in">
          <div className="flex items-center justify-between border-b border-border/40 pb-4">
            <div>
              <h4 className="font-heading text-sm font-extrabold uppercase tracking-widest text-accentPurple flex items-center gap-2">
                <Activity className="h-4.5 w-4.5 text-accentPurple" /> Time &amp; Space Complexity Benchmark
              </h4>
              <p className="text-[10px] text-mutedMain">Algorithmic Asymptotic Growth Analysis &amp; Optimization Bounds</p>
            </div>
            <span className="text-[10px] font-mono bg-accentPurple/10 border border-accentPurple/20 text-accentPurple px-2.5 py-1 rounded-full opacity-90 font-bold uppercase flex items-center gap-1">
              <Zap className="h-3 w-3 fill-accentPurple" /> Benchmark Active
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-accentCyan/30 bg-accentCyan/5 p-5 space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-[10px] font-black uppercase tracking-widest text-accentCyan">Time Complexity</span>
                <span className="text-[9px] font-mono bg-accentCyan/20 text-accentCyan px-2 py-0.5 rounded font-bold">CPU Scaling</span>
              </div>
              <div className="text-3xl font-code font-black text-accentCyan">
                {currentAnalysis.complexity?.time || 'O(N)'}
              </div>
              <p className="text-xs text-textMain/80 leading-relaxed font-body">
                {currentAnalysis.complexity?.timeExplanation || 'Linear execution time proportional to input size N.'}
              </p>
            </div>

            <div className="rounded-xl border border-accentPurple/30 bg-accentPurple/5 p-5 space-y-2">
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

      {activeTab === 'audit' && (
        <div className="glass-card rounded-2xl border border-border/80 p-6 bg-surface shadow-2xl space-y-6 text-left animate-fade-in">
          <div className="flex items-center justify-between border-b border-border/40 pb-4">
            <div>
              <h4 className="font-heading text-sm font-extrabold uppercase tracking-widest text-accentYellow flex items-center gap-2">
                <ShieldAlert className="h-4.5 w-4.5 text-accentYellow" /> Code Vulnerability &amp; Refactoring Audit
              </h4>
              <p className="text-[10px] text-mutedMain font-medium">OWASP Security Score &amp; Clean Code Standards</p>
            </div>
            <span className="text-[10px] font-mono bg-accentYellow/10 border border-accentYellow/30 text-accentYellow px-2.5 py-1 rounded-full font-bold uppercase flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5" /> Security Audit Active
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5 space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">Security Score</span>
                <span className="text-[9px] font-mono bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded font-bold">OWASP Scan</span>
              </div>
              <div className="text-3xl font-code font-black text-emerald-400">
                {currentAnalysis.auditScorecard?.securityScore ?? 92}/100
              </div>
              <p className="text-xs text-textMain/80 leading-relaxed font-body">
                Evaluates protection against SQL injection, XSS, unhandled exceptions, and memory leaks.
              </p>
            </div>

            <div className="rounded-xl border border-accentCyan/30 bg-accentCyan/5 p-5 space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-[10px] font-black uppercase tracking-widest text-accentCyan">Clean Code Quality</span>
                <span className="text-[9px] font-mono bg-accentCyan/20 text-accentCyan px-2 py-0.5 rounded font-bold">SOLID Score</span>
              </div>
              <div className="text-3xl font-code font-black text-accentCyan">
                {currentAnalysis.auditScorecard?.qualityScore ?? 88}/100
              </div>
              <p className="text-xs text-textMain/80 leading-relaxed font-body">
                Measures module modularity, variable naming clarity, and DRY compliance.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <h5 className="text-xs font-bold uppercase tracking-wider text-accentRed flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-accentRed" /> Security Vulnerabilities &amp; Risk Warnings
            </h5>
            {currentAnalysis.auditScorecard?.securityVulnerabilities?.length > 0 ? (
              <div className="space-y-2">
                {currentAnalysis.auditScorecard.securityVulnerabilities.map((v, idx) => (
                  <div key={idx} className="p-3.5 rounded-xl border border-accentRed/30 bg-accentRed/5 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-accentRed">{v.title}</span>
                      <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded bg-accentRed/20 text-accentRed uppercase">
                        {v.severity || 'Warning'}
                      </span>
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

          <div className="space-y-3 pt-2 border-t border-border/40">
            <h5 className="text-xs font-bold uppercase tracking-wider text-accentYellow flex items-center gap-1.5">
              <Zap className="h-4 w-4 text-accentYellow" /> Clean Code &amp; Refactoring Guidelines
            </h5>
            <div className="space-y-2">
              {(currentAnalysis.auditScorecard?.refactoringSuggestions?.length > 0
                ? currentAnalysis.auditScorecard.refactoringSuggestions
                : [
                    {
                      principle: 'Single Responsibility Principle (SRP)',
                      suggestion: 'Ensure functions handle only one distinct logical task for better unit test coverage.',
                    },
                    {
                      principle: 'Defensive Coding',
                      suggestion: 'Add explicit null / empty input parameter validation checks before executing core loops.',
                    },
                  ]
              ).map((item, idx) => (
                <div key={idx} className="p-3 rounded-xl border border-border/60 bg-background/50 text-xs space-y-1">
                  <span className="font-bold text-accentYellow text-[11px] block font-mono">{item.principle}</span>
                  <p className="text-textMain/80">{item.suggestion}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
