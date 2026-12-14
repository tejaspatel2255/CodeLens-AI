import React from 'react';
import { motion } from 'framer-motion';
import { KeyRound, Mail, Zap, ArrowLeft } from 'lucide-react';

export default function ForgotPasswordForm({ email, setEmail, loading, onSubmit, onBackToLogin }) {
  return (
    <motion.form
      key="forgot-email-form"
      initial={{ opacity: 0, x: 15 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -15 }}
      onSubmit={onSubmit}
      className="space-y-5 text-left"
    >
      <div className="text-center space-y-1 mb-2">
        <div className="h-12 w-12 rounded-2xl bg-accentCyan/10 border border-accentCyan/30 flex items-center justify-center text-accentCyan mx-auto mb-3 shadow-[0_0_20px_rgba(0,245,196,0.15)]">
          <KeyRound className="h-6 w-6" />
        </div>
        <h4 className="font-heading text-sm font-black uppercase tracking-wider text-textMain">
          Forgot Password?
        </h4>
        <p className="text-xs text-mutedMain max-w-[280px] mx-auto">
          Enter your account email address. We'll send you a 6-digit OTP code to reset your password.
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="forgot-email" className="text-[10px] uppercase font-bold tracking-wider text-mutedMain">
          Registered Email Address
        </label>
        <div className="relative">
          <Mail className="absolute left-3.5 top-3.5 h-4.5 w-4.5 text-mutedMain" />
          <input
            id="forgot-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="e.g. developer@codelens.ai"
            className="w-full pl-10 pr-4 py-3 rounded-xl border border-border/80 bg-background font-body text-xs text-textMain placeholder:text-mutedMain/60 focus:border-accentCyan/50 focus:shadow-[0_0_12px_rgba(0,245,196,0.08)] outline-none transition-all"
            autoComplete="email"
            required
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={loading || !email.trim()}
        className="w-full py-3.5 rounded-xl bg-gradient-to-r from-accentCyan to-accentPurple text-background font-heading text-xs font-black uppercase tracking-wider shadow-lg shadow-accentCyan/10 hover:shadow-accentCyan/20 hover:scale-[1.01] active:scale-[0.99] disabled:opacity-40 transition-all cursor-pointer flex items-center justify-center gap-2"
      >
        {loading ? (
          'Dispatching Reset Code...'
        ) : (
          <>
            <span>Send Reset OTP Code</span>
            <Zap className="h-4 w-4 text-background" />
          </>
        )}
      </button>

      <div className="pt-2 text-center border-t border-border/30 mt-4">
        <button
          type="button"
          onClick={onBackToLogin}
          className="text-xs text-mutedMain hover:text-textMain font-medium flex items-center gap-1 mx-auto cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Sign In</span>
        </button>
      </div>
    </motion.form>
  );
}
