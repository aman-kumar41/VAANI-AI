const config = require('../config/env');

/**
 * Validation Middleware for POST /api/ai/chat
 *
 * Rules:
 * - language: must be one of 'en', 'hi', 'gu'
 * - message: must be a non-empty string within MAX_MESSAGE_LENGTH
 * - conversationId: optional string, max 100 characters
 */
const validateAiChat = (req, res, next) => {
  // 1. Verify body presence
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

  const { language, message, conversationId } = req.body;

  // 2. Validate Language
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

  // 3. Validate Message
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
        details: { receivedType: typeof message }
      }
    });
  }

  const trimmed = message.trim();
  if (trimmed.length === 0) {
    return res.status(400).json({
      success: false,
      error: {
        message: "Validation error: 'message' cannot be empty or whitespace only",
        code: 'EMPTY_MESSAGE',
        details: { field: 'message' }
      }
    });
  }

  if (trimmed.length > config.maxMessageLength) {
    return res.status(400).json({
      success: false,
      error: {
        message: `Validation error: 'message' exceeds maximum allowed length of ${config.maxMessageLength} characters`,
        code: 'MESSAGE_TOO_LONG',
        details: {
          providedLength: trimmed.length,
          maxLength: config.maxMessageLength
        }
      }
    });
  }

  // 4. Validate optional conversationId
  if (conversationId !== undefined && conversationId !== null) {
    if (typeof conversationId !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          message: "Validation error: 'conversationId' must be a string if provided",
          code: 'INVALID_CONVERSATION_ID',
          details: { field: 'conversationId' }
        }
      });
    }

    if (conversationId.trim().length > 100) {
      return res.status(400).json({
        success: false,
        error: {
          message: "Validation error: 'conversationId' cannot exceed 100 characters",
          code: 'CONVERSATION_ID_TOO_LONG',
          details: { maxLength: 100 }
        }
      });
    }
  }

  // Attach sanitized fields to req.sanitized
  req.sanitized = {
    language: language.toLowerCase().trim(),
    message: trimmed,
    conversationId: conversationId ? conversationId.trim() : null
  };

  next();
};

module.exports = validateAiChat;
