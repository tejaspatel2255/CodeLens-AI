import React, { useState, useEffect, useRef } from 'react';
import { Network, Zap, Sparkles, Volume2, VolumeX, GraduationCap, Cpu, HardDrive, TrendingUp, Info, ChevronDown } from 'lucide-react';
import ConceptTags from './ConceptTags';

export default function FlowSummary({ flow, concepts = [], optimizations = [], steps = [], complexity }) {
  const speechSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined';

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isSpeakingDetailed, setIsSpeakingDetailed] = useState(false);
  const [showComplexityDetails, setShowComplexityDetails] = useState(false);
  const [speechRate, setSpeechRate] = useState(1.0); // 1.0, 1.25, 1.5

  const flowCharIndexRef = useRef(0);
  const detailedCharIndexRef = useRef(0);

  const getScaledRate = (rate) => {
    const r = Number(rate);
    if (r === 1.25) return 1.45;
    if (r === 1.5) return 1.9;
    return 1.0;
  };

  const cycleSpeechRate = () => {
    const rates = [1.0, 1.25, 1.5];
    const nextIdx = (rates.indexOf(speechRate) + 1) % rates.length;
    const newRate = rates[nextIdx];
    setSpeechRate(newRate);

    // If currently speaking, immediately resume narration from current position at the new speed!
    if (isSpeaking) {
      startSpeaking(newRate, true);
    } else if (isSpeakingDetailed) {
      startSpeakingDetailed(newRate, true);
    }
  };

  // Stop any active speech synthesis when component unmounts
  useEffect(() => {
    return () => {
      if (speechSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [speechSupported]);

  // 1. QUICK SUMMARY NARRATOR
  const startSpeaking = (rateToUse = speechRate, resume = false) => {
    if (!speechSupported) return;
    window.speechSynthesis.cancel();
    if (!flow) return;

    const cleanText = flow.replace(/[{}[\]"']/g, '').trim();
    const fullText = `Here is the execution flow summary: ${cleanText}`;

    let textToSpeak = fullText;
    if (resume && flowCharIndexRef.current > 0 && flowCharIndexRef.current < fullText.length) {
      textToSpeak = fullText.substring(flowCharIndexRef.current);
    } else {
      flowCharIndexRef.current = 0;
    }

    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    
    const voices = window.speechSynthesis.getVoices();
    // Prefer local system voices so utterance.rate scaling is respected by Chrome/Safari/Edge
    const selectedVoice = voices.find(v => v.lang.startsWith('en') && v.localService) ||
                          voices.find(v => v.lang.startsWith('en'));
    if (selectedVoice) utterance.voice = selectedVoice;

    utterance.rate = getScaledRate(rateToUse);
    utterance.pitch = 1.0;

    const startOffset = resume ? flowCharIndexRef.current : 0;
    utterance.onboundary = (event) => {
      if (event.name === 'word' || event.name === 'sentence') {
        flowCharIndexRef.current = startOffset + event.charIndex;
      }
    };

    utterance.onend = () => {
      setIsSpeaking(false);
      flowCharIndexRef.current = 0;
    };
    utterance.onerror = () => {
      setIsSpeaking(false);
      flowCharIndexRef.current = 0;
    };

    // Delay 80ms to allow browser audio thread to clear canceled buffer
    setTimeout(() => {
      setIsSpeaking(true);
      window.speechSynthesis.speak(utterance);
    }, 80);
  };

  const handleSpeak = () => {
    if (isSpeakingDetailed) {
      window.speechSynthesis.cancel();
      setIsSpeakingDetailed(false);
    }

    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      flowCharIndexRef.current = 0;
      return;
    }

    startSpeaking(speechRate, false);
  };

  // 2. DETAILED LINE-BY-LINE TUTOR MONOLOGUE
  const startSpeakingDetailed = (rateToUse = speechRate, resume = false) => {
    if (!speechSupported) return;
    window.speechSynthesis.cancel();
    if (!steps || steps.length === 0) return;

    // Structure a highly detailed tutoring narration
    let monologue = `Welcome to the CodeLens AI detailed walkthrough. Let's analyze this program together. `;
    
    if (flow) {
      monologue += `At a high level, the execution flow is as follows: ${flow.replace(/[{}[\]"']/g, '')}. `;
    }

    if (complexity && (complexity.time || complexity.space)) {
      monologue += `The algorithmic time complexity is ${complexity.time || 'not specified'}, and space complexity is ${complexity.space || 'not specified'}. `;
    }

    if (concepts && concepts.length > 0) {
      const names = concepts.map(c => typeof c === 'string' ? c : c.name).filter(Boolean);
      if (names.length > 0) {
        monologue += `The key computer science concepts found in this snippet include: ${names.join(', ')}. `;
      }
    }

    monologue += `Now, let's step through the logical execution sequence of the code. `;

    // Read top 5 active execution steps for precise engagement
    const speakSteps = steps.slice(0, 5);
    speakSteps.forEach((s, idx) => {
      const cleanLine = (s.line || '').replace(/[{}[\]"']/g, '').trim();
      const cleanExpl = (s.explanation || '').trim();
      monologue += `Step ${idx + 1}. In ${s.title || 'execution frame'}, on statement: ${cleanLine}. ${cleanExpl} `;
    });

    if (steps.length > 5) {
      monologue += `Following this, there are ${steps.length - 5} subsequent cycles that evaluate parameters inside your call stack frames. `;
    }

    if (optimizations && optimizations.length > 0) {
      monologue += `To make your execution more optimal, I highly recommend this performance tip: ${optimizations[0].replace(/[{}[\]"']/g, '')}. `;
    }

    monologue += `Walkthrough complete. Happy debugging!`;

    let textToSpeak = monologue;
    if (resume && detailedCharIndexRef.current > 0 && detailedCharIndexRef.current < monologue.length) {
      textToSpeak = monologue.substring(detailedCharIndexRef.current);
    } else {
      detailedCharIndexRef.current = 0;
    }

    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    
    const voices = window.speechSynthesis.getVoices();
    const selectedVoice = voices.find(v => v.lang.startsWith('en') && v.localService) ||
                          voices.find(v => v.lang.startsWith('en'));
    if (selectedVoice) utterance.voice = selectedVoice;

    utterance.rate = getScaledRate(rateToUse);
    utterance.pitch = 1.05;

    const startOffset = resume ? detailedCharIndexRef.current : 0;
    utterance.onboundary = (event) => {
      if (event.name === 'word' || event.name === 'sentence') {
        detailedCharIndexRef.current = startOffset + event.charIndex;
      }
    };

    utterance.onend = () => {
      setIsSpeakingDetailed(false);
      detailedCharIndexRef.current = 0;
    };
    utterance.onerror = () => {
      setIsSpeakingDetailed(false);
      detailedCharIndexRef.current = 0;
    };

    // Delay 80ms to allow browser audio thread to clear canceled buffer
    setTimeout(() => {
      setIsSpeakingDetailed(true);
      window.speechSynthesis.speak(utterance);
    }, 80);
  };

  const handleSpeakDetailed = () => {
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      flowCharIndexRef.current = 0;
    }

    if (isSpeakingDetailed) {
      window.speechSynthesis.cancel();
      setIsSpeakingDetailed(false);
      detailedCharIndexRef.current = 0;
      return;
    }

    startSpeakingDetailed(speechRate, false);
  };

  return (
    <div className="glass-card w-full rounded-2xl p-6 border border-border/80 bg-surface shadow-2xl mb-8 relative text-left">
      
      {/* Title Header with interactive Speaker Toggle */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-4 border-b border-border/40 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accentPurple/10 border border-accentPurple/25 text-accentPurple shadow-[0_0_15px_rgba(124,109,250,0.15)]">
            <Network className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-heading text-base sm:text-lg font-bold text-accentPurple uppercase tracking-normal sm:tracking-wide">
              Execution Flow & Complexity
            </h3>
            <p className="text-xs text-mutedMain font-medium">
              Asymptotic bounds, control flow, and algorithmic metrics.
            </p>
          </div>
        </div>

        {/* Audio Explainer Buttons bar */}
        <div className="flex items-center gap-2 flex-wrap">
          {!speechSupported ? (
            <span
              className="px-3 py-1.5 rounded-xl border border-border/60 bg-surface2/40 text-[10px] font-mono text-mutedMain"
              title="Browser speech synthesis is not supported in this environment"
            >
              Voice narration unsupported in this browser
            </span>
          ) : (
            <>
          {/* Speed Selector Toggle */}
          <button
            type="button"
            onClick={cycleSpeechRate}
            aria-label={`Voice playback speed ${speechRate}x`}
            className="px-2.5 py-1.5 rounded-xl border border-border/80 bg-surface2/60 hover:bg-surface2 text-[10px] font-mono font-bold text-accentYellow tracking-wider transition-all cursor-pointer shadow-sm hover:scale-105 active:scale-95"
            title="Click to cycle voice playback speed (1.0x, 1.25x, 1.5x)"
          >
            ⚡ {speechRate.toFixed(2).replace('.00', '')}x Speed
          </button>

          {/* Button 1: Quick Flow Summary */}
          {flow && (
            <button
              type="button"
              onClick={handleSpeak}
              aria-label={isSpeaking ? 'Stop flow narration' : 'Narrate overall control flow'}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-[10px] font-heading font-black uppercase tracking-widest transition-all duration-300 cursor-pointer shadow-lg hover:scale-102 active:scale-98 ${
                isSpeaking
                  ? 'bg-accentPurple/25 border-accentPurple text-accentPurple shadow-[0_0_20px_rgba(124,109,250,0.25)] animate-pulse'
                  : 'bg-surface2/60 border-border/80 text-mutedMain hover:text-textMain hover:border-accentPurple/40 hover:shadow-[0_0_12px_rgba(124,109,250,0.08)]'
              }`}
              title={isSpeaking ? "Mute audio tutor" : "Narrate overall control flow"}
            >
              <Volume2 className="h-4 w-4" />
              <span>{isSpeaking ? "Narrating..." : "Narrate Flow"}</span>
            </button>
          )}

          {/* Button 2: Detailed Tutor Walkthrough */}
          {steps && steps.length > 0 && (
            <button
              type="button"
              onClick={handleSpeakDetailed}
              aria-label={isSpeakingDetailed ? 'Stop detailed AI tutor' : 'Listen to detailed explanation'}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-[10px] font-heading font-black uppercase tracking-widest transition-all duration-300 cursor-pointer shadow-lg hover:scale-102 active:scale-98 ${
                isSpeakingDetailed
                  ? 'bg-accentCyan/25 border-accentCyan text-accentCyan shadow-[0_0_20px_rgba(0,245,196,0.25)] animate-pulse'
                  : 'bg-surface2/60 border-border/80 text-mutedMain hover:text-textMain hover:border-accentCyan/40 hover:shadow-[0_0_12px_rgba(0,245,196,0.08)]'
              }`}
              title={isSpeakingDetailed ? "Mute detailed tutor" : "Listen to line-by-line detailed explanation"}
            >
              <GraduationCap className="h-4 w-4" />
              <span>{isSpeakingDetailed ? "Tutor Speaking..." : "Detailed AI Tutor"}</span>
            </button>
          )}
            </>
          )}
        </div>
      </div>

      <div className="space-y-5">
        
        {/* PROMINENT TIME & SPACE COMPLEXITY BADGES */}
        {complexity && (complexity.time || complexity.space) ? (
          <div className="p-4 rounded-xl bg-surface2/40 border border-border/60 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-[10px] uppercase font-mono font-extrabold text-mutedMain tracking-wider flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5 text-accentYellow" /> Asymptotic Bounds & Complexity
              </span>

              <button
                onClick={() => setShowComplexityDetails(!showComplexityDetails)}
                className="text-[10px] font-mono font-bold text-accentCyan hover:underline flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Info className="h-3 w-3" />
                <span>{showComplexityDetails ? "Hide Explanations" : "Why this complexity?"}</span>
                <ChevronDown className={`h-3 w-3 transition-transform ${showComplexityDetails ? 'rotate-180' : ''}`} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {/* Time Complexity Badge */}
              <div className="p-3 rounded-xl bg-accentCyan/10 border border-accentCyan/30 flex items-center gap-3 shadow-[0_0_15px_rgba(0,245,196,0.05)]">
                <div className="h-8 w-8 rounded-lg bg-accentCyan/20 border border-accentCyan/40 flex items-center justify-center text-accentCyan shrink-0">
                  <Cpu className="h-4.5 w-4.5" />
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[9px] font-mono text-mutedMain uppercase tracking-wider">Time Complexity</span>
                  <span className="text-sm font-mono font-black text-accentCyan tracking-tight">
                    {complexity.time || 'O(N)'}
                  </span>
                </div>
              </div>

              {/* Space Complexity Badge */}
              <div className="p-3 rounded-xl bg-accentPurple/10 border border-accentPurple/30 flex items-center gap-3 shadow-[0_0_15px_rgba(124,109,250,0.05)]">
                <div className="h-8 w-8 rounded-lg bg-accentPurple/20 border border-accentPurple/40 flex items-center justify-center text-accentPurple shrink-0">
                  <HardDrive className="h-4.5 w-4.5" />
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[9px] font-mono text-mutedMain uppercase tracking-wider">Space Complexity</span>
                  <span className="text-sm font-mono font-black text-accentPurple tracking-tight">
                    {complexity.space || 'O(1)'}
                  </span>
                </div>
              </div>

              {/* Optimal Benchmark Badge */}
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-3 shadow-[0_0_15px_rgba(16,185,129,0.05)]">
                <div className="h-8 w-8 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                  <TrendingUp className="h-4.5 w-4.5" />
                </div>
                <div className="flex flex-col text-left overflow-hidden">
                  <span className="text-[9px] font-mono text-mutedMain uppercase tracking-wider">Efficiency Status</span>
                  <span className="text-xs font-mono font-bold text-emerald-400 truncate" title={complexity.optimalComparison || "Optimal Execution"}>
                    {complexity.optimalComparison || "Optimal Execution"}
                  </span>
                </div>
              </div>
            </div>

            {/* Expandable Explanation Breakdown */}
            {showComplexityDetails && (
              <div className="pt-2 border-t border-border/40 space-y-2 text-xs text-textMain/80 text-left font-body animate-fade-in">
                {complexity.timeExplanation && (
                  <p>
                    <strong className="text-accentCyan font-mono">Time Bound:</strong> {complexity.timeExplanation}
                  </p>
                )}
                {complexity.spaceExplanation && (
                  <p>
                    <strong className="text-accentPurple font-mono">Space Bound:</strong> {complexity.spaceExplanation}
                  </p>
                )}
              </div>
            )}
          </div>
        ) : null}

        {/* 1. Execution Flow Blockquote */}
        {flow && (
          <div className="relative pl-5 border-l-2 border-accentPurple bg-accentPurple/5 rounded-r-xl p-4 shadow-sm border border-border/20">
            <span className="absolute -left-1.5 -top-1 bg-background text-accentPurple text-[10px] font-black uppercase tracking-wider px-1">
              Trace
            </span>
            <blockquote className="text-sm font-body text-textMain/85 italic leading-relaxed">
              "{flow}"
            </blockquote>
          </div>
        )}

        {/* 2. Core Concepts Section */}
        {concepts && concepts.length > 0 && (
          <div className="pt-2">
            <h4 className="text-xs uppercase font-extrabold tracking-widest text-accentCyan mb-2.5 flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-accentCyan" /> Scanned Core Concepts
            </h4>
            <ConceptTags concepts={concepts} />
          </div>
        )}

        {/* 3. Suggested Optimizations Section */}
        {optimizations && optimizations.length > 0 && (
          <div className="pt-2 border-t border-border/40">
            <h4 className="text-xs uppercase font-extrabold tracking-widest text-accentYellow mb-3 flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5 text-accentYellow fill-accentYellow/10" /> Suggested Performance Optimizations
            </h4>
            <ul className="space-y-2.5">
              {optimizations.map((tip, index) => (
                <li 
                  key={index}
                  className="flex gap-3 text-sm text-textMain/80 leading-relaxed font-body"
                >
                  <div className="mt-1 flex h-4.5 w-4.5 items-center justify-center rounded bg-accentYellow/10 text-accentYellow flex-shrink-0">
                    <Zap className="h-3 w-3 fill-accentYellow" />
                  </div>
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
