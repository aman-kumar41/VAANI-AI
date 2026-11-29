const { GoogleGenAI } = require('@google/genai');
const config = require('../config/env');
const { AiUsageService } = require('./aiUsage.service');

const SUPPORTED_LANGUAGES = {
  en: { code: 'en', bcp47: 'en-IN', name: 'English', script: 'Latin' },
  hi: { code: 'hi', bcp47: 'hi-IN', name: 'Hindi', script: 'Devanagari (हिन्दी)' },
  gu: { code: 'gu', bcp47: 'gu-IN', name: 'Gujarati', script: 'Gujarati (ગુજરાતી)' }
};

class TranslationError extends Error {
  constructor(message, code, statusCode = 400, details = null) {
    super(message);
    this.name = 'TranslationError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

/**
 * Builds the strict translation system prompt for Gemini
 */
function buildTranslationPrompt(sourceLang, targetLang) {
  const src = SUPPORTED_LANGUAGES[sourceLang];
  const tgt = SUPPORTED_LANGUAGES[targetLang];

  let scriptRule = '';
  if (targetLang === 'gu') {
    scriptRule = `TARGET LANGUAGE IS GUJARATI (ગુજરાતી):
- You MUST write the translation exclusively in genuine GUJARATI SCRIPT (Unicode characters U+0A80 to U+0AFF).
- Example letters: ક, ખ, ગ, ઘ, ચ, છ, જ, ઝ, ટ, ઠ, ડ, ઢ, ણ, ત, થ, દ, ધ, ન, પ, ફ, બ, ભ, મ, ય, ર, લ, વ, શ, ષ, સ, હ, ળ, ા, િ, ી, ુ, ૂ, ે, ૈ, ો, ૌ, ં.
- Example translation: "સુપ્રભાત, તમે આજે કેમ છો?"
- CRITICAL: Never use Devanagari / Hindi letters (like स, प, क, म, त). Output pure Gujarati alphabet letters.`;
  } else if (targetLang === 'hi') {
    scriptRule = `TARGET LANGUAGE IS HINDI (हिन्दी):
- You MUST write the translation exclusively in standard DEVANAGARI SCRIPT (Unicode range U+0900 to U+097F).
- Example translation: "सुप्रभात, आप आज कैसे हैं?"
- CRITICAL: Never use Gujarati or Latin/Roman alphabet letters.`;
  } else {
    scriptRule = `TARGET LANGUAGE IS ENGLISH:
- Output strictly in standard Indian English using Latin script.`;
  }

  return `You are a high-accuracy real-time Indic translator for Vaani AI.
Translate the input text faithfully, fluently, and naturally from ${src.name} to ${tgt.name}.

${scriptRule}

STRICT TRANSLATION RULES:
1. Translate faithfully, accurately, and colloquially for spoken conversation.
2. Preserve politeness and natural Indic phrasing.
3. Absolutely NO conversational commentary, preambles, notes, or explanations.
4. Return strictly a JSON object matching this schema:
{
  "translatedText": "exact translated sentence in target script",
  "detectedSourceLanguage": "${sourceLang}",
  "targetLanguage": "${targetLang}"
}`;
}

class TranslationService {
  constructor() {
    this.supportedLanguages = SUPPORTED_LANGUAGES;
  }

  isConfigured() {
    const key = config.gemini.apiKey;
    return Boolean(key && key.trim() !== '' && key !== 'your_gemini_api_key_here');
  }

  /**
   * Translate text between supported Indic languages
   * @param {object} params
   * @param {string} params.text - Input text to translate
   * @param {string} params.sourceLanguage - 'en' | 'hi' | 'gu'
   * @param {string} params.targetLanguage - 'en' | 'hi' | 'gu'
   * @param {string} params.userId - Authenticated user ID
   * @returns {Promise<{ text: string, translatedText: string, sourceLanguage: string, targetLanguage: string, model: string }>}
   */
  async translate({ text, sourceLanguage, targetLanguage, userId }) {
    const startTime = Date.now();

    // 1. Validate inputs
    if (!text || typeof text !== 'string' || !text.trim()) {
      throw new TranslationError('Text to translate cannot be empty', 'EMPTY_TEXT', 400);
    }

    const cleanText = text.trim();
    if (cleanText.length > 2000) {
      throw new TranslationError('Text exceeds maximum limit of 2000 characters', 'TEXT_TOO_LONG', 400);
    }

    const src = (sourceLanguage || '').toLowerCase().trim();
    const tgt = (targetLanguage || '').toLowerCase().trim();

    if (!SUPPORTED_LANGUAGES[src]) {
      throw new TranslationError(
        `Invalid source language: "${sourceLanguage}". Supported languages: en, hi, gu.`,
        'INVALID_SOURCE_LANGUAGE',
        400
      );
    }

    if (!SUPPORTED_LANGUAGES[tgt]) {
      throw new TranslationError(
        `Invalid target language: "${targetLanguage}". Supported languages: en, hi, gu.`,
        'INVALID_TARGET_LANGUAGE',
        400
      );
    }

    // 2. Identity / Same Language Passthrough (no AI cost)
    if (src === tgt) {
      return {
        text: cleanText,
        translatedText: cleanText,
        sourceLanguage: src,
        targetLanguage: tgt,
        model: 'passthrough',
        durationMs: 0
      };
    }

    // 3. Verify Gemini API key configuration
    if (!this.isConfigured()) {
      const err = new TranslationError(
        'Gemini API key is not configured on the server. Please configure GEMINI_API_KEY in backend/.env.',
        'MISSING_API_KEY',
        503
      );
      AiUsageService.recordUsage({
        userId,
        model: config.gemini.model,
        source: 'translator',
        status: 'error',
        errorCode: err.code,
        errorMessage: err.message,
        durationMs: 0
      });
      throw err;
    }

    // 4. Call Gemini Model for JSON translation
    try {
      const ai = new GoogleGenAI({ apiKey: config.gemini.apiKey });
      const systemInstruction = buildTranslationPrompt(src, tgt);

      const response = await ai.models.generateContent({
        model: config.gemini.model,
        contents: [
          {
            role: 'user',
            parts: [{ text: cleanText }]
          }
        ],
        config: {
          systemInstruction,
          temperature: 0.1, // Strict determinism for translation accuracy
          responseMimeType: 'application/json'
        }
      });

      const responseText = response?.text?.trim() || '';
      if (!responseText) {
        throw new TranslationError('Gemini returned an empty translation response.', 'EMPTY_TRANSLATION', 502);
      }

      let parsed;
      try {
        parsed = JSON.parse(responseText);
      } catch {
        // Fallback if model returned plain string
        parsed = { translatedText: responseText };
      }

      const translatedText = (parsed.translatedText || '').trim();
      if (!translatedText) {
        throw new TranslationError('Translation model did not produce valid translated text.', 'INVALID_TRANSLATION_OUTPUT', 502);
      }

      const durationMs = Date.now() - startTime;

      // Telemetry recording
      try {
        AiUsageService.recordUsage({
          userId,
          model: config.gemini.model,
          source: 'translator',
          status: 'success',
          durationMs
        });
      } catch (logErr) {
        console.error('[Translation Usage] Telemetry recording error:', logErr.message);
      }

      return {
        text: cleanText,
        translatedText,
        sourceLanguage: src,
        targetLanguage: tgt,
        model: config.gemini.model,
        durationMs
      };
    } catch (err) {
      const durationMs = Date.now() - startTime;
      if (err instanceof TranslationError) {
        AiUsageService.recordUsage({
          userId,
          model: config.gemini.model,
          source: 'translator',
          status: 'error',
          errorCode: err.code,
          errorMessage: err.message,
          durationMs
        });
        throw err;
      }

      const errMsg = err?.message || '';
      const errStatus = err?.status || err?.statusCode;
      let mappedError;

      if (errStatus === 429 || errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.toLowerCase().includes('quota')) {
        mappedError = new TranslationError(
          'Gemini API quota exceeded for translation. Please wait a moment before trying again.',
          'QUOTA_EXCEEDED',
          429
        );
      } else if (errStatus === 400 || errStatus === 401 || errMsg.includes('API_KEY_INVALID')) {
        mappedError = new TranslationError(
          'Invalid Gemini API key configured.',
          'INVALID_API_KEY',
          401
        );
      } else {
        mappedError = new TranslationError(
          'Translation service failed. Please try again.',
          'TRANSLATION_FAILED',
          502,
          process.env.NODE_ENV !== 'production' ? { originalError: errMsg.substring(0, 150) } : null
        );
      }

      AiUsageService.recordUsage({
        userId,
        model: config.gemini.model,
        source: 'translator',
        status: 'error',
        errorCode: mappedError.code,
        errorMessage: mappedError.message,
        durationMs
      });

      throw mappedError;
    }
  }
}

module.exports = {
  TranslationService: new TranslationService(),
  TranslationError,
  SUPPORTED_LANGUAGES
};
