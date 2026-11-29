const twilio = require('twilio');
const config = require('../config/env');

/**
 * Twilio Webhook Signature Validation Middleware
 *
 * Verifies that incoming HTTP requests to telephony webhook endpoints
 * originate strictly from Twilio using HMAC-SHA1 signature verification.
 *
 * Requirements:
 * - Uses twilio.validateRequest()
 * - Rejects missing or invalid X-Twilio-Signature with HTTP 403
 * - Fails closed if Twilio credentials or public webhook URL are missing
 * - Never logs auth tokens, signatures, or sensitive parameters
 * - Does not trust unvalidated forwarded host headers
 */
const validateTwilioSignature = (req, res, next) => {
  // 1. Fail closed if Twilio credentials or base webhook URL are not configured
  const authToken = config.twilio.authToken;
  const baseUrl = config.twilio.webhookBaseUrl;

  if (!config.twilio.isConfigured || !authToken || !baseUrl) {
    return res.status(403).json({
      success: false,
      error: {
        message: 'Telephony webhook verification is not configured or disabled on this server',
        code: 'TELEPHONY_NOT_CONFIGURED'
      }
    });
  }

  // 2. Extract X-Twilio-Signature header
  const signature = req.headers['x-twilio-signature'];
  if (!signature || typeof signature !== 'string' || !signature.trim()) {
    return res.status(403).json({
      success: false,
      error: {
        message: 'X-Twilio-Signature header is required for telephony webhooks',
        code: 'MISSING_TWILIO_SIGNATURE'
      }
    });
  }

  // 3. Reconstruct the exact external public URL that Twilio signed
  // Use explicitly configured webhookBaseUrl to prevent host-header poisoning
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanPath = (req.originalUrl || req.url || '').startsWith('/')
    ? (req.originalUrl || req.url)
    : `/${req.originalUrl || req.url}`;
  const fullWebhookUrl = `${cleanBase}${cleanPath}`;

  // 4. Extract POST body parameters (parsed by express.urlencoded)
  const params = (req.body && typeof req.body === 'object') ? req.body : {};

  // 5. Validate HMAC-SHA1 signature using official Twilio utility
  try {
    const isValid = twilio.validateRequest(
      authToken,
      signature.trim(),
      fullWebhookUrl,
      params
    );

    if (!isValid) {
      return res.status(403).json({
        success: false,
        error: {
          message: 'Twilio webhook signature verification failed',
          code: 'INVALID_TWILIO_SIGNATURE'
        }
      });
    }

    // Signature verified; proceed safely
    return next();
  } catch (_err) {
    // Fail closed safely without exposing stack traces or secrets
    return res.status(403).json({
      success: false,
      error: {
        message: 'Twilio signature validation error',
        code: 'INVALID_TWILIO_SIGNATURE'
      }
    });
  }
};

module.exports = validateTwilioSignature;
