import React from 'react';
import { Link } from 'react-router-dom';
import { Shield, Database, Clock, Mail, AlertCircle } from 'lucide-react';

export default function Privacy() {
  const contactEmail = import.meta.env.VITE_CONTACT_EMAIL?.trim() || 'support@codelens.local';
  const canonicalUrl = import.meta.env.VITE_CANONICAL_URL?.trim() || 'https://code-lens-ai-gray.vercel.app';
  const isLegalReviewed = import.meta.env.VITE_LEGAL_REVIEWED === 'true';

  return (
    <div className="min-h-screen bg-background pt-24 pb-16 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto text-textMain font-body">
      {!isLegalReviewed && (
        <div className="mb-6 rounded-xl border border-accentYellow/40 bg-accentYellow/10 px-4 py-3 text-xs text-accentYellow flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <p>
            <strong>Draft Policy Notice:</strong> This Privacy Policy is a draft prepared for initial deployment and must be reviewed by the application owner or legal counsel before commercial launch.
          </p>
        </div>
      )}

      <div className="glass-card rounded-2xl border border-border p-6 sm:p-10 space-y-8 shadow-xl">
        <header className="space-y-2 border-b border-border/60 pb-6">
          <div className="inline-flex items-center gap-2 text-accentCyan text-xs font-bold uppercase tracking-widest">
            <Shield className="h-4 w-4" />
            <span>Legal &amp; Data Privacy</span>
          </div>
          <h1 className="font-heading text-3xl sm:text-4xl font-black tracking-tight">
            {isLegalReviewed ? 'Privacy Policy' : 'Privacy Policy (Draft)'}
          </h1>
          <p className="text-xs text-mutedMain">
            Service: <span className="text-textMain font-medium">{canonicalUrl}</span> · Last updated: December 2026
          </p>
        </header>

        <section className="space-y-3">
          <h2 className="font-heading text-lg font-extrabold text-accentCyan flex items-center gap-2">
            <Database className="h-4 w-4" />
            1. What Data We Collect and Store
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-sm text-mutedMain leading-relaxed">
            <li>
              <strong className="text-textMain">Registered Accounts:</strong> Your normalized email address, a salted bcrypt password hash (never plain-text passwords), email verification state, and session revocation version counter stored in PostgreSQL (Supabase).
            </li>
            <li>
              <strong className="text-textMain">One-Time Verification Codes (OTPs):</strong> Cryptographic HMAC hashes of 6-digit verification codes stored temporarily during signup or password reset.
            </li>
            <li>
              <strong className="text-textMain">Source Code &amp; Analyses:</strong> Code snippets, prompts, complexity estimates, generated outputs, and AI trace reports that you submit, stored under either your authenticated user ID or an anonymous guest UUID session ID.
            </li>
            <li>
              <strong className="text-textMain">Technical Logs:</strong> Request IDs, HTTP status codes, and latency metrics used for abuse prevention and troubleshooting. Authorization headers, passwords, OTPs, and API keys are automatically redacted from server logs.
            </li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="font-heading text-lg font-extrabold text-accentPurple flex items-center gap-2">
            <Clock className="h-4 w-4" />
            2. Retention &amp; Deletion
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-sm text-mutedMain leading-relaxed">
            <li>
              <strong className="text-textMain">Guest Sessions (including public share links):</strong> All unclaimed guest analysis rows &mdash; including any that were publicly shared by a guest &mdash; are automatically deleted after <strong>30 days</strong>, after which their shared links stop working.
            </li>
            <li>
              <strong className="text-textMain">Registered Accounts:</strong> Your saved analyses are not purged by the guest retention job and remain stored until you delete individual records from History or permanently delete your account using <em>Account → Delete my account</em>, which removes your account, OTP records, and all associated analyses immediately.
            </li>
            <li>
              <strong className="text-textMain">OTP Records:</strong> Codes expire after 10 minutes (or after 5 failed attempts), are deleted immediately upon verification, and any leftover expired verification codes are purged within <strong>1 day</strong>.
            </li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="font-heading text-lg font-extrabold text-accentCyan">3. Third-Party Processors</h2>
          <p className="text-sm text-mutedMain leading-relaxed">
            Code and questions submitted to AI features are transmitted to configured LLM inference providers (Groq, and optionally OpenRouter when fallback is enabled) to generate explanations, conversions, and solutions. Transactional OTP emails are sent through Brevo. Do not submit proprietary secrets, credentials, or regulated personal data inside code snippets.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-heading text-lg font-extrabold text-accentCyan flex items-center gap-2">
            <Mail className="h-4 w-4" />
            4. Contact
          </h2>
          <p className="text-sm text-mutedMain leading-relaxed">
            For privacy questions or data removal requests, contact:{' '}
            <a href={`mailto:${contactEmail}`} className="text-accentCyan hover:underline font-medium">
              {contactEmail}
            </a>
            .
          </p>
        </section>

        <div className="pt-4 border-t border-border/60 flex flex-wrap items-center justify-between gap-4 text-xs text-mutedMain">
          <Link to="/terms" className="text-accentCyan hover:underline">
            Read Terms of Service →
          </Link>
          <Link to="/" className="hover:text-textMain">
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
