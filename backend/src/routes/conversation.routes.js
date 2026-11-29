const express = require('express');
const {
  createConversation,
  getConversations,
  getConversationById,
  deleteConversation
} = require('../controllers/conversation.controller');
const { validateConversation } = require('../middleware/validateConversation');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// Enforce authentication on all conversation routes
router.use(requireAuth);

/**
 * @route   GET /api/conversations
 * @desc    List authenticated user's conversations
 * @access  Private
 */
router.get('/', getConversations);

/**
 * @route   GET /api/conversations/:id
 * @desc    Retrieve conversation details verifying user ownership
 * @access  Private
 */
router.get('/:id', getConversationById);

/**
 * @route   POST /api/conversations
 * @desc    Create a conversation bound to authenticated user
 * @access  Private
 */
router.post('/', validateConversation, createConversation);

/**
 * @route   DELETE /api/conversations/:id
 * @desc    Delete a conversation verifying user ownership
 * @access  Private
 */
router.delete('/:id', deleteConversation);

module.exports = router;
