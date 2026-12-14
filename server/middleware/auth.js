import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '../lib/env.js';
import { supabase } from '../lib/supabase.js';

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Validates that a value is a well-formed UUID v4 string.
 */
export function isValidUuidV4(value) {
  return typeof value === 'string' && UUID_V4_REGEX.test(value.trim());
}

/**
 * Extracts and verifies a Bearer session JWT from an Authorization header.
 * Rejects tokens carrying a `purpose` claim (e.g., password_reset tokens).
 */
export function verifyBearerToken(authHeader) {
  if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    const err = new Error('Missing authorization token header.');
    err.statusCode = 401;
    throw err;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    const err = new Error('Missing authorization token header.');
    err.statusCode = 401;
    throw err;
  }

  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch {
    const err = new Error('Invalid or expired session token.');
    err.statusCode = 401;
    throw err;
  }

  if (
    !decoded ||
    typeof decoded !== 'object' ||
    decoded.purpose ||
    !decoded.id ||
    !decoded.email ||
    typeof decoded.token_version !== 'number'
  ) {
    const err = new Error('Invalid session token.');
    err.statusCode = 401;
    throw err;
  }

  return { id: decoded.id, email: decoded.email, token_version: decoded.token_version };
}

/**
 * Verifies a Bearer session JWT and validates `token_version` against codelens_users.
 * Rejects tokens issued before a password reset or logout-all.
 */
export async function verifySessionWithDb(authHeader) {
  const decoded = verifyBearerToken(authHeader);

  const { data: user, error } = await supabase
    .from('codelens_users')
    .select('id, email, token_version')
    .eq('id', decoded.id)
    .maybeSingle();

  if (error) {
    const err = new Error('Unable to verify session state.');
    err.statusCode = 500;
    throw err;
  }

  if (!user || (user.token_version ?? 0) !== decoded.token_version) {
    const err = new Error('Session has been revoked or expired. Please sign in again.');
    err.statusCode = 401;
    throw err;
  }

  return { id: user.id, email: user.email, token_version: user.token_version ?? 0 };
}

/**
 * Middleware: requires a valid session Bearer JWT matching the DB token_version,
 * sets `req.user = { id, email }`, otherwise responds with 401 JSON.
 */
export const requireAuth = async (req, res, next) => {
  try {
    const user = await verifySessionWithDb(req.headers.authorization);
    req.user = { id: user.id, email: user.email };
    return next();
  } catch (err) {
    const status = err.statusCode === 500 ? 500 : 401;
    return res.status(status).json({ error: err.message || 'Authentication required.' });
  }
};

/**
 * Middleware: attaches `req.user = { id, email }` when a valid session Bearer JWT is present
 * and matches DB token_version; otherwise sets `req.user = null` and continues without failing.
 */
export const optionalAuth = async (req, res, next) => {
  try {
    const user = await verifySessionWithDb(req.headers.authorization);
    req.user = { id: user.id, email: user.email };
  } catch {
    req.user = null;
  }
  return next();
};
