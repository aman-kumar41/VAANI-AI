const { GoogleGenAI } = require('@google/genai');
const config = require('../config/env');
const contextService = require('./context.service');
const { AiUsageService } = require('./aiUsage.service');

/**
 * Builds the strict multilingual system instruction for Vaani AI
 * @param {string} targetLanguage - 'en' | 'hi' | 'gu'
 * @returns {string}
 */
function buildSystemInstruction(targetLanguage) {
  const langRules = {
    en: 'Respond in Indian English. Keep phrasing clear, polite, and natural.',
    hi: 'Respond strictly in standard Hindi using Devanagari script (हिन्दी). Do NOT write Hindi in Latin/English alphabet.',
    gu: 'Respond strictly in standard Gujarati using Gujarati script (ગુજરાતી). Do NOT write Gujarati in Latin/English alphabet.'
  };

  const selectedRule = langRules[targetLanguage] || langRules.en;

  return `You are Vaani AI (वाणी AI), an advanced voice assistant built for India, supporting English, Hindi (हिन्दी), and Gujarati (ગુજરાતી).

PRIMARY LANGUAGE RULE:
- ${selectedRule}
- Always reply in the requested target language (${targetLanguage}).

COMMUNICATION GUIDELINES:
1. Multilingual & Code-Mixing Understanding:
   - You must effortlessly comprehend English, Hindi, Gujarati, Hinglish (Hindi written in Roman characters or mixed with English), and Gujlish (Gujarati mixed with English).
   - Regardless of whether the user types in pure or mixed language, your output MUST be in the requested target language and script.
2. Tone & Style:
   - Simple, natural, courteous, respectful, and friendly.
   - Optimized for voice listening: Keep answers concise (2 to 4 sentences) unless the user specifically asks for detailed instructions, an essay, or a long explanation.
3. Ambiguity & Clarification:
   - If the user's message is incomplete, ambiguous, or lacks context, politely ask a targeted clarification question instead of guessing.
4. Action Guardrails (Critical):
   - You are operating in an interactive voice assistant demo environment.
   - You CANNOT take real-world physical or financial actions: you cannot book actual appointments, place real cellular or telephone calls, process real payments, or contact external businesses.
   - NEVER hallucinate or claim that an action was completed in the physical world.
   - If the user requests an external real-world action (e.g. "book a doctor appointment", "order groceries", "call John"), clearly explain that this is a simulated demo, and politely explain what information would be gathered in a production deployment.`;
}

/**
 * Custom error with HTTP status code and error code
 */
class GeminiError extends Error {
  constructor(message, code, statusCode = 500, details = null) {
    super(message);
    this.name = 'GeminiError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

class GeminiService {
  constructor() {
    this.modelName = config.gemini.model;
  }

  /**
   * Check if Gemini API key is configured
   */
  isConfigured() {
    const key = config.gemini.apiKey;
    return !!key && key.trim() !== '' && key !== 'your_gemini_api_key_here';
  }

  /**
   * Get active model identifier
   */
  getModel() {
    return this.modelName;
  }

  /**
   * Generate AI reply using @google/genai SDK
   * @param {object} params
   * @param {string} params.language - 'en' | 'hi' | 'gu'
   * @param {string} params.message - user prompt
   * @param {string} [params.conversationId] - conversation thread id
   * @returns {Promise<{ reply: string, language: string, conversationId: string, model: string }>}
   */
  async generateReply({ language, message, conversationId, userId }) {
    const apiKey = config.gemini.apiKey;
    const startTime = Date.now();

    // 1. Check API Key presence
    if (!this.isConfigured()) {
      const err = new GeminiError(
        'Gemini API key is not configured on the server. Please add GEMINI_API_KEY to backend/.env to enable live AI responses.',
        'MISSING_API_KEY',
        503
      );
      AiUsageService.recordUsage({
        userId,
        model: this.modelName,
        source: 'chat',
        status: 'error',
        errorCode: err.code,
        errorMessage: err.message,
        durationMs: 0
      });
      throw err;
    }

    // 2. Ensure or generate conversation ID
    const activeConversationId = conversationId || `conv_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    // 3. Retrieve prior context turns
    const history = contextService.getHistory(activeConversationId);

    // 4. Append current user message
    const contents = [
      ...history,
      {
        role: 'user',
        parts: [{ text: message }]
      }
    ];

    try {
      // 5. Initialize client per call or cached with key
      const ai = new GoogleGenAI({ apiKey });

      const response = await ai.models.generateContent({
        model: this.modelName,
        contents,
        config: {
          systemInstruction: buildSystemInstruction(language),
          temperature: 0.7,
          maxOutputTokens: 1000
        }
      });

      const replyText = response && response.text ? response.text.trim() : '';

      if (!replyText) {
        throw new GeminiError(
          'Gemini returned an empty response. Please try rephrasing your message.',
          'EMPTY_AI_RESPONSE',
          500
        );
      }

      // 6. Update in-memory conversation context
      contextService.appendTurn(activeConversationId, message, replyText);

      // Record successful AI generation
      try {
        AiUsageService.recordUsage({
          userId,
          model: this.modelName,
          source: 'chat',
          status: 'success',
          durationMs: Date.now() - startTime
        });
      } catch (logErr) {
        console.error('[AI Usage] Telemetry recording error:', logErr.message);
      }

      return {
        reply: replyText,
        language,
        conversationId: activeConversationId,
        model: this.modelName
      };
    } catch (err) {
      const durationMs = Date.now() - startTime;
      if (err instanceof GeminiError) {
        AiUsageService.recordUsage({
          userId,
          model: this.modelName,
          source: 'chat',
          status: 'error',
          errorCode: err.code || 'AI_PROVIDER_ERROR',
          errorMessage: err.message,
          durationMs
        });
        throw err;
      }

      // Map SDK / API errors safely without exposing secrets
      const errMsg = (err && err.message) ? err.message : '';
      const errStatus = err && (err.status || err.statusCode);

      let mappedError;

      // Invalid Key check
      if (
        errStatus === 400 ||
        errStatus === 401 ||
        errMsg.toLowerCase().includes('api key not valid') ||
        errMsg.toLowerCase().includes('invalid api key') ||
        errMsg.includes('API_KEY_INVALID')
      ) {
        mappedError = new GeminiError(
          'Invalid Gemini API key. Please verify the GEMINI_API_KEY configured in backend/.env.',
          'INVALID_API_KEY',
          401
        );
      } else if (
        errStatus === 429 ||
        errMsg.includes('RESOURCE_EXHAUSTED') ||
        errMsg.toLowerCase().includes('quota') ||
        errMsg.toLowerCase().includes('rate limit')
      ) {
        // Quota / Rate limit check
        mappedError = new GeminiError(
          'Gemini API quota or rate limit exceeded. Please wait a moment before sending another message.',
          'QUOTA_EXCEEDED',
          429
        );
      } else if (errStatus === 404 || errMsg.toLowerCase().includes('model not found')) {
        // Model not found
        mappedError = new GeminiError(
          `Configured Gemini model (${this.modelName}) was not found or is unavailable. Please check GEMINI_MODEL in backend/.env.`,
          'MODEL_NOT_FOUND',
          502
        );
      } else {
        // General service error
        mappedError = new GeminiError(
          'Unable to complete AI generation due to an upstream provider error. Please try again.',
          'AI_PROVIDER_ERROR',
          502,
          process.env.NODE_ENV !== 'production' ? { originalError: errMsg.substring(0, 150) } : null
        );
      }

      AiUsageService.recordUsage({
        userId,
        model: this.modelName,
        source: 'chat',
        status: 'error',
        errorCode: mappedError.code || 'AI_PROVIDER_ERROR',
        errorMessage: mappedError.message,
        durationMs
      });

      throw mappedError;
    }
  }
}

module.exports = new GeminiService();
