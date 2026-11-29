const { TaskService, TaskError } = require('../services/task.service');

/**
 * POST /api/tasks
 * Create a new task for the authenticated user
 */
const createTask = (req, res, next) => {
  try {
    const userId = req.user.id;
    const { title, description, priority, status, dueAt } = req.body;

    const task = TaskService.createTask({
      userId,
      title,
      description,
      priority,
      status,
      dueAt
    });

    console.log(`[Task Created] ID: ${task.id} | User: ${userId} | Title: "${task.title.substring(0, 30)}"`);

    return res.status(201).json({
      success: true,
      message: 'Task created successfully',
      data: task
    });
  } catch (err) {
    if (err instanceof TaskError) {
      return res.status(err.statusCode).json({
        success: false,
        error: {
          message: err.message,
          code: err.code
        }
      });
    }
    next(err);
  }
};

/**
 * GET /api/tasks
 * Retrieve tasks for the authenticated user with optional status, priority, and search filters
 */
const getTasks = (req, res, next) => {
  try {
    const userId = req.user.id;
    const { status, priority, search, limit } = req.query;

    const tasks = TaskService.getTasks({
      userId,
      status,
      priority,
      search,
      limit: parseInt(limit, 10) || 100
    });

    return res.status(200).json({
      success: true,
      count: tasks.length,
      data: tasks
    });
  } catch (err) {
    if (err instanceof TaskError) {
      return res.status(err.statusCode).json({
        success: false,
        error: {
          message: err.message,
          code: err.code
        }
      });
    }
    next(err);
  }
};

/**
 * GET /api/tasks/stats
 * Retrieve dynamic task summary counts (total, pending, in_progress, completed) for current user
 */
const getTaskStats = (req, res, next) => {
  try {
    const userId = req.user.id;
    const stats = TaskService.getTaskStats(userId);

    return res.status(200).json({
      success: true,
      data: stats
    });
  } catch (err) {
    if (err instanceof TaskError) {
      return res.status(err.statusCode).json({
        success: false,
        error: {
          message: err.message,
          code: err.code
        }
      });
    }
    next(err);
  }
};

/**
 * GET /api/tasks/:id
 * Retrieve a single task by ID verifying user ownership
 */
const getTaskById = (req, res, next) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;

    const task = TaskService.getTaskById(id, userId);
    if (!task) {
      return res.status(404).json({
        success: false,
        error: {
          message: `Task with ID '${id}' was not found`,
          code: 'TASK_NOT_FOUND'
        }
      });
    }

    return res.status(200).json({
      success: true,
      data: task
    });
  } catch (err) {
    if (err instanceof TaskError) {
      return res.status(err.statusCode).json({
        success: false,
        error: {
          message: err.message,
          code: err.code
        }
      });
    }
    next(err);
  }
};

/**
 * PATCH /api/tasks/:id
 * Update task attributes verifying user ownership
 */
const updateTask = (req, res, next) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;
    const { title, description, status, priority, dueAt } = req.body;

    const updated = TaskService.updateTask(id, userId, {
      title,
      description,
      status,
      priority,
      dueAt
    });

    if (!updated) {
      return res.status(404).json({
        success: false,
        error: {
          message: `Task with ID '${id}' was not found`,
          code: 'TASK_NOT_FOUND'
        }
      });
    }

    console.log(`[Task Updated] ID: ${id} | User: ${userId} | Status: ${updated.status}`);

    return res.status(200).json({
      success: true,
      message: 'Task updated successfully',
      data: updated
    });
  } catch (err) {
    if (err instanceof TaskError) {
      return res.status(err.statusCode).json({
        success: false,
        error: {
          message: err.message,
          code: err.code
        }
      });
    }
    next(err);
  }
};

/**
 * DELETE /api/tasks/:id
 * Delete a task verifying user ownership
 */
const deleteTask = (req, res, next) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;

    const deleted = TaskService.deleteTask(id, userId);
    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: {
          message: `Task with ID '${id}' was not found`,
          code: 'TASK_NOT_FOUND'
        }
      });
    }

    console.log(`[Task Deleted] ID: ${id} | User: ${userId}`);

    return res.status(200).json({
      success: true,
      message: 'Task deleted successfully',
      data: { id }
    });
  } catch (err) {
    if (err instanceof TaskError) {
      return res.status(err.statusCode).json({
        success: false,
        error: {
          message: err.message,
          code: err.code
        }
      });
    }
    next(err);
  }
};

module.exports = {
  createTask,
  getTasks,
  getTaskStats,
  getTaskById,
  updateTask,
  deleteTask
};
