const conversationService = require('../services/conversation.service');
const { AiBriefingService, AiBriefingError } = require('../services/aiBriefing.service');

const SUPPORTED_LANGUAGES = ['en', 'hi', 'gu'];
const MAX_TURNS_FOR_BRIEFING = 60; // Reasonable safety window to prevent oversized token payloads

/**
 * Handle POST /api/ai/briefing
 * Generates an executive briefing from persisted conversation history
 */
const generateBriefing = async (req, res, next) => {
  try {
    // 1. Read userId exclusively from authenticated request context
    const userId = req.user && req.user.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Authentication required. Please log in to generate an AI briefing.',
          code: 'UNAUTHORIZED'
        }
      });
    }

    const { conversationId, language } = req.body || {};

    let cleanConversationId = (conversationId && typeof conversationId === 'string') ? conversationId.trim() : null;

    // 2. Fetch conversation history server-side with strict user ownership validation
    let conversation = cleanConversationId ? conversationService.getConversationById(cleanConversationId, userId) : null;

    // Fallback: If conversationId is not provided, or if the provided ID was a transient unpersisted ID (starts with conv_) that was not found,
    // look up the user's active persistent daily session (task_ai_${userId}_${date}) or most recent conversation:
    if (!conversation) {
      if (!cleanConversationId || cleanConversationId.startsWith('conv_')) {
        const dailyConvId = `task_ai_${userId}_${new Date().toISOString().slice(0, 10)}`;
        const dailyConv = conversationService.getConversationById(dailyConvId, userId);
        if (dailyConv) {
          conversation = dailyConv;
          cleanConversationId = dailyConvId;
        } else {
          const recent = conversationService.listConversations({ userId, limit: 1 });
          if (recent.data && recent.data.length > 0) {
            const fallbackConv = conversationService.getConversationById(recent.data[0].id, userId);
            if (fallbackConv) {
              conversation = fallbackConv;
              cleanConversationId = recent.data[0].id;
            }
          }
        }
      }
    }

    // Validate conversationId presence and format
    if (!cleanConversationId) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'conversationId is required and must be a valid string.',
          code: 'MISSING_CONVERSATION_ID'
        }
      });
    }

    if (cleanConversationId.length > 150) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'conversationId exceeds maximum allowed length of 150 characters.',
          code: 'INVALID_CONVERSATION_ID'
        }
      });
    }

    // 3. Validate language if provided
    let targetLanguage = 'en';
    if (language !== undefined && language !== null) {
      if (typeof language !== 'string' || !SUPPORTED_LANGUAGES.includes(language.toLowerCase().trim())) {
        return res.status(400).json({
          success: false,
          error: {
            message: `Invalid language '${language}'. Supported languages are: ${SUPPORTED_LANGUAGES.join(', ')}.`,
            code: 'INVALID_LANGUAGE'
          }
        });
      }
      targetLanguage = language.toLowerCase().trim();
    }

    // 4. Validate conversation existence
    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Conversation not found or you do not have permission to access it.',
          code: 'CONVERSATION_NOT_FOUND'
        }
      });
    }

    // If client did not specify language, default to the conversation's stored language if valid
    if (!language && conversation.language && SUPPORTED_LANGUAGES.includes(conversation.language)) {
      targetLanguage = conversation.language;
    }

    // 5. Require sufficient meaningful conversation content
    const messages = Array.isArray(conversation.messages) ? conversation.messages : [];
    const validMessages = messages.filter(m => m && typeof m.content === 'string' && m.content.trim().length > 0);

    if (validMessages.length < 2) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Conversation contains insufficient message history for generating a briefing. At least 2 turns are required.',
          code: 'INSUFFICIENT_CONVERSATION_HISTORY'
        }
      });
    }

    // 6. Bound history payload to the most recent window to prevent token overflow
    const boundedMessages = validMessages.slice(-MAX_TURNS_FOR_BRIEFING);

    // 7. Call existing AiBriefingService
    const result = await AiBriefingService.generateBriefing({
      userId,
      messages: boundedMessages,
      language: targetLanguage
    });

    // 8. Return structured summary, decisions and proposed action items
    return res.status(200).json({
      success: true,
      data: {
        conversationId: cleanConversationId,
        language: result.language,
        summary: result.summary,
        key_decisions: result.key_decisions || [],
        action_items: result.action_items || []
      }
    });

  } catch (err) {
    if (err instanceof AiBriefingError) {
      return res.status(err.statusCode || 500).json({
        success: false,
        error: {
          message: err.message,
          code: err.code || 'AI_BRIEFING_ERROR'
        }
      });
    }

    // Generic error fallback without exposing internal stack trace or credentials
    console.error('[AI Briefing Controller Error]:', err.message);
    return res.status(500).json({
      success: false,
      error: {
        message: 'An internal error occurred while processing the conversation briefing.',
        code: 'INTERNAL_SERVER_ERROR'
      }
    });
  }
};

module.exports = {
  generateBriefing
};
