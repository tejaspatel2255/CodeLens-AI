import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { supabase } from '../lib/supabase.js';
import { JWT_SECRET } from '../lib/env.js';
import { verifySessionWithDb } from '../middleware/auth.js';
import { validateAndNormalizeEmail, validatePassword } from '../lib/passwordPolicy.js';
import { logger } from '../lib/logger.js';

const BCRYPT_ROUNDS = 12;
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_OTP_ATTEMPTS = 5;

function getOtpPepper() {
  return process.env.OTP_PEPPER?.trim() || JWT_SECRET;
}

function generateNumericOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

function hashOtp(otp) {
  return crypto.createHmac('sha256', getOtpPepper()).update(String(otp)).digest('hex');
}

function verifyOtpHash(candidateOtp, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const candidateBuf = Buffer.from(hashOtp(candidateOtp), 'hex');
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (candidateBuf.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(candidateBuf, storedBuf);
}

// Helper: Standard DB table error handler
const handleDbError = (err, res) => {
  logger.error({ code: err?.code, err: err?.message }, 'Database Auth Error');
  if (err.code === '42P01') {
    return res.status(500).json({
      error: 'Authentication service is temporarily unavailable. Please try again shortly.',
    });
  }
  return res.status(500).json({ error: 'An authentication database error occurred.' });
};

// Helper: Dispatch email via Brevo HTTP REST API
async function dispatchBrevoEmail({ toEmail, subject, htmlContent, otp }) {
  if (process.env.NODE_ENV === 'development') {
    logger.info({ toEmail, devOtp: otp }, '[DEV ONLY] Email OTP generated');
  }

  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const fromEmail = (process.env.BREVO_FROM_EMAIL || '').trim();

  if (!apiKey || !fromEmail) {
    logger.error('Brevo email configuration is missing.');
    return { ok: false };
  }

  try {
    const brevoRes = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'api-key': apiKey,
      },
      body: JSON.stringify({
        sender: { name: 'CodeLens AI', email: fromEmail },
        to: [{ email: toEmail }],
        subject,
        htmlContent,
      }),
    });

    if (!brevoRes.ok) {
      logger.error({ status: brevoRes.status }, 'Brevo email delivery failed');
      return { ok: false };
    }

    return { ok: true };
  } catch (err) {
    logger.error({ err: err?.message || 'network_error' }, 'Brevo email delivery error');
    return { ok: false };
  }
}

function buildOtpEmailHtml({ introText, detailText, otp, footerText }) {
  return `
    <div style="font-family: Arial, sans-serif; background-color: #080c14; color: #f8fafc; padding: 40px; border-radius: 12px; max-width: 600px; margin: 0 auto; border: 1px solid #1e293b;">
      <h2 style="color: #00f5c4; text-align: center; text-transform: uppercase; letter-spacing: 2px;">CodeLens AI</h2>
      <hr style="border-color: #1e293b; margin: 20px 0;" />
      <p style="font-size: 15px; line-height: 1.6; color: #94a3b8;">${introText}</p>
      <p style="font-size: 15px; line-height: 1.6; color: #94a3b8;">${detailText}</p>
      <div style="text-align: center; margin: 30px 0;">
        <span style="font-family: monospace; font-size: 36px; font-weight: 800; letter-spacing: 8px; color: #00f5c4; background-color: #0c1524; border: 1px solid #00f5c4; padding: 15px 30px; border-radius: 8px; box-shadow: 0 0 15px rgba(0, 245, 196, 0.15);">${otp}</span>
      </div>
      <p style="font-size: 12px; color: #64748b; text-align: center; margin-top: 30px;">${footerText}</p>
    </div>
  `;
}

// Shared helper: verify OTP record (purpose, expiry, attempts, constant-time HMAC check)
async function verifyOtpRecord({ email, code, expectedPurpose }) {
  const { data: record, error: otpErr } = await supabase
    .from('codelens_otps')
    .select('*')
    .eq('email', email)
    .maybeSingle();

  if (otpErr) {
    return { ok: false, dbError: otpErr };
  }

  if (!record || record.purpose !== expectedPurpose) {
    return {
      ok: false,
      status: 400,
      error:
        expectedPurpose === 'password_reset'
          ? 'No active password reset request was found for this email.'
          : 'No active verification code was found for this email.',
    };
  }

  const currentAttempts = record.attempts || 0;
  if (currentAttempts >= MAX_OTP_ATTEMPTS) {
    await supabase.from('codelens_otps').delete().eq('email', email);
    return {
      ok: false,
      status: 400,
      error: 'Too many failed attempts. Please request a new verification code.',
    };
  }

  if (new Date() > new Date(record.expires_at)) {
    await supabase.from('codelens_otps').delete().eq('email', email);
    return {
      ok: false,
      status: 400,
      error: 'Verification code has expired. Please request a new one.',
    };
  }

  if (!verifyOtpHash(String(code).trim(), record.otp_hash)) {
    const newAttempts = currentAttempts + 1;
    if (newAttempts >= MAX_OTP_ATTEMPTS) {
      await supabase.from('codelens_otps').delete().eq('email', email);
      return {
        ok: false,
        status: 400,
        error: 'Too many failed attempts. Please request a new verification code.',
      };
    }

    await supabase.from('codelens_otps').update({ attempts: newAttempts }).eq('id', record.id);
    return {
      ok: false,
      status: 400,
      error: `Incorrect verification code. (${MAX_OTP_ATTEMPTS - newAttempts} attempts remaining)`,
    };
  }

  await supabase.from('codelens_otps').delete().eq('email', email);
  return { ok: true, record };
}

function signSessionToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, token_version: user.token_version ?? 0 },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
}

// 1. SIGN UP & DISPATCH EMAIL OTP
export const signup = async (req, res) => {
  const emailCheck = validateAndNormalizeEmail(req.body?.email);
  if (!emailCheck.valid) {
    return res.status(400).json({ error: emailCheck.error });
  }

  const passwordCheck = validatePassword(req.body?.password);
  if (!passwordCheck.valid) {
    return res.status(400).json({ error: passwordCheck.error });
  }

  const normalizedEmail = emailCheck.email;

  try {
    const { data: existingUser, error: checkErr } = await supabase
      .from('codelens_users')
      .select('id, is_verified')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (checkErr) return handleDbError(checkErr, res);

    if (existingUser && existingUser.is_verified) {
      return res.status(400).json({ error: 'An account with this email is already registered and verified.' });
    }

    const passwordHash = await bcrypt.hash(req.body.password, BCRYPT_ROUNDS);
    const otp = generateNumericOtp();
    const otpHash = hashOtp(otp);
    const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();

    await supabase.from('codelens_otps').delete().eq('email', normalizedEmail);

    const { error: otpErr } = await supabase.from('codelens_otps').insert([
      {
        email: normalizedEmail,
        otp: null,
        otp_hash: otpHash,
        pending_password_hash: passwordHash,
        expires_at: expiresAt,
        purpose: 'signup',
        attempts: 0,
      },
    ]);

    if (otpErr) return handleDbError(otpErr, res);

    const emailResult = await dispatchBrevoEmail({
      toEmail: normalizedEmail,
      subject: 'Your CodeLens AI Verification OTP',
      otp,
      htmlContent: buildOtpEmailHtml({
        introText: 'Welcome to the future of step-by-step trace debugging!',
        detailText: 'Please verify your registration by entering the secure 6-digit confirmation code below:',
        otp,
        footerText: 'This verification code will expire in 10 minutes. If you did not trigger this request, please disregard this email.',
      }),
    });

    if (!emailResult.ok) {
      return res.status(502).json({ error: "We couldn't send the email, please try again shortly" });
    }

    return res.status(200).json({
      message: 'Verification OTP dispatched successfully!',
    });
  } catch (err) {
    (req.log || logger).error({ err: err?.message }, 'Signup Crash Error');
    return res.status(500).json({ error: 'Unable to complete registration.' });
  }
};

// 1b. RESEND SIGNUP VERIFICATION OTP (no password required)
export const resendOtp = async (req, res) => {
  const emailCheck = validateAndNormalizeEmail(req.body?.email);
  if (!emailCheck.valid) {
    return res.status(400).json({ error: emailCheck.error });
  }

  const normalizedEmail = emailCheck.email;

  try {
    const { data: existingUser, error: userErr } = await supabase
      .from('codelens_users')
      .select('id, password_hash, is_verified')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (userErr) return handleDbError(userErr, res);

    if (existingUser && existingUser.is_verified) {
      return res.status(400).json({ error: 'This account is already verified. Please sign in.' });
    }

    const { data: existingOtp, error: existingOtpErr } = await supabase
      .from('codelens_otps')
      .select('pending_password_hash, purpose')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (existingOtpErr) return handleDbError(existingOtpErr, res);

    const pendingPasswordHash =
      (existingOtp?.purpose === 'signup' ? existingOtp.pending_password_hash : null) ||
      existingUser?.password_hash ||
      null;

    if (!pendingPasswordHash) {
      return res.status(400).json({ error: 'No pending registration found for this email. Please sign up first.' });
    }

    const otp = generateNumericOtp();
    const otpHash = hashOtp(otp);
    const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();

    await supabase.from('codelens_otps').delete().eq('email', normalizedEmail);

    const { error: otpErr } = await supabase.from('codelens_otps').insert([
      {
        email: normalizedEmail,
        otp: null,
        otp_hash: otpHash,
        pending_password_hash: pendingPasswordHash,
        expires_at: expiresAt,
        purpose: 'signup',
        attempts: 0,
      },
    ]);

    if (otpErr) return handleDbError(otpErr, res);

    const emailResult = await dispatchBrevoEmail({
      toEmail: normalizedEmail,
      subject: 'Your CodeLens AI Verification OTP',
      otp,
      htmlContent: buildOtpEmailHtml({
        introText: 'Here is your new CodeLens AI verification code.',
        detailText: 'Enter the 6-digit confirmation code below to verify your account:',
        otp,
        footerText: 'This verification code will expire in 10 minutes. If you did not trigger this request, please disregard this email.',
      }),
    });

    if (!emailResult.ok) {
      return res.status(502).json({ error: "We couldn't send the email, please try again shortly" });
    }

    return res.status(200).json({
      message: 'Fresh 6-digit OTP code dispatched to your inbox!',
    });
  } catch (err) {
    (req.log || logger).error({ err: err?.message }, 'Resend OTP Crash Error');
    return res.status(500).json({ error: 'Unable to resend verification code.' });
  }
};

// 2. VERIFY 6-DIGIT SIGNUP OTP
export const verifyOtp = async (req, res) => {
  const emailCheck = validateAndNormalizeEmail(req.body?.email);
  const token = req.body?.token;

  if (!emailCheck.valid || !token || typeof token !== 'string' || !token.trim()) {
    return res.status(400).json({ error: 'Valid email and OTP token are required.' });
  }

  const normalizedEmail = emailCheck.email;

  try {
    const verification = await verifyOtpRecord({
      email: normalizedEmail,
      code: token,
      expectedPurpose: 'signup',
    });

    if (!verification.ok) {
      if (verification.dbError) return handleDbError(verification.dbError, res);
      return res.status(verification.status).json({ error: verification.error });
    }

    const pendingHash = verification.record.pending_password_hash;

    const { data: existingUser, error: lookupErr } = await supabase
      .from('codelens_users')
      .select('id, email, password_hash, token_version')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (lookupErr) return handleDbError(lookupErr, res);

    let user;
    if (existingUser) {
      const { data: updatedUser, error: updateErr } = await supabase
        .from('codelens_users')
        .update({
          password_hash: pendingHash || existingUser.password_hash,
          is_verified: true,
        })
        .eq('id', existingUser.id)
        .select('id, email, token_version')
        .single();

      if (updateErr) return handleDbError(updateErr, res);
      user = updatedUser;
    } else {
      if (!pendingHash) {
        return res.status(400).json({ error: 'Registration session incomplete. Please sign up again.' });
      }
      const { data: newUser, error: insertErr } = await supabase
        .from('codelens_users')
        .insert([
          {
            email: normalizedEmail,
            password_hash: pendingHash,
            is_verified: true,
            token_version: 0,
          },
        ])
        .select('id, email, token_version')
        .single();

      if (insertErr) return handleDbError(insertErr, res);
      user = newUser;
    }

    const jwtToken = signSessionToken(user);

    return res.status(200).json({
      message: 'Email verified successfully!',
      token: jwtToken,
      user: { id: user.id, email: user.email },
    });
  } catch (err) {
    (req.log || logger).error({ err: err?.message }, 'Verify OTP Crash Error');
    return res.status(500).json({ error: 'Unable to verify registration code.' });
  }
};

const DUMMY_BCRYPT_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKxGhu5uY9eS0I0v2M5T9d8G6J8n1fC7x3r1e';

// 3. SECURE PASSWORD SIGN IN
export const login = async (req, res) => {
  const emailCheck = validateAndNormalizeEmail(req.body?.email);
  const password = req.body?.password;

  if (!emailCheck.valid || !password || typeof password !== 'string') {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const normalizedEmail = emailCheck.email;

  try {
    const { data: user, error: userErr } = await supabase
      .from('codelens_users')
      .select('id, email, password_hash, is_verified, token_version')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (userErr) return handleDbError(userErr, res);

    if (!user) {
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      return res.status(401).json({ error: 'Invalid email or password credentials.' });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password credentials.' });
    }

    if (!user.is_verified) {
      return res.status(403).json({ error: 'Email unconfirmed', requiresConfirm: true });
    }

    const jwtToken = signSessionToken(user);

    return res.status(200).json({
      message: 'Authorized successfully!',
      token: jwtToken,
      user: { id: user.id, email: user.email },
    });
  } catch (err) {
    (req.log || logger).error({ err: err?.message }, 'Login Crash Error');
    return res.status(500).json({ error: 'Unable to complete session authorization.' });
  }
};

// 4. VERIFY ACTIVE JWT STATE (client page sync)
export const me = async (req, res) => {
  try {
    const user = await verifySessionWithDb(req.headers.authorization);
    return res.status(200).json({ user: { id: user.id, email: user.email } });
  } catch (err) {
    return res.status(err.statusCode || 401).json({ error: err.message || 'Invalid or expired session token.' });
  }
};

// 4b. SIGN OUT EVERYWHERE (increment token_version to revoke all active JWTs)
export const logoutAll = async (req, res) => {
  try {
    const { data: user, error: fetchErr } = await supabase
      .from('codelens_users')
      .select('token_version')
      .eq('id', req.user.id)
      .single();

    if (fetchErr || !user) {
      return handleDbError(fetchErr || new Error('User not found'), res);
    }

    const nextVersion = (user.token_version ?? 0) + 1;
    const { error: updateErr } = await supabase
      .from('codelens_users')
      .update({ token_version: nextVersion })
      .eq('id', req.user.id);

    if (updateErr) return handleDbError(updateErr, res);

    return res.status(200).json({ message: 'Signed out of all active sessions.' });
  } catch (err) {
    (req.log || logger).error({ err: err?.message }, 'Logout All Crash Error');
    return res.status(500).json({ error: 'Unable to revoke sessions.' });
  }
};

// 5. FORGOT PASSWORD - INITIATE RESET OTP
export const forgotPassword = async (req, res) => {
  const emailCheck = validateAndNormalizeEmail(req.body?.email);
  if (!emailCheck.valid) {
    return res.status(400).json({ error: emailCheck.error });
  }

  const normalizedEmail = emailCheck.email;
  const genericMsg = 'If this email is registered, a 6-digit password reset OTP has been dispatched to your inbox.';

  try {
    const { data: user, error: userErr } = await supabase
      .from('codelens_users')
      .select('id')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (userErr) {
      (req.log || logger).error({ err: userErr?.message }, 'Forgot Password User Lookup DB Error');
    }

    if (user) {
      const otp = generateNumericOtp();
      const otpHash = hashOtp(otp);
      const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();

      await supabase.from('codelens_otps').delete().eq('email', normalizedEmail);

      const { error: otpErr } = await supabase.from('codelens_otps').insert([
        {
          email: normalizedEmail,
          otp: null,
          otp_hash: otpHash,
          pending_password_hash: null,
          expires_at: expiresAt,
          purpose: 'password_reset',
          attempts: 0,
        },
      ]);

      if (otpErr) {
        (req.log || logger).error({ err: otpErr?.message }, 'Forgot Password OTP DB Insert Error');
      } else {
        const emailResult = await dispatchBrevoEmail({
          toEmail: normalizedEmail,
          subject: 'CodeLens AI Password Reset OTP',
          otp,
          htmlContent: buildOtpEmailHtml({
            introText: 'A password reset request was initiated for your CodeLens AI account.',
            detailText: 'Enter the 6-digit confirmation code below to proceed with resetting your password:',
            otp,
            footerText: 'This code will expire in 10 minutes. If you did not request a password reset, please ignore this email.',
          }),
        });

        if (!emailResult.ok) {
          return res.status(502).json({ error: "We couldn't send the email, please try again shortly" });
        }
      }
    }

    return res.status(200).json({ message: genericMsg });
  } catch (err) {
    (req.log || logger).error({ err: err?.message }, 'Forgot Password Crash Error');
    return res.status(200).json({ message: genericMsg });
  }
};

// 6. VERIFY PASSWORD RESET OTP
export const verifyResetOtp = async (req, res) => {
  const emailCheck = validateAndNormalizeEmail(req.body?.email);
  const otp = req.body?.otp;

  if (!emailCheck.valid || !otp || typeof otp !== 'string' || !otp.trim()) {
    return res.status(400).json({ error: 'Email address and OTP code are required.' });
  }

  const normalizedEmail = emailCheck.email;

  try {
    const verification = await verifyOtpRecord({
      email: normalizedEmail,
      code: otp,
      expectedPurpose: 'password_reset',
    });

    if (!verification.ok) {
      if (verification.dbError) return handleDbError(verification.dbError, res);
      return res.status(verification.status).json({ error: verification.error });
    }

    const { data: user, error: userErr } = await supabase
      .from('codelens_users')
      .select('id, email, token_version')
      .eq('email', normalizedEmail)
      .single();

    if (userErr || !user) {
      return res.status(400).json({ error: 'Associated account could not be found.' });
    }

    const resetToken = jwt.sign(
      {
        id: user.id,
        email: user.email,
        purpose: 'password_reset',
        token_version: user.token_version ?? 0,
      },
      JWT_SECRET,
      { expiresIn: '10m' }
    );

    return res.status(200).json({
      message: 'OTP verified successfully!',
      resetToken,
    });
  } catch (err) {
    (req.log || logger).error({ err: err?.message }, 'Verify Reset OTP Crash Error');
    return res.status(500).json({ error: 'Unable to verify reset code.' });
  }
};

// 7. RESET PASSWORD (single-use resetToken via token_version bump)
export const resetPassword = async (req, res) => {
  const { resetToken, newPassword, confirmPassword } = req.body || {};

  if (!resetToken || !newPassword || !confirmPassword) {
    return res.status(400).json({ error: 'Reset token, new password, and confirmation password are required.' });
  }

  if (newPassword !== confirmPassword) {
    return res.status(400).json({ error: 'New password and confirmation password do not match.' });
  }

  const passwordCheck = validatePassword(newPassword);
  if (!passwordCheck.valid) {
    return res.status(400).json({ error: passwordCheck.error });
  }

  let decoded;
  try {
    decoded = jwt.verify(resetToken, JWT_SECRET);
  } catch {
    return res.status(400).json({ error: 'Invalid or expired password reset session. Please request a new OTP code.' });
  }

  if (decoded.purpose !== 'password_reset' || typeof decoded.token_version !== 'number' || !decoded.id) {
    return res.status(400).json({ error: 'Unauthorized token purpose.' });
  }

  try {
    const { data: user, error: fetchErr } = await supabase
      .from('codelens_users')
      .select('id, token_version')
      .eq('id', decoded.id)
      .maybeSingle();

    if (fetchErr) return handleDbError(fetchErr, res);

    if (!user || (user.token_version ?? 0) !== decoded.token_version) {
      return res.status(400).json({ error: 'This password reset link has already been used or expired. Please request a new OTP.' });
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    const currentVersion = user.token_version ?? 0;
    const nextVersion = currentVersion + 1;

    // Atomic single-use update: do NOT blindly modify is_verified
    const { data: updatedRows, error: updateErr } = await supabase
      .from('codelens_users')
      .update({ password_hash: passwordHash, token_version: nextVersion })
      .eq('id', user.id)
      .eq('token_version', currentVersion)
      .select('id');

    if (updateErr) return handleDbError(updateErr, res);

    if (!updatedRows || updatedRows.length === 0) {
      return res.status(400).json({ error: 'This password reset link has already been used. Please request a new OTP.' });
    }

    return res.status(200).json({
      message: 'Password reset successfully! You may now sign in with your new password.',
    });
  } catch (err) {
    (req.log || logger).error({ err: err?.message }, 'Reset Password Crash Error');
    return res.status(500).json({ error: 'Unable to update password.' });
  }
};

// 8. DELETE ACCOUNT & USER DATA (requires authenticated user + password confirmation)
export const deleteAccount = async (req, res) => {
  const { password } = req.body || {};

  if (!password || typeof password !== 'string') {
    return res.status(400).json({ error: 'Current password is required to delete your account.' });
  }

  try {
    const { data: user, error: fetchErr } = await supabase
      .from('codelens_users')
      .select('id, email, password_hash')
      .eq('id', req.user.id)
      .maybeSingle();

    if (fetchErr) return handleDbError(fetchErr, res);
    if (!user) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Incorrect password. Account was not deleted.' });
    }

    const { error: analysesErr } = await supabase
      .from('code_analyses')
      .delete()
      .eq('user_session', user.id);
    if (analysesErr) return handleDbError(analysesErr, res);

    const { error: otpErr } = await supabase
      .from('codelens_otps')
      .delete()
      .eq('email', user.email);
    if (otpErr) return handleDbError(otpErr, res);

    const { error: userDelErr } = await supabase
      .from('codelens_users')
      .delete()
      .eq('id', user.id);
    if (userDelErr) return handleDbError(userDelErr, res);

    return res.status(200).json({ message: 'Your account and saved analyses have been permanently deleted.' });
  } catch (err) {
    (req.log || logger).error({ err: err?.message }, 'Delete Account Crash Error');
    return res.status(500).json({ error: 'Unable to delete account.' });
  }
};
