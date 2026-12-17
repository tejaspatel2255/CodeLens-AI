import React from 'react';
import { Link } from 'react-router-dom';
import { FileText, AlertCircle, Cpu, ShieldAlert } from 'lucide-react';

export default function Terms() {
  const contactEmail = import.meta.env.VITE_CONTACT_EMAIL?.trim() || 'support@codelens.local';
  const canonicalUrl = import.meta.env.VITE_CANONICAL_URL?.trim() || 'https://code-lens-ai-gray.vercel.app';
  const isLegalReviewed = import.meta.env.VITE_LEGAL_REVIEWED === 'true';

  return (
    <div className="min-h-screen bg-background pt-24 pb-16 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto text-textMain font-body">
      {!isLegalReviewed && (
        <div className="mb-6 rounded-xl border border-accentYellow/40 bg-accentYellow/10 px-4 py-3 text-xs text-accentYellow flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <p>
            <strong>Draft Terms Notice:</strong> These Terms of Service are a draft provided for operational transparency and must be reviewed by the service owner prior to commercial release.
          </p>
        </div>
      )}

      <div className="glass-card rounded-2xl border border-border p-6 sm:p-10 space-y-8 shadow-xl">
        <header className="space-y-2 border-b border-border/60 pb-6">
          <div className="inline-flex items-center gap-2 text-accentPurple text-xs font-bold uppercase tracking-widest">
            <FileText className="h-4 w-4" />
            <span>Service Terms</span>
          </div>
          <h1 className="font-heading text-3xl sm:text-4xl font-black tracking-tight">
            {isLegalReviewed ? 'Terms of Service' : 'Terms of Service (Draft)'}
          </h1>
          <p className="text-xs text-mutedMain">
            Service: <span className="text-textMain font-medium">{canonicalUrl}</span> · Last updated: December 2026
          </p>
        </header>

        <section className="space-y-3">
          <h2 className="font-heading text-lg font-extrabold text-accentCyan flex items-center gap-2">
            <Cpu className="h-4 w-4" />
            1. AI Output Disclaimer
          </h2>
          <p className="text-sm text-mutedMain leading-relaxed">
            CodeLens AI uses automated language models to explain, debug, convert, and generate source code. <strong>AI outputs can be wrong, incomplete, or insecure.</strong> You are solely responsible for reviewing, testing, and verifying all outputs before running or deploying them in any environment.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-heading text-lg font-extrabold text-accentCyan flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" />
            2. Acceptable Use &amp; Secrets
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-sm text-mutedMain leading-relaxed">
            <li>Do not paste passwords, API keys, private certificates, or sensitive personal data into the code editor.</li>
            <li>Do not attempt to bypass rate limits, probe private analyses, or automate abusive traffic against the service.</li>
            <li>Publicly shared analyses (made public explicitly via Share) are readable by anyone with the link until you set them back to private.</li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="font-heading text-lg font-extrabold text-accentCyan">3. Availability &amp; Warranty</h2>
          <p className="text-sm text-mutedMain leading-relaxed">
            The service is provided &ldquo;as is&rdquo; without warranties of uninterrupted uptime or fitness for a particular purpose. Rate limits and input character caps apply to maintain fair availability.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-heading text-lg font-extrabold text-accentCyan">4. Contact</h2>
          <p className="text-sm text-mutedMain leading-relaxed">
            Questions about these terms may be directed to{' '}
            <a href={`mailto:${contactEmail}`} className="text-accentCyan hover:underline font-medium">
              {contactEmail}
            </a>
            .
          </p>
        </section>

        <div className="pt-4 border-t border-border/60 flex flex-wrap items-center justify-between gap-4 text-xs text-mutedMain">
          <Link to="/privacy" className="text-accentCyan hover:underline">
            Read Privacy Policy →
          </Link>
          <Link to="/" className="hover:text-textMain">
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
