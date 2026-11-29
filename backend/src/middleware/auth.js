const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { AuthService } = require('../services/auth.service');

/**
 * Extract auth token from HttpOnly cookie or Authorization Bearer header
 * @param {import('express').Request} req
 * @returns {string|null}
 */
function extractToken(req) {
  if (req.cookies && req.cookies.vaani_token) {
    return req.cookies.vaani_token;
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7).trim();
  }

  return null;
}

/**
 * Middleware requiring authenticated user session
 */
function requireAuth(req, res, next) {
  const token = extractToken(req);

  if (!token) {
    return res.status(401).json({
      success: false,
      error: {
        message: 'Authentication required. Please log in to access this resource.',
        code: 'UNAUTHORIZED'
      }
    });
  }

  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    const user = AuthService.getUserById(decoded.id);

    if (!user) {
      return res.status(401).json({
        success: false,
        error: {
          message: 'User session is invalid. The account may have been deleted.',
          code: 'INVALID_SESSION'
        }
      });
    }

    req.user = user;
    next();
  } catch (err) {
    const isExpired = err.name === 'TokenExpiredError';
    return res.status(401).json({
      success: false,
      error: {
        message: isExpired ? 'Session expired. Please log in again.' : 'Invalid authentication token.',
        code: isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN'
      }
    });
  }
}

/**
 * Optional authentication middleware: attaches req.user if a valid token is provided
 */
function optionalAuth(req, _res, next) {
  const token = extractToken(req);
  if (!token) {
    req.user = null;
    return next();
  }

  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    const user = AuthService.getUserById(decoded.id);
    req.user = user || null;
  } catch {
    req.user = null;
  }
  next();
}

/**
 * In-memory sliding-window rate limiter for brute-force prevention
 * @param {object} options
 * @param {number} [options.windowMs=600000] - 10 minutes default
 * @param {number} [options.max=30] - Max 30 attempts per window
 */
function createRateLimiter({ windowMs = 10 * 60 * 1000, max = 30 } = {}) {
  const attempts = new Map();

  // Periodic cleanup of stale window entries
  setInterval(() => {
    const now = Date.now();
    for (const [key, data] of attempts.entries()) {
      if (now - data.resetTime > 0) {
        attempts.delete(key);
      }
    }
  }, windowMs).unref();

  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown-ip';
    const key = `${ip}_${req.path}`;
    const now = Date.now();

    let record = attempts.get(key);
    if (!record || now > record.resetTime) {
      record = { count: 1, resetTime: now + windowMs };
      attempts.set(key, record);
      return next();
    }

    record.count += 1;

    if (record.count > max) {
      const retryAfterSec = Math.ceil((record.resetTime - now) / 1000);
      res.setHeader('Retry-After', retryAfterSec);
      return res.status(429).json({
        success: false,
        error: {
          message: 'Too many authentication attempts. Please try again later.',
          code: 'TOO_MANY_REQUESTS',
          retryAfterSeconds: retryAfterSec
        }
      });
    }

    next();
  };
}

const authRateLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 25 });

module.exports = {
  requireAuth,
  optionalAuth,
  authRateLimiter
};
