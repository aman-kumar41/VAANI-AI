const { TranslationService, TranslationError } = require('../services/translation.service');

/**
 * Handle POST /api/ai/translate
 * Enforces authenticated user, validates request schema, and returns translated Indic text
 */
const translateText = async (req, res, next) => {
  try {
    const { text, sourceLanguage, targetLanguage } = req.body;
    const userId = req.user.id;

    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'EMPTY_TEXT',
          message: 'Text to translate is required and cannot be empty.'
        }
      });
    }

    if (!sourceLanguage || typeof sourceLanguage !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_SOURCE_LANGUAGE',
          message: 'Source language code is required (en, hi, or gu).'
        }
      });
    }

    if (!targetLanguage || typeof targetLanguage !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_TARGET_LANGUAGE',
          message: 'Target language code is required (en, hi, or gu).'
        }
      });
    }

    const result = await TranslationService.translate({
      text: text.trim(),
      sourceLanguage: sourceLanguage.trim(),
      targetLanguage: targetLanguage.trim(),
      userId
    });

    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (err) {
    if (err instanceof TranslationError) {
      return res.status(err.statusCode || 400).json({
        success: false,
        error: {
          code: err.code || 'TRANSLATION_ERROR',
          message: err.message,
          details: err.details || undefined
        }
      });
    }
    next(err);
  }
};

module.exports = {
  translateText
};
