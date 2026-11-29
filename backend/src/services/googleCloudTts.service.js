const textToSpeech = require('@google-cloud/text-to-speech');
const config = require('../config/env');

/**
 * Custom error class for Text-to-Speech operations
 */
class TtsError extends Error {
  constructor(message, code, statusCode = 500, details = null) {
    super(message);
    this.name = 'TtsError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

class GoogleCloudTtsService {
  constructor(clientInstance = null) {
    this.client = clientInstance;
    this.defaultVoice = config.googleCloudTts.voice || 'gu-IN-Standard-A';
    this.allowedVoices = config.googleCloudTts.allowedVoices || ['gu-IN-Standard-A', 'gu-IN-Wavenet-A'];
    this.languageCode = config.googleCloudTts.languageCode || 'gu-IN';
    this.maxTextLength = config.googleCloudTts.maxTextLength || 1000;
  }

  /**
   * Lazily initializes or returns the TextToSpeechClient instance
   * Supports dependency injection for testing.
   */
  getClient() {
    if (this.client) {
      return this.client;
    }
    try {
      this.client = new textToSpeech.TextToSpeechClient();
      return this.client;
    } catch (err) {
      throw new TtsError(
        'Failed to initialize Google Cloud Text-to-Speech client. Ensure Application Default Credentials (ADC) are configured.',
        'TTS_CLIENT_INIT_FAILED',
        500,
        process.env.NODE_ENV === 'production' ? null : err.message
      );
    }
  }

  /**
   * Validates synthesis input parameters
   * @param {string} text
   * @param {string} language
   */
  validateInput(text, language) {
    if (!text || typeof text !== 'string' || text.trim() === '') {
      throw new TtsError('Text parameter is required and cannot be empty.', 'INVALID_INPUT', 400);
    }

    const trimmedText = text.trim();
    if (trimmedText.length > this.maxTextLength) {
      throw new TtsError(
        `Text length (${trimmedText.length} characters) exceeds the maximum allowed length of ${this.maxTextLength} characters.`,
        'TEXT_TOO_LONG',
        400
      );
    }

    // Strictly validate language - Cloud TTS in Phase 10 is dedicated to Gujarati
    const normalizedLang = (language || '').toLowerCase().trim();
    if (normalizedLang !== 'gu' && normalizedLang !== 'gu-in') {
      throw new TtsError(
        'Cloud TTS is currently configured exclusively for Gujarati (gu / gu-IN). English and Hindi use browser-native speech synthesis.',
        'UNSUPPORTED_LANGUAGE',
        400
      );
    }

    return trimmedText;
  }

  /**
   * Synthesizes speech for Gujarati text
   * @param {string} text - Gujarati text to speak
   * @param {string} [language='gu-IN'] - Target language
   * @param {Object} [options={}] - Optional overrides for timeout or voice
   * @returns {Promise<{ audioContent: string, contentType: string, language: string, voice: string }>}
   */
  async synthesizeGujarati(text, language = 'gu-IN', options = {}) {
    if (!config.googleCloudTts.enabled) {
      throw new TtsError(
        'Google Cloud Text-to-Speech is currently disabled. Set GOOGLE_CLOUD_TTS_ENABLED=true with valid Google Cloud credentials to enable.',
        'TTS_PROVIDER_DISABLED',
        503
      );
    }

    const validText = this.validateInput(text, language);
    const client = this.getClient();

    let voiceName = this.defaultVoice;
    if (options.voice) {
      if (typeof options.voice === 'string' && this.allowedVoices.includes(options.voice)) {
        voiceName = options.voice;
      } else {
        throw new TtsError(
          `Unsupported voice '${options.voice}'. Allowed Gujarati voices are: ${this.allowedVoices.join(', ')}.`,
          'UNSUPPORTED_VOICE',
          400
        );
      }
    }

    const request = {
      input: { text: validText },
      voice: {
        languageCode: this.languageCode,
        name: voiceName
      },
      audioConfig: {
        audioEncoding: 'MP3'
      }
    };

    const timeoutMs = options.timeoutMs || 10000;

    try {
      const callPromise = client.synthesizeSpeech(request);
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Google Cloud TTS request timed out')), timeoutMs);
      });

      const [response] = await Promise.race([callPromise, timeoutPromise]);

      if (!response || !response.audioContent) {
        throw new TtsError(
          'Google Cloud TTS returned an empty audio response.',
          'TTS_EMPTY_RESPONSE',
          502
        );
      }

      // audioContent can be a Buffer or Uint8Array, convert to base64 string
      const audioBase64 = Buffer.isBuffer(response.audioContent)
        ? response.audioContent.toString('base64')
        : Buffer.from(response.audioContent).toString('base64');

      return {
        audioContent: audioBase64,
        contentType: 'audio/mp3',
        language: this.languageCode,
        voice: voiceName
      };
    } catch (err) {
      if (err instanceof TtsError) {
        throw err;
      }

      // Handle timeout
      if (err.message && err.message.includes('timed out')) {
        throw new TtsError('Google Cloud TTS request timed out.', 'TTS_TIMEOUT', 504);
      }

      // Handle gRPC / Google Cloud API status codes if present
      const statusCode = err.code === 7 ? 403 // PERMISSION_DENIED
        : err.code === 8 ? 429 // RESOURCE_EXHAUSTED / QUOTA
        : err.code === 5 ? 404 // NOT_FOUND
        : err.code === 14 ? 503 // UNAVAILABLE
        : 502; // General Bad Gateway for upstream failure

      const normalizedCode = err.code === 8 ? 'TTS_QUOTA_EXCEEDED'
        : err.code === 7 ? 'TTS_AUTH_FAILED'
        : 'TTS_PROVIDER_ERROR';

      // Never expose internal stack or secrets in error message
      throw new TtsError(
        'Google Cloud TTS failed to synthesize audio.',
        normalizedCode,
        statusCode,
        process.env.NODE_ENV === 'production' ? null : (err.message || 'Unknown upstream error')
      );
    }
  }

  /**
   * Returns current configuration and operational status (safe for clients)
   */
  getStatus() {
    return {
      enabled: config.googleCloudTts.enabled,
      languageCode: this.languageCode,
      voice: this.defaultVoice,
      allowedVoices: this.allowedVoices,
      maxTextLength: this.maxTextLength,
      rateLimitMax: config.googleCloudTts.rateLimitMax
    };
  }
}

module.exports = {
  GoogleCloudTtsService,
  googleCloudTtsService: new GoogleCloudTtsService(),
  TtsError
};
