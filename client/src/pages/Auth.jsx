import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import confetti from 'canvas-confetti';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import { Sparkles, AlertTriangle, ShieldCheck, RefreshCw } from 'lucide-react';
import { evaluatePasswordRequirements } from '../components/auth/PasswordRequirements';
import SignInForm from '../components/auth/SignInForm';
import SignUpForm from '../components/auth/SignUpForm';
import ForgotPasswordForm from '../components/auth/ForgotPasswordForm';
import ResetPasswordForm from '../components/auth/ResetPasswordForm';
import OtpVerifyView from '../components/auth/OtpVerifyView';

function triggerSafeConfetti(particleCount = 80) {
  try {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    confetti({
      particleCount,
      spread: 75,
      origin: { y: 0.6 },
      colors: ['#00f5c4', '#a855f7', '#3b82f6', '#ffffff'],
    });
  } catch {
    // non-fatal
  }
}

export default function Auth({ initialMode }) {
  const { user, authenticateUser } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [mode, setMode] = useState(() => initialMode || searchParams.get('mode') || 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [emailRetryAction, setEmailRetryAction] = useState(null);

  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [otpStatus, setOtpStatus] = useState('idle');
  const [verifyMessage, setVerifyMessage] = useState('');
  const [scanStep, setScanStep] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);
  const otpRefs = useRef([]);

  useEffect(() => {
    if (mode === 'otp' || mode === 'forgot_otp') {
      setResendCooldown(60);
    }
  }, [mode]);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (user) {
      const redirect = searchParams.get('redirect') || '/analyze';
      navigate(redirect);
    }
  }, [user, navigate, searchParams]);

  const isPasswordValid = Object.values(evaluatePasswordRequirements(password)).every(Boolean);
  const isNewPasswordValid = Object.values(evaluatePasswordRequirements(newPassword)).every(Boolean);

  const handleResendSignupOtp = async (switchToOtpMode = false) => {
    setError(null);
    setSuccess(null);
    setEmailRetryAction(null);

    try {
      const resData = await apiFetch('/api/auth/resend-otp', {
        method: 'POST',
        body: { email },
        includeAuth: false,
        skipUnauthorizedHandler: true,
      });
      setSuccess(resData.message || 'Fresh 6-digit OTP code dispatched to your inbox!');
      setResendCooldown(60);
      setOtpStatus('idle');
      if (switchToOtpMode) setMode('otp');
    } catch (err) {
      if (err.status === 502) {
        setEmailRetryAction(() => () => handleResendSignupOtp(switchToOtpMode));
      }
      setError(err.message || 'Failed to resend code. Try again in a minute.');
    }
  };

  const handleSignUp = async (e) => {
    if (e) e.preventDefault();
    if (!email || !password) {
      setError('Please fill in all credentials.');
      return;
    }
    if (!isPasswordValid) {
      setError('Password does not meet all secure requirements.');
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);
    setEmailRetryAction(null);

    try {
      await apiFetch('/api/auth/signup', {
        method: 'POST',
        body: { email, password },
        includeAuth: false,
        skipUnauthorizedHandler: true,
      });
      setSuccess('Verification OTP has been sent to your email inbox!');
      setResendCooldown(60);
      setMode('otp');
    } catch (err) {
      if (err.status === 502) {
        setEmailRetryAction(() => () => handleSignUp());
      }
      setError(err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignIn = async (e) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Please fill in all fields.');
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);
    setEmailRetryAction(null);

    try {
      const resData = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: { email, password },
        includeAuth: false,
        skipUnauthorizedHandler: true,
      });
      setSuccess('Logged in successfully! Redirecting...');
      await authenticateUser(resData.token, resData.user);
      setTimeout(() => navigate('/analyze'), 800);
    } catch (err) {
      if (err.status === 403) {
        await handleResendSignupOtp(true);
        return;
      }
      setError(err.message || 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotEmail = async (e) => {
    if (e) e.preventDefault();
    if (!email || !email.trim()) {
      setError('Please enter your registered email address.');
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);
    setEmailRetryAction(null);

    try {
      const resData = await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        body: { email: email.trim() },
        includeAuth: false,
        skipUnauthorizedHandler: true,
      });
      setSuccess(resData.message || 'If this email is registered, a password reset OTP code has been sent.');
      setOtpDigits(['', '', '', '', '', '']);
      setOtpStatus('idle');
      setMode('forgot_otp');
    } catch (err) {
      if (err.status === 502) {
        setEmailRetryAction(() => () => handleForgotEmail());
      }
      setError(err.message || 'Failed to send reset code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyResetOtp = async (e, customDigits) => {
    if (e) e.preventDefault();
    const token = (customDigits || otpDigits).join('');
    if (token.length < 6) {
      setError('Please enter the complete 6-digit verification code.');
      return;
    }

    setOtpStatus('verifying');
    setScanStep(0);
    setLoading(true);
    setError(null);
    setSuccess(null);

    const stepTimer1 = setTimeout(() => setScanStep(1), 400);
    const stepTimer2 = setTimeout(() => setScanStep(2), 900);
    const startTime = Date.now();

    try {
      const resData = await apiFetch('/api/auth/verify-reset-otp', {
        method: 'POST',
        body: { email, otp: token },
        includeAuth: false,
        skipUnauthorizedHandler: true,
      });
      const elapsed = Date.now() - startTime;
      if (elapsed < 1200) await new Promise((r) => setTimeout(r, 1200 - elapsed));

      setOtpStatus('verified');
      setVerifyMessage('Password reset OTP verified successfully!');
      setResetToken(resData.resetToken);

      setTimeout(() => {
        setOtpStatus('idle');
        setOtpDigits(['', '', '', '', '', '']);
        setMode('forgot_reset');
        setSuccess('OTP verified! Create your new secure password.');
      }, 1200);
    } catch (err) {
      setOtpStatus('unsuccessful');
      setVerifyMessage(err.message || 'Verification unsuccessful. Invalid OTP code.');
    } finally {
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e, customDigits) => {
    if (e) e.preventDefault();
    const token = (customDigits || otpDigits).join('');
    if (token.length < 6) {
      setError('Please enter the complete 6-digit verification code.');
      return;
    }

    setOtpStatus('verifying');
    setScanStep(0);
    setLoading(true);
    setError(null);
    setSuccess(null);

    const stepTimer1 = setTimeout(() => setScanStep(1), 400);
    const stepTimer2 = setTimeout(() => setScanStep(2), 900);
    const startTime = Date.now();

    try {
      await apiFetch('/api/auth/verify-otp', {
        method: 'POST',
        body: { email, token },
        includeAuth: false,
        skipUnauthorizedHandler: true,
      });
      const elapsed = Date.now() - startTime;
      if (elapsed < 1200) await new Promise((r) => setTimeout(r, 1200 - elapsed));

      setOtpStatus('verified');
      setVerifyMessage('Email OTP verified successfully!');
      triggerSafeConfetti(80);

      setTimeout(() => {
        setOtpStatus('idle');
        setOtpDigits(['', '', '', '', '', '']);
        setMode('login');
        setSuccess("Account verified successfully! Please click 'Secure Sign In' to log into your account.");
      }, 1400);
    } catch (err) {
      setOtpStatus('unsuccessful');
      setVerifyMessage(err.message || 'Verification unsuccessful. Invalid OTP code.');
    } finally {
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    if (e) e.preventDefault();
    if (!newPassword || !confirmPassword) {
      setError('Please fill in both password fields.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation password do not match.');
      return;
    }
    if (!isNewPasswordValid) {
      setError('New password does not meet all security constraints.');
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: { resetToken, newPassword, confirmPassword },
        includeAuth: false,
        skipUnauthorizedHandler: true,
      });
      triggerSafeConfetti(100);
      setSuccess('Password reset successfully! Redirecting to Sign In...');
      setTimeout(() => {
        setResetToken('');
        setPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setMode('login');
      }, 1400);
    } catch (err) {
      setError(err.message || 'Failed to update password. Please try requesting a new OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (index, value) => {
    if (!/^[0-9]?$/.test(value)) return;
    const newDigits = [...otpDigits];
    newDigits[index] = value;
    setOtpDigits(newDigits);

    if (value && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
    if (value && index === 5 && newDigits.every((d) => d !== '')) {
      if (mode === 'forgot_otp') handleVerifyResetOtp(null, newDigits);
      else handleVerifyOtp(null, newDigits);
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e) => {
    e.preventDefault();
    const pasteData = e.clipboardData.getData('text').trim();
    if (/^\d{6}$/.test(pasteData)) {
      const digits = pasteData.split('');
      setOtpDigits(digits);
      otpRefs.current[5]?.focus();
      if (mode === 'forgot_otp') handleVerifyResetOtp(null, digits);
      else handleVerifyOtp(null, digits);
    }
  };

  return (
    <div className="relative min-h-[calc(100vh-4rem)] w-full py-16 bg-background flex flex-col items-center justify-center overflow-hidden">
      <div className="bg-grid-lines" />
      <div className="absolute h-96 w-96 rounded-full bg-accentCyan/3 blur-[120px] top-10 left-10 pointer-events-none" />
      <div className="absolute h-96 w-96 rounded-full bg-accentPurple/3 blur-[120px] bottom-10 right-10 pointer-events-none" />

      <div className="relative z-10 w-full max-w-md px-4 sm:px-0">
        <div className="text-center mb-8">
          <span className="font-heading text-[10px] font-black uppercase tracking-widest text-accentCyan bg-accentCyan/10 px-3 py-1 rounded-full border border-accentCyan/20 inline-flex items-center gap-1.5 justify-center mb-3">
            <Sparkles className="h-3.5 w-3.5 text-accentCyan animate-pulse" /> Secure Gatekeeper
          </span>
          <h1 className="font-heading text-2xl sm:text-3xl font-black uppercase tracking-wide text-textMain">
            CodeLens Cloud Account
          </h1>
          <p className="text-xs text-mutedMain mt-1">
            Access secure trace sandboxes and sync execution histories.
          </p>
        </div>

        <AnimatePresence mode="wait">
          {error && (
            <motion.div
              role="alert"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="mb-4 rounded-xl border border-accentRed/30 bg-accentRed/5 p-4 text-xs text-accentRed flex gap-2.5 items-start text-left"
            >
              <AlertTriangle className="h-4.5 w-4.5 flex-shrink-0 mt-0.5" />
              <div className="flex-1 space-y-2">
                <p>{error}</p>
                {emailRetryAction && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => emailRetryAction()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-accentRed/40 bg-accentRed/10 hover:bg-accentRed/20 font-bold text-[11px] uppercase tracking-wider cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Retry Sending Email</span>
                  </button>
                )}
              </div>
            </motion.div>
          )}

          {success && (
            <motion.div
              role="status"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="mb-4 rounded-xl border border-accentCyan/30 bg-accentCyan/5 p-4 text-xs text-accentCyan flex gap-2.5 items-start text-left font-semibold"
            >
              <ShieldCheck className="h-4.5 w-4.5 flex-shrink-0 mt-0.5" />
              <span>{success}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="glass-card rounded-2xl p-6 sm:p-8 border border-border bg-surface shadow-2xl relative">
          <AnimatePresence mode="wait">
            {mode === 'login' && (
              <SignInForm
                email={email}
                setEmail={setEmail}
                password={password}
                setPassword={setPassword}
                showPassword={showPassword}
                setShowPassword={setShowPassword}
                loading={loading}
                onSubmit={handleSignIn}
                onForgotClick={() => {
                  setError(null);
                  setSuccess(null);
                  setEmailRetryAction(null);
                  setMode('forgot_email');
                }}
                onSwitchToRegister={() => {
                  setError(null);
                  setSuccess(null);
                  setEmailRetryAction(null);
                  setMode('register');
                }}
              />
            )}

            {mode === 'register' && (
              <SignUpForm
                email={email}
                setEmail={setEmail}
                password={password}
                setPassword={setPassword}
                showPassword={showPassword}
                setShowPassword={setShowPassword}
                isPasswordValid={isPasswordValid}
                loading={loading}
                onSubmit={handleSignUp}
                onSwitchToLogin={() => {
                  setError(null);
                  setSuccess(null);
                  setEmailRetryAction(null);
                  setMode('login');
                }}
              />
            )}

            {mode === 'forgot_email' && (
              <ForgotPasswordForm
                email={email}
                setEmail={setEmail}
                loading={loading}
                onSubmit={handleForgotEmail}
                onBackToLogin={() => {
                  setError(null);
                  setSuccess(null);
                  setEmailRetryAction(null);
                  setMode('login');
                }}
              />
            )}

            {mode === 'forgot_reset' && (
              <ResetPasswordForm
                email={email}
                newPassword={newPassword}
                setNewPassword={setNewPassword}
                confirmPassword={confirmPassword}
                setConfirmPassword={setConfirmPassword}
                showPassword={showPassword}
                setShowPassword={setShowPassword}
                showConfirmPassword={showConfirmPassword}
                setShowConfirmPassword={setShowConfirmPassword}
                isNewPasswordValid={isNewPasswordValid}
                loading={loading}
                onSubmit={handleResetPassword}
              />
            )}

            {(mode === 'otp' || mode === 'forgot_otp') && (
              <OtpVerifyView
                mode={mode}
                email={email}
                otpDigits={otpDigits}
                setOtpDigits={setOtpDigits}
                otpRefs={otpRefs}
                otpStatus={otpStatus}
                setOtpStatus={setOtpStatus}
                verifyMessage={verifyMessage}
                scanStep={scanStep}
                loading={loading}
                resendCooldown={resendCooldown}
                onOtpChange={handleOtpChange}
                onOtpKeyDown={handleOtpKeyDown}
                onOtpPaste={handleOtpPaste}
                onVerifySubmit={mode === 'forgot_otp' ? handleVerifyResetOtp : handleVerifyOtp}
                onBack={() => {
                  setError(null);
                  setSuccess(null);
                  setOtpStatus('idle');
                  setMode(mode === 'forgot_otp' ? 'forgot_email' : 'register');
                }}
                onResend={async () => {
                  if (resendCooldown > 0) return;
                  if (mode === 'forgot_otp') {
                    setResendCooldown(60);
                    handleForgotEmail();
                  } else {
                    await handleResendSignupOtp(false);
                  }
                }}
                onSetError={setError}
              />
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
