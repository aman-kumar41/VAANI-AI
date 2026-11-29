const express = require('express');
const {
  createTask,
  getTasks,
  getTaskStats,
  getTaskById,
  updateTask,
  deleteTask
} = require('../controllers/task.controller');
const {
  processCommand,
  confirmAction
} = require('../controllers/aiTaskAssistant.controller');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// Enforce authentication on all task routes
router.use(requireAuth);

/**
 * @route   POST /api/tasks/ai/process
 * @desc    Natural language AI task command parser and intent execution
 * @access  Private
 */
router.post('/ai/process', processCommand);

/**
 * @route   POST /api/tasks/ai/confirm
 * @desc    Confirm or cancel pending AI task action with replay protection
 * @access  Private
 */
router.post('/ai/confirm', confirmAction);

/**
 * @route   GET /api/tasks
 * @desc    Get logged-in user's tasks with status/priority/search filters
 * @access  Private
 */
router.get('/', getTasks);

/**
 * @route   GET /api/tasks/stats
 * @desc    Get dynamic task statistics for the logged-in user
 * @access  Private
 */
router.get('/stats', getTaskStats);

/**
 * @route   GET /api/tasks/:id
 * @desc    Get single task details verifying user ownership
 * @access  Private
 */
router.get('/:id', getTaskById);

/**
 * @route   POST /api/tasks
 * @desc    Create a new task for the logged-in user
 * @access  Private
 */
router.post('/', createTask);

/**
 * @route   PATCH /api/tasks/:id
 * @desc    Update task fields (status, priority, title, description, dueAt)
 * @access  Private
 */
router.patch('/:id', updateTask);

/**
 * @route   DELETE /api/tasks/:id
 * @desc    Delete task verifying user ownership
 * @access  Private
 */
router.delete('/:id', deleteTask);

module.exports = router;
