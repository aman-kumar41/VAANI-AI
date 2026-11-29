const { AiTaskAssistantService, AiTaskAssistantError } = require('../services/aiTaskAssistant.service');
const conversationService = require('../services/conversation.service');
const config = require('../config/env');

/**
 * Handle POST /api/tasks/ai/process
 * Accepts natural-language command in en | hi | gu, extracts intent, and returns either data or confirmation preview
 */
const processCommand = async (req, res, next) => {
  const abortController = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) {
      abortController.abort(new Error('CLIENT_DISCONNECTED'));
    }
  };
  res.on('close', onClose);

  try {
    const { message, language = 'en', conversationId } = req.body;
    const userId = req.user.id;

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'EMPTY_MESSAGE',
          message: 'Message cannot be empty'
        }
      });
    }

    const result = await AiTaskAssistantService.processTaskCommand({
      userId,
      message,
      language,
      abortSignal: abortController.signal
    });

    if (res.writableEnded) {
      return;
    }

    // Determine canonical conversation ID:
    // If conversationId is supplied and valid (not a transient conv_ prefix), reuse it;
    // otherwise use canonical daily thread: task_ai_${userId}_${date}
    const canonicalDailyId = `task_ai_${userId}_${new Date().toISOString().slice(0, 10)}`;
    const convId = (conversationId && typeof conversationId === 'string' && conversationId.trim() && !conversationId.startsWith('conv_'))
      ? conversationId.trim()
      : canonicalDailyId;

    // Record to persistent conversation history for user's thread
    try {
      conversationService.ensureConversation(convId, userId, language, 'AI Task Assistant');
      conversationService.addMessage({
        conversationId: convId,
        userId,
        role: 'user',
        content: message,
        language
      });
      conversationService.addMessage({
        conversationId: convId,
        userId,
        role: 'model',
        content: result.spokenMessage || 'Task command processed',
        language,
        model: config.gemini.model
      });
    } catch {
      // Safe ignore conversation persistence failure
    }

    return res.status(200).json({
      success: true,
      data: {
        ...result,
        conversationId: convId
      }
    });
  } catch (err) {
    if (res.writableEnded) {
      return;
    }
    if (abortController.signal.aborted || (err && err.code === 'CLIENT_CANCELLED')) {
      return res.status(499).json({
        success: false,
        error: {
          code: 'CLIENT_CANCELLED',
          message: 'Client closed the request before completion'
        }
      });
    }
    if (err instanceof AiTaskAssistantError) {
      return res.status(err.statusCode).json({
        success: false,
        error: {
          code: err.code,
          message: err.message
        }
      });
    }
    next(err);
  } finally {
    res.removeListener('close', onClose);
  }
};

/**
 * Handle POST /api/tasks/ai/confirm
 * Confirms or cancels a pending task action with single-use replay protection
 */
const confirmAction = async (req, res, next) => {
  try {
    const { actionId, confirmed } = req.body;
    const userId = req.user.id;

    if (!actionId) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_ACTION_ID',
          message: 'Action ID is required to confirm or cancel'
        }
      });
    }

    const result = await AiTaskAssistantService.executeConfirmedAction({
      actionId,
      userId,
      confirmed: confirmed === true || confirmed === 'true'
    });

    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (err) {
    if (err instanceof AiTaskAssistantError) {
      return res.status(err.statusCode).json({
        success: false,
        error: {
          code: err.code,
          message: err.message
        }
      });
    }
    next(err);
  }
};

module.exports = {
  processCommand,
  confirmAction
};
