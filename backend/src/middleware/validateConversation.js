const config = require('../config/env');

/**
 * Validation Middleware for POST /api/conversations
 *
 * Rules:
 * - language: must be one of 'en', 'hi', 'gu'
 * - message: must be a non-empty string
 * - length: message cannot exceed MAX_MESSAGE_LENGTH (default 2000 chars)
 */
const validateConversation = (req, res, next) => {
  const { language, message } = req.body;

  // Verify body presence
  if (!req.body || typeof req.body !== 'object') {
    return res.status(400).json({
      success: false,
      error: {
        message: 'Request body is required and must be a JSON object',
        code: 'VALIDATION_ERROR',
        details: { field: 'body' }
      }
    });
  }

  // 1. Validate Language
  if (!language) {
    return res.status(400).json({
      success: false,
      error: {
        message: "Validation error: 'language' field is required",
        code: 'MISSING_LANGUAGE',
        details: { allowed: config.supportedLanguages }
      }
    });
  }

  if (typeof language !== 'string' || !config.supportedLanguages.includes(language.toLowerCase().trim())) {
    return res.status(400).json({
      success: false,
      error: {
        message: `Validation error: 'language' must be one of [${config.supportedLanguages.join(', ')}]`,
        code: 'INVALID_LANGUAGE',
        details: { provided: language, allowed: config.supportedLanguages }
      }
    });
  }

  // 2. Validate Message
  if (message === undefined || message === null) {
    return res.status(400).json({
      success: false,
      error: {
        message: "Validation error: 'message' field is required",
        code: 'MISSING_MESSAGE',
        details: { field: 'message' }
      }
    });
  }

  if (typeof message !== 'string') {
    return res.status(400).json({
      success: false,
      error: {
        message: "Validation error: 'message' must be a string",
        code: 'INVALID_MESSAGE_TYPE',
        details: { field: 'message' }
      }
    });
  }

  const trimmedMessage = message.trim();
  if (trimmedMessage.length === 0) {
    return res.status(400).json({
      success: false,
      error: {
        message: "Validation error: 'message' cannot be empty or whitespace only",
        code: 'EMPTY_MESSAGE',
        details: { field: 'message' }
      }
    });
  }

  // 3. Reject oversized input
  if (trimmedMessage.length > config.maxMessageLength) {
    return res.status(400).json({
      success: false,
      error: {
        message: `Validation error: 'message' exceeds maximum limit of ${config.maxMessageLength} characters (received ${trimmedMessage.length})`,
        code: 'MESSAGE_TOO_LONG',
        details: { maxLength: config.maxMessageLength, receivedLength: trimmedMessage.length }
      }
    });
  }

  // Normalize validated fields on request object
  req.validatedConversation = {
    language: language.toLowerCase().trim(),
    message: trimmedMessage
  };

  return next();
};

module.exports = {
  validateConversation
};
