const express = require('express');
const ttsController = require('../controllers/tts.controller');
const { requireAuth } = require('../middleware/auth');
const { ttsRateLimiter } = require('../middleware/ttsRateLimiter');

const router = express.Router();

/**
 * @route   POST /api/tts/synthesize
 * @desc    Synthesize speech using Google Cloud TTS (Gujarati gu-IN)
 *          Rate-limited to 15 req/min per authenticated user
 * @access  Private
 */
router.post('/synthesize', requireAuth, ttsRateLimiter, ttsController.synthesize);

/**
 * @route   GET /api/tts/status
 * @desc    Check Google Cloud TTS operational status and configuration
 * @access  Public (Not rate limited by ttsRateLimiter)
 */
router.get('/status', ttsController.getStatus);

module.exports = router;
