const express = require('express');
const aiController = require('../controllers/ai.controller');
const aiBriefingController = require('../controllers/aiBriefing.controller');
const translationController = require('../controllers/translation.controller');
const formExtractionController = require('../controllers/formExtraction.controller');
const validateAiChat = require('../middleware/validateAiChat');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

/**
 * @route   POST /api/ai/chat
 * @desc    Generate real Gemini AI response in en | hi | gu with user-isolated conversation context
 * @access  Private
 */
router.post('/chat', requireAuth, validateAiChat, aiController.chat);

/**
 * @route   POST /api/ai/translate
 * @desc    Translate Indic text between en, hi, and gu using Gemini
 * @access  Private
 */
router.post('/translate', requireAuth, translationController.translateText);

/**
 * @route   POST /api/ai/forms/extract
 * @desc    Extract structured form fields from natural language speech transcript
 * @access  Private
 */
router.post('/forms/extract', requireAuth, formExtractionController.extractFormFields);

/**
 * @route   POST /api/ai/briefing
 * @desc    Generate executive briefing, decisions, and action items from persisted conversation
 * @access  Private
 */
router.post('/briefing', requireAuth, aiBriefingController.generateBriefing);

/**
 * @route   GET /api/ai/status
 * @desc    Check Gemini configuration status and active model
 * @access  Public
 */
router.get('/status', aiController.getStatus);

/**
 * @route   GET /api/ai/usage/summary
 * @desc    Get user-isolated AI usage summary and quota metrics
 * @access  Private
 */
router.get('/usage/summary', requireAuth, aiController.getUsageSummary);

/**
 * @route   GET /api/ai/usage/history
 * @desc    Get user-isolated paginated AI usage records
 * @access  Private
 */
router.get('/usage/history', requireAuth, aiController.getUsageHistory);

/**
 * @route   GET /api/ai/usage/status
 * @desc    Get operational AI service state and quota status
 * @access  Private
 */
router.get('/usage/status', requireAuth, aiController.getUsageStatus);

/**
 * @route   DELETE /api/ai/context/:id
 * @desc    Reset conversation context for an active user session
 * @access  Private
 */
router.delete('/context/:id', requireAuth, aiController.clearContext);

module.exports = router;
