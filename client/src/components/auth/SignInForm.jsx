import React from 'react';
import { motion } from 'framer-motion';
import { Mail, Lock, Eye, EyeOff, ArrowRight } from 'lucide-react';

export default function SignInForm({
  email,
  setEmail,
  password,
  setPassword,
  showPassword,
  setShowPassword,
  loading,
  onSubmit,
  onForgotClick,
  onSwitchToRegister,
}) {
  return (
    <motion.form
      key="login-form"
      initial={{ opacity: 0, x: -15 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 15 }}
      onSubmit={onSubmit}
      className="space-y-5 text-left"
    >
      <div className="space-y-1.5">
        <label htmlFor="login-email" className="text-[10px] uppercase font-bold tracking-wider text-mutedMain">
          Email Address
        </label>
        <div className="relative">
          <Mail className="absolute left-3.5 top-3.5 h-4.5 w-4.5 text-mutedMain" />
          <input
            id="login-email"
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

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="login-password" className="text-[10px] uppercase font-bold tracking-wider text-mutedMain">
            Account Password
          </label>
          <button
            type="button"
            onClick={onForgotClick}
            className="text-[10px] font-bold text-accentCyan hover:underline cursor-pointer"
          >
            Forgot Password?
          </button>
        </div>
        <div className="relative">
          <Lock className="absolute left-3.5 top-3.5 h-4.5 w-4.5 text-mutedMain" />
          <input
            id="login-password"
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter secure password"
            className="w-full pl-10 pr-10 py-3 rounded-xl border border-border/80 bg-background font-body text-xs text-textMain placeholder:text-mutedMain/60 focus:border-accentCyan/50 focus:shadow-[0_0_12px_rgba(0,245,196,0.08)] outline-none transition-all"
            autoComplete="current-password"
            required
          />
          <button
            type="button"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            onClick={() => setShowPassword(!showPassword)}
            className="absolute right-3 top-3.5 text-mutedMain hover:text-textMain focus:outline-none transition-colors cursor-pointer"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full py-3.5 rounded-xl bg-gradient-to-r from-accentCyan to-accentPurple text-background font-heading text-xs font-black uppercase tracking-wider shadow-lg shadow-accentCyan/10 hover:shadow-accentCyan/20 hover:scale-[1.01] active:scale-[0.99] transition-all cursor-pointer flex items-center justify-center gap-2"
      >
        {loading ? (
          'Authenticating...'
        ) : (
          <>
            <span>Secure Sign In</span>
            <ArrowRight className="h-4.5 w-4.5 text-background" />
          </>
        )}
      </button>

      <div className="pt-2 text-center border-t border-border/30 mt-4">
        <p className="text-xs text-mutedMain">
          Don't have a CodeLens account?{' '}
          <button
            type="button"
            onClick={onSwitchToRegister}
            className="text-accentCyan font-bold hover:underline cursor-pointer"
          >
            Sign Up Now
          </button>
        </p>
      </div>
    </motion.form>
  );
}
