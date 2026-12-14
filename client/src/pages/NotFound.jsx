import React from 'react';
import { Link } from 'react-router-dom';
import { Terminal, ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-[calc(100vh-4rem)] w-full flex items-center justify-center px-4 py-16 bg-background">
      <div className="glass-card rounded-2xl border border-border bg-surface p-10 max-w-md w-full text-center space-y-5 shadow-2xl">
        <div className="mx-auto h-14 w-14 rounded-2xl bg-accentCyan/10 border border-accentCyan/30 flex items-center justify-center text-accentCyan">
          <Terminal className="h-7 w-7" />
        </div>
        <div className="space-y-1">
          <p className="font-code text-xs uppercase tracking-widest text-accentCyan font-bold">
            Error 404
          </p>
          <h1 className="font-heading text-2xl font-black uppercase tracking-wide text-textMain">
            Page Not Found
          </h1>
          <p className="text-xs text-mutedMain leading-relaxed pt-1">
            The route you requested does not exist. Return to the workspace to analyze or generate code.
          </p>
        </div>
        <div className="pt-2 flex justify-center gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accentCyan text-background font-heading text-xs font-black uppercase tracking-wider hover:opacity-90"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back Home</span>
          </Link>
          <Link
            to="/analyze"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-border text-xs font-bold text-textMain hover:bg-surface2"
          >
            Open Analyzer
          </Link>
        </div>
      </div>
    </div>
  );
}
