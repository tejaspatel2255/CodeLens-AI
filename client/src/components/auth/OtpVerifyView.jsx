import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ShieldCheck, Zap, ArrowLeft, RefreshCw, Loader2, CheckCircle2, XCircle } from 'lucide-react';
import { safePaste } from '../../lib/clipboard';

export default function OtpVerifyView({
  mode,
  email,
  otpDigits,
  setOtpDigits,
  otpRefs,
  otpStatus,
  setOtpStatus,
  verifyMessage,
  scanStep,
  loading,
  resendCooldown,
  onOtpChange,
  onOtpKeyDown,
  onOtpPaste,
  onVerifySubmit,
  onBack,
  onResend,
  onSetError,
}) {
  return (
    <motion.div
      key="otp-container"
      initial={{ scale: 0.95, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.95, opacity: 0 }}
      className="space-y-6 text-center"
    >
      <AnimatePresence mode="wait">
        {otpStatus === 'idle' && (
          <motion.form
            key="otp-idle"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            onSubmit={onVerifySubmit}
            className="space-y-6 text-center"
          >
            <div className="flex flex-col items-center justify-center mb-2">
              <div className="relative mb-4">
                <div className="h-16 w-16 rounded-2xl bg-surface2 border border-accentCyan/40 flex items-center justify-center text-accentCyan shadow-[0_0_25px_rgba(0,245,196,0.25)] relative z-10">
                  <ShieldCheck className="h-8 w-8 text-accentCyan animate-pulse" />
                </div>
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ repeat: Infinity, duration: 10, ease: 'linear' }}
                  className="absolute -inset-2 rounded-3xl border border-dashed border-accentCyan/50 pointer-events-none"
                />
                <div className="absolute -inset-1 rounded-2xl bg-accentCyan/10 blur-md pointer-events-none" />
              </div>

              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accentCyan/10 border border-accentCyan/30 text-[9px] uppercase font-mono font-bold tracking-widest text-accentCyan mb-2">
                <Zap className="h-3 w-3 text-accentCyan" /> 6-Digit Verification
              </div>

              <h4 className="font-heading text-base font-black uppercase text-textMain tracking-wide">
                Confirm 6-Digit OTP Code
              </h4>
              <p className="text-xs text-mutedMain mt-1.5 max-w-[300px] leading-relaxed">
                Enter the code sent to <strong className="text-accentCyan">{email}</strong>
              </p>
            </div>

            <div className="flex justify-center gap-2 sm:gap-2.5" onPaste={onOtpPaste}>
              {otpDigits.map((digit, index) => (
                <input
                  key={index}
                  ref={(el) => (otpRefs.current[index] = el)}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  aria-label={`OTP digit ${index + 1} of 6`}
                  value={digit}
                  onChange={(e) => onOtpChange(index, e.target.value)}
                  onKeyDown={(e) => onOtpKeyDown(index, e)}
                  className="w-10 h-12 sm:w-11 sm:h-13 text-center text-lg font-code font-black rounded-xl border border-border/80 bg-background text-accentCyan focus:border-accentCyan focus:ring-1 focus:ring-accentCyan/40 outline-none transition-all"
                />
              ))}
            </div>

            <button
              type="button"
              onClick={async () => {
                const res = await safePaste();
                const cleaned = (res.text || '').trim();
                if (res.ok && /^\d{6}$/.test(cleaned)) {
                  const digits = cleaned.split('');
                  setOtpDigits(digits);
                  otpRefs.current[5]?.focus();
                  onVerifySubmit(null, digits);
                } else {
                  onSetError?.('Clipboard does not contain a 6-digit code. Please type or paste directly.');
                }
              }}
              className="text-[11px] font-mono text-accentCyan hover:underline cursor-pointer"
            >
              📋 Paste 6-Digit Code From Clipboard
            </button>

            <button
              type="submit"
              disabled={loading || otpDigits.join('').length < 6}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-accentCyan via-textMain to-accentPurple text-background font-heading text-xs font-black uppercase tracking-widest shadow-lg shadow-accentCyan/15 hover:shadow-accentCyan/30 hover:scale-[1.01] active:scale-[0.99] disabled:opacity-30 disabled:pointer-events-none transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <ShieldCheck className="h-4 w-4 text-background" />
              <span>{mode === 'forgot_otp' ? 'Verify Reset Code' : 'Verify & Confirm Account'}</span>
            </button>

            <div className="flex items-center justify-between text-xs font-medium border-t border-border/40 pt-4 mt-2">
              <button
                type="button"
                onClick={onBack}
                className="text-mutedMain hover:text-textMain flex items-center gap-1 cursor-pointer transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{mode === 'forgot_otp' ? 'Back to Email' : 'Back to Register'}</span>
              </button>

              <button
                type="button"
                disabled={resendCooldown > 0}
                onClick={onResend}
                className={`font-bold transition-colors flex items-center gap-1.5 ${
                  resendCooldown > 0 ? 'text-mutedMain/50 cursor-not-allowed' : 'text-accentCyan hover:underline cursor-pointer'
                }`}
              >
                <RefreshCw className="h-3 w-3" />
                <span>{resendCooldown > 0 ? `Resend OTP Code (${resendCooldown}s)` : 'Resend OTP Code'}</span>
              </button>
            </div>
          </motion.form>
        )}

        {otpStatus === 'verifying' && (
          <motion.div
            key="otp-verifying"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="py-6 flex flex-col items-center justify-center space-y-6"
          >
            <div className="h-16 w-16 rounded-2xl bg-surface/95 border border-accentCyan/60 flex items-center justify-center shadow-2xl">
              <Loader2 className="h-8 w-8 text-accentCyan animate-spin" />
            </div>
            <div className="space-y-2 max-w-[300px] text-center">
              <h4 className="font-heading text-sm font-extrabold uppercase text-accentCyan tracking-wider">
                Authenticating Token...
              </h4>
              <p className="text-xs font-mono text-mutedMain">
                {scanStep === 0 && '[01/03] Verifying 6-digit OTP hash...'}
                {scanStep === 1 && '[02/03] Validating account status...'}
                {scanStep === 2 && '[03/03] Authorizing CodeLens account...'}
              </p>
            </div>
          </motion.div>
        )}

        {otpStatus === 'verified' && (
          <motion.div
            key="otp-verified"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            className="py-6 flex flex-col items-center justify-center space-y-5"
          >
            <div className="h-20 w-20 rounded-3xl bg-emerald-500/10 border-2 border-emerald-400 flex items-center justify-center text-emerald-400">
              <CheckCircle2 className="h-10 w-10 text-emerald-400" />
            </div>
            <div className="space-y-1 text-center">
              <h4 className="font-heading text-lg font-black uppercase text-emerald-400 tracking-wide">
                Access Granted
              </h4>
              <p className="text-xs text-mutedMain max-w-[260px] mx-auto pt-1">
                {verifyMessage || 'Verified successfully!'}
              </p>
            </div>
          </motion.div>
        )}

        {otpStatus === 'unsuccessful' && (
          <motion.div
            key="otp-unsuccessful"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            className="py-6 flex flex-col items-center justify-center space-y-5"
          >
            <div className="h-20 w-20 rounded-3xl bg-accentRed/10 border-2 border-accentRed flex items-center justify-center text-accentRed">
              <XCircle className="h-10 w-10 text-accentRed" />
            </div>
            <div className="space-y-1 text-center">
              <h4 className="font-heading text-lg font-black uppercase text-accentRed tracking-wide">
                Verification Unsuccessful
              </h4>
              <p className="text-xs text-accentRed/90 bg-accentRed/5 border border-accentRed/20 p-3 rounded-xl max-w-[280px] mx-auto mt-2 font-medium">
                {verifyMessage || 'The 6-digit OTP code entered is invalid or has expired.'}
              </p>
            </div>

            <div className="w-full space-y-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setOtpStatus('idle');
                  setOtpDigits(['', '', '', '', '', '']);
                  onSetError?.(null);
                  setTimeout(() => otpRefs.current[0]?.focus(), 100);
                }}
                className="w-full py-3 rounded-xl bg-accentRed/10 border border-accentRed/30 text-accentRed font-heading text-xs font-black uppercase tracking-wider hover:bg-accentRed/20 transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Try Entering OTP Again</span>
              </button>

              <div className="flex items-center justify-between text-xs font-medium border-t border-border/30 pt-3">
                <button
                  type="button"
                  onClick={onBack}
                  className="text-mutedMain hover:text-textMain flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>

                <button
                  type="button"
                  disabled={resendCooldown > 0}
                  onClick={onResend}
                  className={`font-bold transition-colors flex items-center gap-1.5 ${
                    resendCooldown > 0 ? 'text-mutedMain/50 cursor-not-allowed' : 'text-accentCyan hover:underline cursor-pointer'
                  }`}
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>{resendCooldown > 0 ? `Resend OTP Code (${resendCooldown}s)` : 'Resend OTP Code'}</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
