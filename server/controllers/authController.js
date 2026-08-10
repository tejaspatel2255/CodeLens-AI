import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { supabase } from '../lib/supabase.js';
import { JWT_SECRET } from '../lib/env.js';

// Helper: Standard DB table error handler
const handleDbError = (err, res) => {
  console.error("Database Auth Error:", err);
  if (err.code === '42P01') {
    return res.status(500).json({
      error: "Authentication database tables are missing in Supabase. Please run the SQL queries inside 'server/db/schema.sql' in your Supabase SQL Editor to establish them!"
    });
  }
  return res.status(500).json({ error: err.message || "An authentication database error occurred." });
};

// 1. SIGN UP & DISPATCH EMAIL OTP
export const signup = async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }

  try {
    // Check if user already exists
    const { data: existingUser, error: checkErr } = await supabase
      .from('codelens_users')
      .select('*')
      .eq('email', email.trim().toLowerCase())
      .maybeSingle();

    if (checkErr) return handleDbError(checkErr, res);

    if (existingUser && existingUser.is_verified) {
      return res.status(400).json({ error: "An account with this email is already registered and verified." });
    }

    // Password Hashing
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    // Save or update unverified user
    let userId;
    if (existingUser) {
      const { data: updatedUser, error: updateErr } = await supabase
        .from('codelens_users')
        .update({ password_hash: passwordHash })
        .eq('id', existingUser.id)
        .select()
        .single();

      if (updateErr) return handleDbError(updateErr, res);
      userId = updatedUser.id;
    } else {
      const { data: newUser, error: insertErr } = await supabase
        .from('codelens_users')
        .insert([{ email: email.trim().toLowerCase(), password_hash: passwordHash, is_verified: false }])
        .select()
        .single();

      if (insertErr) return handleDbError(insertErr, res);
      userId = newUser.id;
    }

    // Generate 6-Digit random numeric OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15-minute expiration

    // Clean up any existing active OTP for this email to prevent unique key violations
    await supabase.from('codelens_otps').delete().eq('email', email.trim().toLowerCase());

    // Insert the fresh OTP registry
    const { error: otpErr } = await supabase
      .from('codelens_otps')
      .insert([{ email: email.trim().toLowerCase(), otp, expires_at: expiresAt.toISOString() }]);

    if (otpErr) return handleDbError(otpErr, res);

    // Dispatch OTP via Brevo HTTP REST API
    const brevoRes = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'api-key': (process.env.BREVO_API_KEY || '').trim()
      },
      body: JSON.stringify({
        sender: { name: 'CodeLens AI', email: process.env.BREVO_FROM_EMAIL },
        to: [{ email: email.trim().toLowerCase() }],
        subject: '🔑 Your CodeLens AI Verification OTP',
        htmlContent: `
          <div style="font-family: Arial, sans-serif; background-color: #080c14; color: #f8fafc; padding: 40px; border-radius: 12px; max-width: 600px; margin: 0 auto; border: 1px solid #1e293b;">
            <h2 style="color: #00f5c4; text-align: center; text-transform: uppercase; letter-spacing: 2px;">CodeLens AI</h2>
            <hr style="border-color: #1e293b; margin: 20px 0;" />
            <p style="font-size: 15px; line-height: 1.6; color: #94a3b8;">Welcome to the future of step-by-step trace debugging!</p>
            <p style="font-size: 15px; line-height: 1.6; color: #94a3b8;">Please verify your registration by entering the secure 6-digit confirmation code below:</p>
            
            <div style="text-align: center; margin: 30px 0;">
              <span style="font-family: monospace; font-size: 36px; font-weight: 800; letter-spacing: 8px; color: #00f5c4; background-color: #0c1524; border: 1px solid #00f5c4; padding: 15px 30px; border-radius: 8px; box-shadow: 0 0 15px rgba(0, 245, 196, 0.15);">${otp}</span>
            </div>

            <p style="font-size: 12px; color: #64748b; text-align: center; margin-top: 30px;">This verification code will expire in 15 minutes. If you did not trigger this request, please disregard this email.</p>
          </div>
        `
      })
    });

    if (!brevoRes.ok) {
      const errBody = await brevoRes.json().catch(() => ({}));
      console.error('❌ Brevo Email Error:', brevoRes.status, errBody);

      // Graceful fallback if Brevo account is pending activation
      if (brevoRes.status === 403 || (errBody.message && errBody.message.includes('not yet activated'))) {
        console.warn(`⚠️ [PENDING ACTIVATION FALLBACK] Brevo account pending activation. Your registration OTP code for ${email} is: [ ${otp} ]`);
        
        // In development / non-production environments, expose OTP in message for easy testing
        const isDev = process.env.NODE_ENV !== 'production' || process.env.ALLOW_OTP_DEV_FALLBACK === 'true';
        return res.status(200).json({
          message: isDev 
            ? `Verification OTP generated! (Brevo pending activation - Your OTP Code is: ${otp})`
            : `Verification OTP generated! Brevo account is currently completing 1-time activation review. Please check server logs or try again shortly.`,
          previewUrl: null
        });
      }


      return res.status(500).json({
        error: 'Failed to send verification email: ' + (errBody.message || brevoRes.statusText)
      });
    }

    const brevoData = await brevoRes.json();
    console.log('📧 Verification OTP dispatched successfully via Brevo:', brevoData.messageId);

    return res.status(200).json({ 
      message: "Verification OTP dispatched successfully!",
      previewUrl: null 
    });

  } catch (err) {
    console.error("Signup Crash Error:", err);
    return res.status(500).json({ error: err.message || "Unable to complete registration." });
  }
};




// 2. VERIFY 6-DIGIT OTP

export const verifyOtp = async (req, res) => {
  const { email, token } = req.body;

  if (!email || !token) {
    return res.status(400).json({ error: "Email and OTP token are required." });
  }

  try {
    // Query OTP record
    const { data: record, error: otpErr } = await supabase
      .from('codelens_otps')
      .select('*')
      .eq('email', email.trim().toLowerCase())
      .maybeSingle();

    if (otpErr) return handleDbError(otpErr, res);

    if (!record) {
      return res.status(400).json({ error: "No active verification code was generated for this email." });
    }

    // Verify token & expiration
    if (record.otp !== token.trim()) {
      return res.status(400).json({ error: "Incorrect verification code. Please check your inbox and try again." });
    }

    if (new Date() > new Date(record.expires_at)) {
      return res.status(400).json({ error: "Verification code has expired. Please request a new one." });
    }

    // Clean up used OTP
    await supabase.from('codelens_otps').delete().eq('email', email.trim().toLowerCase());

    // Verify user profile
    const { data: user, error: userErr } = await supabase
      .from('codelens_users')
      .update({ is_verified: true })
      .eq('email', email.trim().toLowerCase())
      .select()
      .single();

    if (userErr) return handleDbError(userErr, res);

    // Sign jwt session token
    const jwtToken = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });

    return res.status(200).json({
      message: "Email verified successfully!",
      token: jwtToken,
      user: { id: user.id, email: user.email }
    });

  } catch (err) {
    console.error("Verify OTP Crash Error:", err);
    return res.status(500).json({ error: err.message || "Unable to verify registration code." });
  }
};

// 3. SECURE PASSWORDS SIGN IN
export const login = async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }

  try {
    const { data: user, error: userErr } = await supabase
      .from('codelens_users')
      .select('*')
      .eq('email', email.trim().toLowerCase())
      .maybeSingle();

    if (userErr) return handleDbError(userErr, res);

    if (!user) {
      return res.status(401).json({ error: "Invalid email or password credentials." });
    }

    if (!user.is_verified) {
      return res.status(403).json({ error: "Email unconfirmed", requiresConfirm: true });
    }

    // Compare passwords
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: "Invalid email or password credentials." });
    }

    // Sign session token
    const jwtToken = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });

    return res.status(200).json({
      message: "Authorized successfully!",
      token: jwtToken,
      user: { id: user.id, email: user.email }
    });

  } catch (err) {
    console.error("Login Crash Error:", err);
    return res.status(500).json({ error: err.message || "Unable to complete session authorization." });
  }
};

// 4. VERIFY ACTIVE JWT STATE (client page sync)
export const me = async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: "Missing authorization token header." });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.purpose) {
      return res.status(401).json({ error: "Invalid session token." });
    }
    return res.status(200).json({ user: { id: decoded.id, email: decoded.email } });
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired session token." });
  }
};

// 5. FORGOT PASSWORD - INITIATE RESET OTP
export const forgotPassword = async (req, res) => {
  const { email } = req.body;

  if (!email || !email.trim()) {
    return res.status(400).json({ error: "Email address is required." });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const genericMsg = "If this email is registered, a 6-digit password reset OTP has been dispatched to your inbox.";

  try {
    // Lookup user record silently
    const { data: user, error: userErr } = await supabase
      .from('codelens_users')
      .select('*')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (userErr) {
      console.error("Forgot Password User Lookup DB Error:", userErr);
    }

    // Only dispatch OTP if user exists and account is verified
    if (user && user.is_verified) {
      // Generate 6-Digit random numeric OTP
      const otp = Math.floor(100000 + Math.random() * 900000).toString();
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15-minute expiration

      // Clean up any existing active OTP for this email
      await supabase.from('codelens_otps').delete().eq('email', normalizedEmail);

      // Insert fresh OTP record with purpose 'password_reset'
      const { error: otpErr } = await supabase
        .from('codelens_otps')
        .insert([{
          email: normalizedEmail,
          otp,
          expires_at: expiresAt.toISOString(),
          purpose: 'password_reset',
          attempts: 0
        }]);

      if (otpErr) {
        console.error("Forgot Password OTP DB Insert Error:", otpErr);
      } else {
        // Dispatch Brevo REST API email using exact same configuration/fallback
        try {
          const brevoRes = await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Accept': 'application/json',
              'api-key': (process.env.BREVO_API_KEY || '').trim()
            },
            body: JSON.stringify({
              sender: { name: 'CodeLens AI', email: process.env.BREVO_FROM_EMAIL },
              to: [{ email: normalizedEmail }],
              subject: '🔐 CodeLens AI Password Reset OTP',
              htmlContent: `
                <div style="font-family: Arial, sans-serif; background-color: #080c14; color: #f8fafc; padding: 40px; border-radius: 12px; max-width: 600px; margin: 0 auto; border: 1px solid #1e293b;">
                  <h2 style="color: #00f5c4; text-align: center; text-transform: uppercase; letter-spacing: 2px;">CodeLens AI</h2>
                  <hr style="border-color: #1e293b; margin: 20px 0;" />
                  <p style="font-size: 15px; line-height: 1.6; color: #94a3b8;">A password reset request was initiated for your CodeLens AI account.</p>
                  <p style="font-size: 15px; line-height: 1.6; color: #94a3b8;">Enter the 6-digit confirmation code below to proceed with resetting your password:</p>
                  
                  <div style="text-align: center; margin: 30px 0;">
                    <span style="font-family: monospace; font-size: 36px; font-weight: 800; letter-spacing: 8px; color: #00f5c4; background-color: #0c1524; border: 1px solid #00f5c4; padding: 15px 30px; border-radius: 8px; box-shadow: 0 0 15px rgba(0, 245, 196, 0.15);">${otp}</span>
                  </div>

                  <p style="font-size: 12px; color: #64748b; text-align: center; margin-top: 30px;">This code will expire in 15 minutes. If you did not request a password reset, please ignore this email.</p>
                </div>
              `
            })
          });

          if (!brevoRes.ok) {
            const errBody = await brevoRes.json().catch(() => ({}));
            console.error('❌ Brevo Email Error:', brevoRes.status, errBody);
            if (brevoRes.status === 403 || (errBody.message && errBody.message.includes('not yet activated'))) {
              console.warn(`⚠️ [PENDING ACTIVATION FALLBACK] Brevo account pending activation. Your password reset OTP code for ${normalizedEmail} is: [ ${otp} ]`);
            }
          }
        } catch (emailErr) {
          console.error("Forgot Password Email Send Error:", emailErr);
        }
      }
    }

    // Always return generic success message to prevent user enumeration
    return res.status(200).json({ message: genericMsg });

  } catch (err) {
    console.error("Forgot Password Crash Error:", err);
    return res.status(200).json({ message: genericMsg });
  }
};

// 6. VERIFY PASSWORD RESET OTP
export const verifyResetOtp = async (req, res) => {
  const { email, otp } = req.body;

  if (!email || !otp) {
    return res.status(400).json({ error: "Email address and OTP code are required." });
  }

  const normalizedEmail = email.trim().toLowerCase();

  try {
    // Query OTP record
    const { data: record, error: otpErr } = await supabase
      .from('codelens_otps')
      .select('*')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (otpErr) return handleDbError(otpErr, res);

    if (!record || record.purpose !== 'password_reset') {
      return res.status(400).json({ error: "No active password reset request was found for this email." });
    }

    // Lock out after 5 failed attempts
    const currentAttempts = (record.attempts || 0);
    if (currentAttempts >= 5) {
      await supabase.from('codelens_otps').delete().eq('email', normalizedEmail);
      return res.status(400).json({ error: "Too many failed attempts. Please request a new password reset code." });
    }

    // Check expiration
    if (new Date() > new Date(record.expires_at)) {
      await supabase.from('codelens_otps').delete().eq('email', normalizedEmail);
      return res.status(400).json({ error: "Password reset code has expired. Please request a new one." });
    }

    // Check OTP code match
    if (record.otp !== otp.trim()) {
      const newAttempts = currentAttempts + 1;
      await supabase
        .from('codelens_otps')
        .update({ attempts: newAttempts })
        .eq('id', record.id);

      if (newAttempts >= 5) {
        await supabase.from('codelens_otps').delete().eq('email', normalizedEmail);
        return res.status(400).json({ error: "Too many failed attempts. Please request a new password reset code." });
      }

      return res.status(400).json({ error: `Incorrect verification code. (${5 - newAttempts} attempts remaining)` });
    }

    // Clean up single-use OTP record
    await supabase.from('codelens_otps').delete().eq('email', normalizedEmail);

    // Query user profile
    const { data: user, error: userErr } = await supabase
      .from('codelens_users')
      .select('id, email')
      .eq('email', normalizedEmail)
      .single();

    if (userErr || !user) {
      return res.status(400).json({ error: "Associated account could not be found." });
    }

    // Issue short-lived single-purpose reset token (10 minutes)
    const resetToken = jwt.sign(
      { id: user.id, email: user.email, purpose: "password_reset" },
      JWT_SECRET,
      { expiresIn: '10m' }
    );

    return res.status(200).json({
      message: "OTP verified successfully!",
      resetToken
    });

  } catch (err) {
    console.error("Verify Reset OTP Crash Error:", err);
    return res.status(500).json({ error: err.message || "Unable to verify reset code." });
  }
};

// 7. RESET PASSWORD
export const resetPassword = async (req, res) => {
  const { resetToken, newPassword, confirmPassword } = req.body;

  if (!resetToken || !newPassword || !confirmPassword) {
    return res.status(400).json({ error: "Reset token, new password, and confirmation password are required." });
  }

  if (newPassword !== confirmPassword) {
    return res.status(400).json({ error: "New password and confirmation password do not match." });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({ error: "Password must be at least 6 characters long." });
  }

  // Verify reset token signature, expiration, and purpose claim
  let decoded;
  try {
    decoded = jwt.verify(resetToken, JWT_SECRET);
  } catch (err) {
    return res.status(400).json({ error: "Invalid or expired password reset session. Please request a new OTP code." });
  }

  if (decoded.purpose !== 'password_reset') {
    return res.status(400).json({ error: "Unauthorized token purpose." });
  }

  try {
    // Hash new password using identical salt rounds (10) as signup
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(newPassword, salt);

    // Update existing user row's password_hash only
    const { error: updateErr } = await supabase
      .from('codelens_users')
      .update({ password_hash: passwordHash })
      .eq('email', decoded.email.trim().toLowerCase());

    if (updateErr) return handleDbError(updateErr, res);

    return res.status(200).json({
      message: "Password reset successfully! You may now sign in with your new password."
    });

  } catch (err) {
    console.error("Reset Password Crash Error:", err);
    return res.status(500).json({ error: err.message || "Unable to update password." });
  }
};
