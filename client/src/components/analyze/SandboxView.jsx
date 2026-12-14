import React from 'react';
import { Play, Pause, ChevronLeft, ChevronRight, RotateCcw, Cpu, Box, Code } from 'lucide-react';

function getStackFramesForStep(stepIdx, steps) {
  const frames = ['Global Context'];
  for (let i = 0; i <= stepIdx; i++) {
    const s = steps[i];
    if (!s) continue;
    const titleLower = (s.title || '').toLowerCase();
    const lineLower = (s.line || '').toLowerCase();

    if (
      titleLower.includes('function') ||
      titleLower.includes('method') ||
      (titleLower.includes('declaration') && !titleLower.includes('class'))
    ) {
      const nameMatch = (s.line || '').match(/(?:function|def|void|int|public static \w+)\s+([a-zA-Z0-9_]+)/);
      const funcName = nameMatch ? `${nameMatch[1]}()` : 'localScope()';
      if (!frames.includes(funcName)) frames.push(funcName);
    }

    if (
      titleLower.includes('recursion') ||
      titleLower.includes('recursive') ||
      (lineLower.includes('return ') &&
        (lineLower.includes('fib') || lineLower.includes('fac') || lineLower.includes('getfib')))
    ) {
      const callMatch = (s.line || '').match(/([a-zA-Z_][a-zA-Z0-9_]*)\s*\(\s*([a-zA-Z0-9_\s\-+*]+)\s*\)/);
      frames.push(callMatch ? `${callMatch[1]}(${callMatch[2].trim()})` : `recursiveFrame(${i})`);
    }
  }
  return frames;
}

function getVariablesForStep(stepIdx, steps) {
  const vars = {};
  for (let i = 0; i <= stepIdx; i++) {
    const s = steps[i];
    if (!s) continue;
    const line = s.line || '';

    const jsMatch = line.match(/(?:let|const|var)\s+([a-zA-Z0-9_]+)\s*=\s*([^;]+)/);
    if (jsMatch) vars[jsMatch[1]] = jsMatch[2].trim();

    const pyMatch = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([^#\n]+)/);
    if (pyMatch && !line.includes('def ') && !line.includes('import ') && !line.includes('return ')) {
      vars[pyMatch[1]] = pyMatch[2].trim();
    }

    const cppMatch = line.match(/(?:int|double|float|String|char|let|const)\s+([a-zA-Z0-9_]+)\s*=\s*([^;]+)/);
    if (cppMatch) vars[cppMatch[1]] = cppMatch[2].trim();

    if (line.includes('(') && line.includes(')')) {
      const paramMatch = line.match(/\(([a-zA-Z0-9_\s,]+)\)/);
      if (paramMatch) {
        paramMatch[1].split(',').forEach((p) => {
          const name = p.trim().split(/\s+/).pop();
          if (name && name !== 'String[]' && name !== 'args' && !vars[name]) {
            vars[name] = 'Allocated';
          }
        });
      }
    }
  }

  return Object.entries(vars).map(([name, val], idx) => ({
    name,
    value: val,
    address: `0x7FFD${(2820 + idx * 8).toString(16).toUpperCase()}`,
  }));
}

export default function SandboxView({ steps, sandboxStep, setSandboxStep, isPlaying, setIsPlaying }) {
  const currentStep = steps[sandboxStep] || {};
  const stackFrames = getStackFramesForStep(sandboxStep, steps);
  const variables = getVariablesForStep(sandboxStep, steps);

  return (
    <div className="glass-card rounded-2xl border border-border/80 p-6 bg-surface shadow-2xl space-y-6 text-left animate-fade-in relative overflow-hidden">
      <div className="flex flex-col sm:flex-row items-center justify-between border-b border-border/40 pb-4 gap-4">
        <div>
          <h4 className="font-heading text-sm font-extrabold uppercase tracking-widest text-accentCyan flex items-center gap-1.5">
            <Cpu className="h-4.5 w-4.5 text-accentCyan" /> Memory Sandbox Frame
          </h4>
          <p className="text-[10px] text-mutedMain">Interactive Stack &amp; Register Stepper</p>
        </div>

        <div className="flex items-center gap-2 bg-background/60 p-1.5 rounded-xl border border-border/60 shadow-inner">
          <button
            type="button"
            aria-label="Previous execution step"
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
            type="button"
            aria-label={isPlaying ? 'Pause autoplay' : 'Autoplay execution frames'}
            onClick={() => setIsPlaying(!isPlaying)}
            className="p-2 rounded-lg bg-accentCyan/10 text-accentCyan border border-accentCyan/20 hover:bg-accentCyan hover:text-background transition-all cursor-pointer shadow-md shadow-accentCyan/5"
            title={isPlaying ? 'Pause autoplay' : 'Autoplay execution frames'}
          >
            {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
          </button>

          <button
            type="button"
            aria-label="Next execution step"
            onClick={() => {
              setSandboxStep((prev) => Math.min(prev + 1, steps.length - 1));
              setIsPlaying(false);
            }}
            disabled={sandboxStep === steps.length - 1}
            className="p-1.5 rounded-lg text-mutedMain hover:text-textMain hover:bg-surface disabled:opacity-30 disabled:pointer-events-none transition-all cursor-pointer"
            title="Next execution step"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            aria-label="Reset sandbox stepper"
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

      <div className="space-y-1">
        <div className="flex justify-between text-[10px] text-mutedMain font-mono">
          <span>STEP {sandboxStep + 1} OF {steps.length}</span>
          <span className="text-accentCyan font-bold uppercase tracking-widest">{currentStep.title}</span>
        </div>
        <div className="h-2 w-full bg-background rounded-full overflow-hidden border border-border/40 shadow-inner">
          <div
            className="h-full bg-gradient-to-r from-accentCyan to-accentPurple transition-all duration-300"
            style={{ width: `${((sandboxStep + 1) / Math.max(steps.length, 1)) * 100}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-border/60 bg-background/60 p-4 space-y-2">
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-accentPurple flex items-center gap-1.5">
            <Box className="h-3.5 w-3.5" /> Active Call Stack
          </span>
          <div className="space-y-1.5">
            {stackFrames.map((frame, fIdx) => (
              <div
                key={fIdx}
                className="px-3 py-1.5 rounded-lg bg-surface2/60 border border-border/40 text-xs font-code text-textMain"
              >
                {frame}
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-border/60 bg-background/60 p-4 space-y-2">
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-accentCyan flex items-center gap-1.5">
            <Cpu className="h-3.5 w-3.5" /> Variable Registers
          </span>
          {variables.length > 0 ? (
            <div className="space-y-1.5">
              {variables.map((v, vIdx) => (
                <div
                  key={vIdx}
                  className="px-3 py-1.5 rounded-lg bg-surface2/60 border border-border/40 text-xs font-code flex items-center justify-between gap-2"
                >
                  <span className="text-accentCyan font-bold">{v.name}</span>
                  <span className="text-textMain truncate">{v.value}</span>
                  <span className="text-[10px] text-mutedMain">{v.address}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-mutedMain">No variable assignments in this frame yet.</p>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-border/50 bg-background/45 p-4 space-y-2 border-l-2 border-l-accentCyan shadow-md">
        <div className="flex justify-between items-center">
          <span className="text-[9px] font-black uppercase tracking-widest text-accentCyan flex items-center gap-1">
            <Code className="h-3 w-3" /> CURRENT EXECUTING LINE
          </span>
          {currentStep.analogy && (
            <span className="text-[8px] px-1.5 py-0.5 rounded bg-accentYellow/15 text-accentYellow font-sans font-black tracking-wider uppercase flex items-center gap-0.5">
              💡 Analogy Available
            </span>
          )}
        </div>

        <div className="rounded bg-surface px-3 py-2 font-code text-xs text-textMain/90 overflow-x-auto text-left border border-border/30">
          {currentStep.line || '// Empty scope frame'}
        </div>

        <p className="text-xs text-textMain/75 leading-relaxed pt-1">{currentStep.explanation}</p>
      </div>
    </div>
  );
}
