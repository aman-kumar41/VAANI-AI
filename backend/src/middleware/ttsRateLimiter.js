const config = require('../config/env');

/**
 * In-memory sliding-window rate limiter for TTS synthesis requests.
 * Tracks request timestamps per authenticated user ID.
 */
class TtsRateLimiter {
  constructor(windowMs = 60 * 1000, maxRequests = 15) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
    this.requests = new Map(); // Map<userId, number[]>
    this.lastCleanup = Date.now();
  }

  /**
   * Periodic garbage collection of stale user records
   */
  cleanup(now) {
    if (now - this.lastCleanup > this.windowMs) {
      for (const [userId, timestamps] of this.requests.entries()) {
        const valid = timestamps.filter(t => now - t < this.windowMs);
        if (valid.length === 0) {
          this.requests.delete(userId);
        } else {
          this.requests.set(userId, valid);
        }
      }
      this.lastCleanup = now;
    }
  }

  /**
   * Checks if user has exceeded rate limit and records request if allowed
   * @param {string} userId - Authenticated user ID
   * @returns {{ allowed: boolean, remaining: number, resetMs: number }}
   */
  check(userId) {
    const now = Date.now();
    this.cleanup(now);

    const userTimestamps = this.requests.get(userId) || [];
    const windowStart = now - this.windowMs;
    const activeTimestamps = userTimestamps.filter(t => t > windowStart);

    if (activeTimestamps.length >= this.maxRequests) {
      const earliest = activeTimestamps[0];
      const resetMs = Math.max(0, earliest + this.windowMs - now);
      return {
        allowed: false,
        remaining: 0,
        resetMs
      };
    }

    activeTimestamps.push(now);
    this.requests.set(userId, activeTimestamps);

    return {
      allowed: true,
      remaining: this.maxRequests - activeTimestamps.length,
      resetMs: this.windowMs
    };
  }

  /**
   * Resets all tracked rate limit records (useful for test isolation)
   */
  reset() {
    this.requests.clear();
    this.lastCleanup = Date.now();
  }
}

const defaultLimiter = new TtsRateLimiter(
  config.googleCloudTts?.rateLimitWindowMs || 60 * 1000,
  config.googleCloudTts?.rateLimitMax || 15
);

/**
 * Express middleware to enforce per-user rate limiting on TTS synthesis.
 * Uses authenticated req.user.id strictly from the verified session context.
 */
const ttsRateLimiter = (req, res, next) => {
  // Ensure authentication context exists (guaranteed when placed after requireAuth)
  const userId = req.user?.id;
  if (!userId) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Authentication required. Please log in to access this resource.'
      }
    });
  }

  const result = defaultLimiter.check(userId);

  res.setHeader('X-RateLimit-Limit', defaultLimiter.maxRequests);
  res.setHeader('X-RateLimit-Remaining', Math.max(0, result.remaining));

  if (!result.allowed) {
    const retryAfterSec = Math.ceil(result.resetMs / 1000);
    res.setHeader('Retry-After', retryAfterSec);

    return res.status(429).json({
      success: false,
      error: {
        code: 'TTS_RATE_LIMIT_EXCEEDED',
        message: `Too many audio synthesis requests. Rate limit is ${defaultLimiter.maxRequests} requests per minute. Please try again in ${retryAfterSec} seconds.`,
        retryAfter: retryAfterSec
      }
    });
  }

  next();
};

module.exports = {
  ttsRateLimiter,
  TtsRateLimiter,
  defaultLimiter
};
