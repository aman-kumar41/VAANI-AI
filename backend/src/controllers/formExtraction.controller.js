const { FormExtractionService, FormExtractionError } = require('../services/formExtraction.service');

/**
 * Handle POST /api/ai/forms/extract
 * Extracts structured form fields from natural language voice transcript
 */
const extractFormFields = async (req, res, next) => {
  try {
    const { formType, speechText, language } = req.body;
    const userId = req.user.id;

    if (!formType || typeof formType !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_FORM_TYPE',
          message: 'formType is required (appointment, support_ticket, or task).'
        }
      });
    }

    if (!speechText || typeof speechText !== 'string' || !speechText.trim()) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'EMPTY_INPUT',
          message: 'Speech or text input is required and cannot be empty.'
        }
      });
    }

    const result = await FormExtractionService.extractFields({
      formType: formType.trim(),
      speechText: speechText.trim(),
      language: (language || 'en').trim(),
      userId
    });

    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (err) {
    if (err instanceof FormExtractionError) {
      return res.status(err.statusCode || 400).json({
        success: false,
        error: {
          code: err.code || 'FORM_EXTRACTION_ERROR',
          message: err.message,
          details: err.details || undefined
        }
      });
    }
    next(err);
  }
};

module.exports = {
  extractFormFields
};
