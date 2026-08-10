import express from 'express';
import { signup, verifyOtp, login, me, forgotPassword, verifyResetOtp, resetPassword } from '../controllers/authController.js';
import { authLimiter, otpLimiter } from '../middleware/rateLimiters.js';

const router = express.Router();

router.post('/signup', authLimiter, signup);
router.post('/verify-otp', otpLimiter, verifyOtp);
router.post('/login', authLimiter, login);
router.get('/me', me);

// Password Reset Flow Endpoints
router.post('/forgot-password', otpLimiter, forgotPassword);
router.post('/verify-reset-otp', otpLimiter, verifyResetOtp);
router.post('/reset-password', authLimiter, resetPassword);

export default router;

