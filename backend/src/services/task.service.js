const { getDb } = require('../db/database');

const VALID_STATUSES = ['pending', 'in_progress', 'completed'];
const VALID_PRIORITIES = ['low', 'medium', 'high'];

class TaskError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'TaskError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

class TaskService {
  /**
   * Helper to format task row for API responses
   */
  _formatTask(row) {
    return {
      id: row.id,
      userId: row.user_id,
      title: row.title,
      description: row.description || '',
      status: row.status,
      priority: row.priority,
      dueAt: row.due_at || null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      completedAt: row.completed_at || null
    };
  }

  /**
   * Create a new task strictly associated with the authenticated user
   * @param {object} params
   * @param {string} params.userId
   * @param {string} params.title
   * @param {string} [params.description]
   * @param {string} [params.priority='medium']
   * @param {string} [params.status='pending']
   * @param {string} [params.dueAt]
   * @returns {object}
   */
  createTask({ userId, title, description, priority = 'medium', status = 'pending', dueAt = null }) {
    if (!userId) {
      throw new TaskError('User ID is required to create a task', 'UNAUTHORIZED', 401);
    }

    const cleanTitle = (title || '').trim();
    if (!cleanTitle) {
      throw new TaskError('Task title cannot be empty', 'EMPTY_TITLE', 400);
    }
    if (cleanTitle.length > 250) {
      throw new TaskError('Task title exceeds maximum limit of 250 characters', 'TITLE_TOO_LONG', 400);
    }

    const cleanPriority = (priority || 'medium').toLowerCase().trim();
    if (!VALID_PRIORITIES.includes(cleanPriority)) {
      throw new TaskError(`Invalid priority. Must be one of: ${VALID_PRIORITIES.join(', ')}`, 'INVALID_PRIORITY', 400);
    }

    const cleanStatus = (status || 'pending').toLowerCase().trim();
    if (!VALID_STATUSES.includes(cleanStatus)) {
      throw new TaskError(`Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}`, 'INVALID_STATUS', 400);
    }

    const taskId = `tsk_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();
    const completedAt = cleanStatus === 'completed' ? now : null;

    const db = getDb();
    const insertStmt = db.prepare(`
      INSERT INTO tasks (id, user_id, title, description, status, priority, due_at, created_at, updated_at, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertStmt.run(
      taskId,
      userId,
      cleanTitle,
      (description || '').trim() || null,
      cleanStatus,
      cleanPriority,
      dueAt || null,
      now,
      now,
      completedAt
    );

    return this.getTaskById(taskId, userId);
  }

  /**
   * List tasks strictly isolated to the authenticated user
   * @param {object} params
   * @param {string} params.userId
   * @param {string} [params.status]
   * @param {string} [params.priority]
   * @param {string} [params.search]
   * @param {number} [params.limit=100]
   * @returns {Array<object>}
   */
  getTasks({ userId, status, priority, search, limit = 100 } = {}) {
    if (!userId) {
      throw new TaskError('User ID is required', 'UNAUTHORIZED', 401);
    }

    const db = getDb();
    let query = 'SELECT * FROM tasks WHERE user_id = ?';
    const params = [userId];

    if (status && status.toLowerCase() !== 'all') {
      const cleanStatus = status.toLowerCase().trim();
      if (VALID_STATUSES.includes(cleanStatus)) {
        query += ' AND status = ?';
        params.push(cleanStatus);
      }
    }

    if (priority && priority.toLowerCase() !== 'all') {
      const cleanPriority = priority.toLowerCase().trim();
      if (VALID_PRIORITIES.includes(cleanPriority)) {
        query += ' AND priority = ?';
        params.push(cleanPriority);
      }
    }

    if (search && search.trim()) {
      query += ' AND (title LIKE ? OR description LIKE ?)';
      const term = `%${search.trim()}%`;
      params.push(term, term);
    }

    // Sort order: in_progress first, then pending, then completed, then updated_at descending
    query += `
      ORDER BY
        CASE status
          WHEN 'in_progress' THEN 1
          WHEN 'pending' THEN 2
          ELSE 3
        END ASC,
        updated_at DESC
      LIMIT ?
    `;
    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 200);
    params.push(parsedLimit);

    const rows = db.prepare(query).all(...params);
    return rows.map(r => this._formatTask(r));
  }

  /**
   * Compute live task statistics for the authenticated user only
   * @param {string} userId
   * @returns {{ total: number, pending: number, inProgress: number, completed: number, overdue: number, completionPercentage: number }}
   */
  getTaskStats(userId) {
    if (!userId) {
      throw new TaskError('User ID is required', 'UNAUTHORIZED', 401);
    }

    const db = getDb();
    const query = `
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE
          WHEN status != 'completed' AND due_at IS NOT NULL AND datetime(due_at) < datetime('now')
          THEN 1
          ELSE 0
        END) AS overdue
      FROM tasks
      WHERE user_id = ?
    `;

    const row = db.prepare(query).get(userId);
    const total = Number(row?.total || 0);
    const pending = Number(row?.pending || 0);
    const inProgress = Number(row?.in_progress || 0);
    const completed = Number(row?.completed || 0);
    const overdue = Number(row?.overdue || 0);
    const completionPercentage = total === 0 ? 0 : Math.round((completed / total) * 100);

    return {
      total,
      pending,
      inProgress,
      completed,
      overdue,
      completionPercentage
    };
  }

  /**
   * Retrieve a single task by ID strictly validating user ownership
   * @param {string} id
   * @param {string} userId
   * @returns {object|null}
   */
  getTaskById(id, userId) {
    if (!id || !userId) return null;
    const db = getDb();
    const row = db.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?').get(id, userId);
    return row ? this._formatTask(row) : null;
  }

  /**
   * Update task fields verifying authenticated user ownership
   * @param {string} id
   * @param {string} userId
   * @param {object} updates
   * @returns {object|null}
   */
  updateTask(id, userId, updates = {}) {
    if (!id || !userId) return null;

    const existing = this.getTaskById(id, userId);
    if (!existing) {
      return null;
    }

    const fieldsToUpdate = [];
    const params = [];
    const now = new Date().toISOString();

    if (updates.title !== undefined) {
      const cleanTitle = updates.title.trim();
      if (!cleanTitle) {
        throw new TaskError('Task title cannot be empty', 'EMPTY_TITLE', 400);
      }
      if (cleanTitle.length > 250) {
        throw new TaskError('Task title exceeds maximum limit of 250 characters', 'TITLE_TOO_LONG', 400);
      }
      fieldsToUpdate.push('title = ?');
      params.push(cleanTitle);
    }

    if (updates.description !== undefined) {
      fieldsToUpdate.push('description = ?');
      params.push(updates.description ? updates.description.trim() : null);
    }

    if (updates.status !== undefined) {
      const cleanStatus = updates.status.toLowerCase().trim();
      if (!VALID_STATUSES.includes(cleanStatus)) {
        throw new TaskError(`Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}`, 'INVALID_STATUS', 400);
      }
      fieldsToUpdate.push('status = ?');
      params.push(cleanStatus);

      // Handle completed_at timestamp
      if (cleanStatus === 'completed' && existing.status !== 'completed') {
        fieldsToUpdate.push('completed_at = ?');
        params.push(now);
      } else if (cleanStatus !== 'completed' && existing.status === 'completed') {
        fieldsToUpdate.push('completed_at = ?');
        params.push(null);
      }
    }

    if (updates.priority !== undefined) {
      const cleanPriority = updates.priority.toLowerCase().trim();
      if (!VALID_PRIORITIES.includes(cleanPriority)) {
        throw new TaskError(`Invalid priority. Must be one of: ${VALID_PRIORITIES.join(', ')}`, 'INVALID_PRIORITY', 400);
      }
      fieldsToUpdate.push('priority = ?');
      params.push(cleanPriority);
    }

    if (updates.dueAt !== undefined) {
      fieldsToUpdate.push('due_at = ?');
      params.push(updates.dueAt || null);
    }

    if (fieldsToUpdate.length === 0) {
      return existing;
    }

    fieldsToUpdate.push('updated_at = ?');
    params.push(now);

    params.push(id, userId);

    const db = getDb();
    const query = `UPDATE tasks SET ${fieldsToUpdate.join(', ')} WHERE id = ? AND user_id = ?`;
    db.prepare(query).run(...params);

    return this.getTaskById(id, userId);
  }

  /**
   * Delete task strictly verifying authenticated user ownership
   * @param {string} id
   * @param {string} userId
   * @returns {boolean}
   */
  deleteTask(id, userId) {
    if (!id || !userId) return false;
    const db = getDb();
    const stmt = db.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?');
    const result = stmt.run(id, userId);
    return result.changes > 0;
  }
}

module.exports = {
  TaskService: new TaskService(),
  TaskError,
  VALID_STATUSES,
  VALID_PRIORITIES
};
