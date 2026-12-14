import React from 'react';
import { motion } from 'framer-motion';
import { Mail, Lock, Eye, EyeOff, ArrowRight } from 'lucide-react';
import PasswordRequirements from './PasswordRequirements';

export default function SignUpForm({
  email,
  setEmail,
  password,
  setPassword,
  showPassword,
  setShowPassword,
  isPasswordValid,
  loading,
  onSubmit,
  onSwitchToLogin,
}) {
  return (
    <motion.form
      key="register-form"
      initial={{ opacity: 0, x: 15 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -15 }}
      onSubmit={onSubmit}
      className="space-y-5 text-left"
    >
      <div className="space-y-1.5">
        <label htmlFor="signup-email" className="text-[10px] uppercase font-bold tracking-wider text-mutedMain">
          Email Address
        </label>
        <div className="relative">
          <Mail className="absolute left-3.5 top-3.5 h-4.5 w-4.5 text-mutedMain" />
          <input
            id="signup-email"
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
        <label htmlFor="signup-password" className="text-[10px] uppercase font-bold tracking-wider text-mutedMain">
          Secure Password
        </label>
        <div className="relative">
          <Lock className="absolute left-3.5 top-3.5 h-4.5 w-4.5 text-mutedMain" />
          <input
            id="signup-password"
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Establish secure password"
            className="w-full pl-10 pr-10 py-3 rounded-xl border border-border/80 bg-background font-body text-xs text-textMain placeholder:text-mutedMain/60 focus:border-accentCyan/50 focus:shadow-[0_0_12px_rgba(0,245,196,0.08)] outline-none transition-all"
            autoComplete="new-password"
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

      <PasswordRequirements password={password} />

      <button
        type="submit"
        disabled={loading || !isPasswordValid}
        className="w-full py-3.5 rounded-xl bg-gradient-to-r from-accentCyan to-accentPurple text-background font-heading text-xs font-black uppercase tracking-wider shadow-lg shadow-accentCyan/10 hover:shadow-accentCyan/20 hover:scale-[1.01] active:scale-[0.99] disabled:opacity-30 disabled:pointer-events-none transition-all cursor-pointer flex items-center justify-center gap-2"
      >
        {loading ? (
          'Registering account...'
        ) : (
          <>
            <span>Secure Register &amp; Send OTP</span>
            <ArrowRight className="h-4.5 w-4.5 text-background" />
          </>
        )}
      </button>

      <div className="pt-2 text-center border-t border-border/30 mt-4">
        <p className="text-xs text-mutedMain">
          Already registered?{' '}
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="text-accentCyan font-bold hover:underline cursor-pointer"
          >
            Login Here
          </button>
        </p>
      </div>
    </motion.form>
  );
}
