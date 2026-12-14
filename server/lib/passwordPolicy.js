const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Normalizes and validates an email address (trimmed, lowercased, valid format, max 254 chars).
 */
export function validateAndNormalizeEmail(email) {
  if (typeof email !== 'string') {
    return { valid: false, error: 'A valid email address is required.' };
  }
  const normalized = email.trim().toLowerCase();
  if (!normalized || normalized.length > 254 || !EMAIL_REGEX.test(normalized)) {
    return { valid: false, error: 'Please enter a valid email address (max 254 characters).' };
  }
  return { valid: true, email: normalized };
}

/**
 * Enforces the shared CodeLens AI password policy (matches client Auth.jsx):
 * - At least 8 characters
 * - Max 72 UTF-8 bytes (bcrypt ceiling)
 * - At least 1 uppercase letter, 1 lowercase letter, 1 digit, and 1 special character
 */
export function validatePassword(password) {
  if (typeof password !== 'string' || !password) {
    return { valid: false, error: 'Password is required.' };
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    return { valid: false, error: 'Password cannot exceed 72 bytes.' };
  }
  if (
    password.length < 8 ||
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password) ||
    !/[0-9]/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  ) {
    return {
      valid: false,
      error: 'Password must be at least 8 characters and include uppercase, lowercase, a number, and a special character.',
    };
  }
  return { valid: true };
}
