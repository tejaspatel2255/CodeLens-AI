import React from 'react';
import { motion } from 'framer-motion';
import { ShieldCheck, Lock, Eye, EyeOff, AlertTriangle } from 'lucide-react';
import PasswordRequirements from './PasswordRequirements';

export default function ResetPasswordForm({
  email,
  newPassword,
  setNewPassword,
  confirmPassword,
  setConfirmPassword,
  showPassword,
  setShowPassword,
  showConfirmPassword,
  setShowConfirmPassword,
  isNewPasswordValid,
  loading,
  onSubmit,
}) {
  return (
    <motion.form
      key="forgot-reset-form"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      onSubmit={onSubmit}
      className="space-y-5 text-left"
    >
      <div className="text-center space-y-1 mb-2">
        <div className="h-12 w-12 rounded-2xl bg-accentCyan/10 border border-accentCyan/30 flex items-center justify-center text-accentCyan mx-auto mb-3 shadow-[0_0_20px_rgba(0,245,196,0.15)]">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h4 className="font-heading text-sm font-black uppercase tracking-wider text-textMain">
          Set New Password
        </h4>
        <p className="text-xs text-mutedMain max-w-[280px] mx-auto">
          Establish a new secure password for <strong className="text-accentCyan">{email}</strong>.
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="reset-new-password" className="text-[10px] uppercase font-bold tracking-wider text-mutedMain">
          New Password
        </label>
        <div className="relative">
          <Lock className="absolute left-3.5 top-3.5 h-4.5 w-4.5 text-mutedMain" />
          <input
            id="reset-new-password"
            type={showPassword ? 'text' : 'password'}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Enter new password"
            className="w-full pl-10 pr-10 py-3 rounded-xl border border-border/80 bg-background font-body text-xs text-textMain placeholder:text-mutedMain/60 focus:border-accentCyan/50 outline-none transition-all"
            autoComplete="new-password"
            required
          />
          <button
            type="button"
            aria-label={showPassword ? 'Hide new password' : 'Show new password'}
            onClick={() => setShowPassword(!showPassword)}
            className="absolute right-3.5 top-3.5 text-mutedMain hover:text-textMain cursor-pointer"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="reset-confirm-password" className="text-[10px] uppercase font-bold tracking-wider text-mutedMain">
          Confirm New Password
        </label>
        <div className="relative">
          <Lock className="absolute left-3.5 top-3.5 h-4.5 w-4.5 text-mutedMain" />
          <input
            id="reset-confirm-password"
            type={showConfirmPassword ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Retype new password"
            className="w-full pl-10 pr-10 py-3 rounded-xl border border-border/80 bg-background font-body text-xs text-textMain placeholder:text-mutedMain/60 focus:border-accentCyan/50 outline-none transition-all"
            autoComplete="new-password"
            required
          />
          <button
            type="button"
            aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
            onClick={() => setShowConfirmPassword(!showConfirmPassword)}
            className="absolute right-3.5 top-3.5 text-mutedMain hover:text-textMain cursor-pointer"
          >
            {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>

        {confirmPassword && newPassword !== confirmPassword && (
          <p className="text-[10px] text-accentRed font-medium flex items-center gap-1 pt-1">
            <AlertTriangle className="h-3 w-3" /> Passwords do not match
          </p>
        )}
      </div>

      <PasswordRequirements password={newPassword} />

      <button
        type="submit"
        disabled={loading || !newPassword || newPassword !== confirmPassword || !isNewPasswordValid}
        className="w-full py-3.5 rounded-xl bg-gradient-to-r from-accentCyan via-textMain to-accentPurple text-background font-heading text-xs font-black uppercase tracking-wider shadow-lg shadow-accentCyan/15 hover:scale-[1.01] active:scale-[0.99] disabled:opacity-40 transition-all cursor-pointer flex items-center justify-center gap-2"
      >
        {loading ? (
          'Updating Password...'
        ) : (
          <>
            <span>Update &amp; Save Password</span>
            <ShieldCheck className="h-4 w-4" />
          </>
        )}
      </button>
    </motion.form>
  );
}
