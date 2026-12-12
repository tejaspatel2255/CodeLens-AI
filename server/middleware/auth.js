import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '../lib/env.js';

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
 * Returns `{ id, email }` or throws an Error with `statusCode: 401`.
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

  if (!decoded || typeof decoded !== 'object' || decoded.purpose || !decoded.id || !decoded.email) {
    const err = new Error('Invalid session token.');
    err.statusCode = 401;
    throw err;
  }

  return { id: decoded.id, email: decoded.email };
}

/**
 * Middleware: requires a valid session Bearer JWT, sets `req.user = { id, email }`,
 * otherwise responds with 401 JSON.
 */
export const requireAuth = (req, res, next) => {
  try {
    req.user = verifyBearerToken(req.headers.authorization);
    return next();
  } catch (err) {
    return res.status(401).json({ error: err.message || 'Authentication required.' });
  }
};

/**
 * Middleware: attaches `req.user = { id, email }` when a valid session Bearer JWT is present,
 * otherwise sets `req.user = null` and continues without failing.
 */
export const optionalAuth = (req, res, next) => {
  try {
    req.user = verifyBearerToken(req.headers.authorization);
  } catch {
    req.user = null;
  }
  return next();
};
