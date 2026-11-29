const conversationService = require('../services/conversation.service');

/**
 * Generate simulated assistant response based on language for the fallback/demo conversation route
 */
const generateSimulatedResponse = (language, message) => {
  const truncated = message.length > 60 ? `${message.substring(0, 57)}...` : message;

  switch (language) {
    case 'hi':
      return `[वाणी एआई बैकएंड - हिंदी]: आपका संदेश प्राप्त हुआ ("${truncated}")। यह बैकएंड का इन-मेमोरी टेस्ट रिस्पांस है (वास्तविक एआई अभी कनेक्टेड नहीं है)।`;
    case 'gu':
      return `[વાણી એઆઈ બેકએન્ડ - ગુજરાતી]: આપનો સંદેશ મળ્યો ("${truncated}"). આ બેકએન્ડનો ઇન-મેમરી ટેસ્ટ જવાબ છે (વાસ્તવિક એઆઈ હજુ જોડાયેલ નથી).`;
    case 'en':
    default:
      return `[Vaani AI Backend - English]: Received message ("${truncated}"). In-memory backend response generated (AI inference not connected yet).`;
  }
};

/**
 * POST /api/conversations
 * Creates a new conversation associated with authenticated user.
 */
const createConversation = (req, res, next) => {
  try {
    const { language, message, title } = req.validatedConversation || req.body;
    const userId = req.user.id;

    const simulatedReply = generateSimulatedResponse(language, message);

    const conversationItem = conversationService.createConversation({
      userId,
      title,
      language,
      message,
      response: simulatedReply
    });

    console.log(`[Conversation Created] ID: ${conversationItem.id} | User: ${userId} | Lang: ${language} | Length: ${message.length} chars | Storage: SQLite`);

    return res.status(201).json({
      success: true,
      data: conversationItem,
      message: 'Conversation stored successfully'
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/conversations
 * Retrieves list of conversations strictly for the authenticated user.
 */
const getConversations = (req, res, next) => {
  try {
    const { language, limit } = req.query;
    const userId = req.user.id;

    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100);
    const result = conversationService.listConversations({
      userId,
      language,
      limit: parsedLimit
    });

    return res.status(200).json({
      success: true,
      count: result.data.length,
      total: result.total,
      data: result.data,
      meta: {
        storage: 'sqlite',
        appliedFilter: language ? language.toLowerCase().trim() : 'ALL',
        limit: parsedLimit
      }
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/conversations/:id
 * Retrieves single conversation by ID verifying authenticated user ownership.
 */
const getConversationById = (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const conversation = conversationService.getConversationById(id, userId);

    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: {
          message: `Conversation with ID '${id}' was not found`,
          code: 'CONVERSATION_NOT_FOUND'
        }
      });
    }

    return res.status(200).json({
      success: true,
      data: conversation
    });
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/conversations/:id
 * Deletes a conversation strictly verifying authenticated user ownership.
 */
const deleteConversation = (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const deleted = conversationService.deleteConversation(id, userId);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: {
          message: `Conversation with ID '${id}' was not found`,
          code: 'CONVERSATION_NOT_FOUND'
        }
      });
    }

    console.log(`[Conversation Deleted] ID: ${id} | User: ${userId}`);

    return res.status(200).json({
      success: true,
      message: 'Conversation deleted successfully',
      data: { id }
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createConversation,
  getConversations,
  getConversationById,
  deleteConversation
};
