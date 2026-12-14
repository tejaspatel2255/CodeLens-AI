import express from 'express';
import {
  signup,
  resendOtp,
  verifyOtp,
  login,
  me,
  logoutAll,
  forgotPassword,
  verifyResetOtp,
  resetPassword,
  deleteAccount,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import {
  loginLimiter,
  signupIpLimiter,
  signupEmailLimiter,
  resendForgotLimiter,
  verifyOtpLimiter,
  resetPasswordLimiter,
} from '../middleware/rateLimiters.js';

const router = express.Router();

router.post('/signup', signupIpLimiter, signupEmailLimiter, signup);
router.post('/resend-otp', resendForgotLimiter, resendOtp);
router.post('/verify-otp', verifyOtpLimiter, verifyOtp);
router.post('/login', loginLimiter, login);
router.get('/me', me);
router.post('/logout-all', requireAuth, logoutAll);
router.delete('/account', requireAuth, deleteAccount);

// Password Reset Flow Endpoints
router.post('/forgot-password', resendForgotLimiter, forgotPassword);
router.post('/verify-reset-otp', verifyOtpLimiter, verifyResetOtp);
router.post('/reset-password', resetPasswordLimiter, resetPassword);

export default router;
