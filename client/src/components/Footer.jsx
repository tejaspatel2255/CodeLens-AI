import React from 'react';
import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="border-t border-border/60 bg-surface/60 backdrop-blur-md py-6 px-4 sm:px-6 lg:px-8 mt-auto">
      <div className="max-w-[1600px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-mutedMain">
        <div className="flex items-center gap-2 text-center sm:text-left">
          <Sparkles className="h-3.5 w-3.5 text-accentCyan shrink-0" />
          <span>CodeLens AI — AI outputs can be wrong; always review and test before use.</span>
        </div>
        <nav aria-label="Legal and policy links" className="flex items-center gap-5 shrink-0">
          <Link to="/privacy" className="hover:text-accentCyan transition-colors">
            Privacy Policy
          </Link>
          <Link to="/terms" className="hover:text-accentCyan transition-colors">
            Terms of Service
          </Link>
        </nav>
      </div>
    </footer>
  );
}
