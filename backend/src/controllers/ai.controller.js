const geminiService = require('../services/gemini.service');
const contextService = require('../services/context.service');
const conversationService = require('../services/conversation.service');
const { AiUsageService } = require('../services/aiUsage.service');
const config = require('../config/env');

/**
 * Handle POST /api/ai/chat
 */
const chat = async (req, res, next) => {
  try {
    const { language, message, conversationId } = req.sanitized;
    const userId = req.user.id;

    // Use user-isolated conversation session key so user histories never mix
    const userIsolatedConvId = conversationId
      ? (conversationId.startsWith(userId) ? conversationId : `${userId}_${conversationId}`)
      : `conv_${userId}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    const result = await geminiService.generateReply({
      language,
      message,
      conversationId: userIsolatedConvId,
      userId
    });

    // Persist conversation and messages to SQLite database strictly bound to authenticated user
    try {
      const activeConvId = result.conversationId;
      conversationService.ensureConversation(activeConvId, userId, language, message.substring(0, 45));
      conversationService.addMessage({
        conversationId: activeConvId,
        userId,
        role: 'user',
        content: message,
        language
      });
      conversationService.addMessage({
        conversationId: activeConvId,
        userId,
        role: 'model',
        content: result.reply,
        language,
        model: result.model
      });
    } catch (dbErr) {
      console.error('[Database Error] Failed to persist AI chat turns:', dbErr.message);
    }

    return res.status(200).json({
      success: true,
      data: {
        reply: result.reply,
        language: result.language,
        conversationId: result.conversationId,
        model: result.model
      }
    });
  } catch (err) {
    if (err.name === 'GeminiError') {
      return res.status(err.statusCode || 500).json({
        success: false,
        error: {
          message: err.message,
          code: err.code || 'AI_SERVICE_ERROR',
          details: err.details || undefined
        }
      });
    }
    next(err);
  }
};

/**
 * Handle GET /api/ai/status
 * Returns public configuration status without revealing secrets
 */
const getStatus = (_req, res) => {
  res.status(200).json({
    success: true,
    data: {
      provider: 'Google Gemini',
      configured: geminiService.isConfigured(),
      model: geminiService.getModel(),
      supportedLanguages: config.supportedLanguages,
      activeContextCount: contextService.getActiveCount(),
      demoModeNotice: 'Demo environment: external phone calls and real-world bookings are simulated.'
    }
  });
};

/**
 * Handle DELETE /api/ai/context/:id
 * Clears in-memory context for a specific conversationId
 */
const clearContext = (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;
  const userIsolatedConvId = id.startsWith(userId) ? id : `${userId}_${id}`;

  const cleared = contextService.clearConversation(userIsolatedConvId) || contextService.clearConversation(id);

  res.status(200).json({
    success: true,
    data: {
      conversationId: id,
      cleared
    }
  });
};

/**
 * Handle GET /api/ai/usage/summary
 * Returns aggregated usage statistics and current status for authenticated user
 */
const getUsageSummary = (req, res, next) => {
  try {
    const userId = req.user.id;
    const summary = AiUsageService.getUsageSummary({ userId });
    return res.status(200).json({
      success: true,
      data: summary
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Handle GET /api/ai/usage/history
 * Returns paginated usage history isolated strictly to authenticated user
 */
const getUsageHistory = (req, res, next) => {
  try {
    const userId = req.user.id;
    const { page, limit, status, startDate, endDate } = req.query;

    const history = AiUsageService.getUsageHistory({
      userId,
      page: parseInt(page, 10) || 1,
      limit: parseInt(limit, 10) || 20,
      status: status || 'all',
      startDate: startDate || null,
      endDate: endDate || null
    });

    return res.status(200).json({
      success: true,
      data: history
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Handle GET /api/ai/usage/status
 * Returns operational status and quota detection
 */
const getUsageStatus = (_req, res, next) => {
  try {
    const statusInfo = AiUsageService.getServiceStatus();
    return res.status(200).json({
      success: true,
      data: statusInfo
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  chat,
  getStatus,
  clearContext,
  getUsageSummary,
  getUsageHistory,
  getUsageStatus
};
