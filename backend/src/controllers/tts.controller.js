const { googleCloudTtsService, TtsError } = require('../services/googleCloudTts.service');

/**
 * Handle POST /api/tts/synthesize
 * Synthesizes Gujarati speech into MP3 audio via Google Cloud TTS
 */
const synthesize = async (req, res, next) => {
  try {
    const { text, language, voice } = req.body || {};

    if (!text || typeof text !== 'string' || text.trim() === '') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Text parameter is required and cannot be empty.'
        }
      });
    }

    const targetLang = (language || 'gu-IN').toLowerCase().trim();
    if (targetLang !== 'gu' && targetLang !== 'gu-in') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'UNSUPPORTED_LANGUAGE',
          message: 'Cloud TTS is configured exclusively for Gujarati (gu / gu-IN). English and Hindi use browser-native speech synthesis.'
        }
      });
    }

    // Voice whitelist validation
    let selectedVoice = undefined;
    if (voice !== undefined && voice !== null && voice !== '') {
      if (typeof voice !== 'string' || !googleCloudTtsService.allowedVoices.includes(voice)) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'UNSUPPORTED_VOICE',
            message: `Unsupported voice '${voice}'. Allowed Gujarati voices are: ${googleCloudTtsService.allowedVoices.join(', ')}.`
          }
        });
      }
      selectedVoice = voice;
    }

    const result = await googleCloudTtsService.synthesizeGujarati(text, targetLang, { voice: selectedVoice });

    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (err) {
    if (err instanceof TtsError) {
      return res.status(err.statusCode || 500).json({
        success: false,
        error: {
          code: err.code,
          message: err.message,
          ...(process.env.NODE_ENV !== 'production' && err.details ? { details: err.details } : {})
        }
      });
    }
    next(err);
  }
};

/**
 * Handle GET /api/tts/status
 * Public status endpoint showing TTS availability and configuration
 */
const getStatus = (_req, res) => {
  const status = googleCloudTtsService.getStatus();
  return res.status(200).json({
    success: true,
    data: status
  });
};

module.exports = {
  synthesize,
  getStatus
};
