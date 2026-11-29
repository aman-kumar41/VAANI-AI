const { getDb, DEMO_USER } = require('../db/database');

/**
 * Service to manage persistent conversations and messages in SQLite with user-level isolation
 */
class ConversationService {
  /**
   * List conversations isolated strictly to the authenticated user
   * @param {object} params
   * @param {string} params.userId - Authenticated user ID
   * @param {string} [params.language] - Optional language filter
   * @param {number} [params.limit=50] - Result limit
   * @returns {{ data: Array, total: number }}
   */
  listConversations({ userId, language, limit = 50 } = {}) {
    const db = getDb();
    const targetUserId = userId || DEMO_USER.id;

    let query = `
      SELECT c.*,
        (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS msg_count,
        (SELECT content FROM messages m WHERE m.conversation_id = c.id AND m.role = 'user' ORDER BY m.created_at ASC LIMIT 1) AS first_user_msg,
        (SELECT content FROM messages m WHERE m.conversation_id = c.id AND m.role IN ('model', 'assistant') ORDER BY m.created_at ASC LIMIT 1) AS first_model_msg
      FROM conversations c
      WHERE c.user_id = ?
    `;
    const params = [targetUserId];

    if (language && language.toUpperCase() !== 'ALL') {
      query += ' AND c.language = ?';
      params.push(language.toLowerCase().trim());
    }

    query += ' ORDER BY c.updated_at DESC LIMIT ?';
    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100);
    params.push(parsedLimit);

    const stmt = db.prepare(query);
    const rows = stmt.all(...params);

    const totalCountStmt = db.prepare('SELECT COUNT(*) AS total FROM conversations WHERE user_id = ?');
    const totalResult = totalCountStmt.get(targetUserId);

    const formatted = rows.map(r => ({
      id: r.id,
      title: r.title,
      language: r.language,
      message: r.first_user_msg || r.title,
      response: r.first_model_msg || '',
      messageCount: Number(r.msg_count || 0),
      createdAt: r.created_at,
      updatedAt: r.updated_at
    }));

    return {
      data: formatted,
      total: totalResult ? totalResult.total : 0
    };
  }

  /**
   * Get single conversation by ID with all messages (validating user ownership)
   * @param {string} id
   * @param {string} userId
   * @returns {object|null}
   */
  getConversationById(id, userId) {
    if (!id) return null;
    const db = getDb();
    const targetUserId = userId || DEMO_USER.id;

    const convStmt = db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?');
    const conv = convStmt.get(id, targetUserId);

    if (!conv) {
      return null;
    }

    const msgsStmt = db.prepare(`
      SELECT id, role, content, language, model, created_at
      FROM messages
      WHERE conversation_id = ?
      ORDER BY created_at ASC
    `);
    const messages = msgsStmt.all(id).map(m => ({
      id: m.id,
      role: m.role,
      content: m.content,
      language: m.language,
      model: m.model,
      createdAt: m.created_at
    }));

    return {
      id: conv.id,
      title: conv.title,
      language: conv.language,
      createdAt: conv.created_at,
      updatedAt: conv.updated_at,
      messages
    };
  }

  /**
   * Create a new conversation associated with an authenticated user
   * @param {object} params
   * @param {string} [params.id]
   * @param {string} params.userId
   * @param {string} [params.title]
   * @param {string} params.language
   * @param {string} [params.message]
   * @param {string} [params.response]
   * @returns {object}
   */
  createConversation({ id, userId, title, language = 'en', message, response } = {}) {
    const db = getDb();
    const targetUserId = userId || DEMO_USER.id;

    const convId = id || `conv_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const now = new Date().toISOString();

    let computedTitle = title;
    if (!computedTitle) {
      if (message) {
        computedTitle = message.length > 50 ? `${message.substring(0, 47)}...` : message;
      } else {
        computedTitle = language === 'hi' ? 'नई बातचीत' : language === 'gu' ? 'નવી વાતચીત' : 'New Conversation';
      }
    }

    const insertConv = db.prepare(`
      INSERT INTO conversations (id, user_id, title, language, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertConv.run(convId, targetUserId, computedTitle, language, now, now);

    const insertMsg = db.prepare(`
      INSERT INTO messages (id, conversation_id, role, content, language, model, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    if (message) {
      const msgId = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}_u`;
      insertMsg.run(msgId, convId, 'user', message, language, null, now);
    }

    if (response) {
      const msgId = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}_m`;
      insertMsg.run(msgId, convId, 'model', response, language, 'simulated', now);
    }

    return {
      id: convId,
      title: computedTitle,
      language,
      message: message || computedTitle,
      response: response || '',
      createdAt: now,
      updatedAt: now
    };
  }

  /**
   * Ensure a conversation exists for a user, or create it if not.
   * If existing conversation belongs to another user, throws ownership error.
   * @param {string} conversationId
   * @param {string} userId
   * @param {string} language
   * @param {string} [initialTitle]
   */
  ensureConversation(conversationId, userId, language = 'en', initialTitle = null) {
    const db = getDb();
    const targetUserId = userId || DEMO_USER.id;

    const existing = db.prepare('SELECT id, user_id FROM conversations WHERE id = ?').get(conversationId);
    if (existing) {
      if (existing.user_id !== targetUserId) {
        throw new Error('Access denied: Conversation belongs to a different user');
      }
      return existing;
    }

    const now = new Date().toISOString();
    const title = initialTitle || (language === 'hi' ? 'वॉइस सत्र' : language === 'gu' ? 'વોઇસ સત્ર' : 'Voice Session');

    db.prepare(`
      INSERT INTO conversations (id, user_id, title, language, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(conversationId, targetUserId, title, language, now, now);

    return { id: conversationId, user_id: targetUserId, title, language, created_at: now, updated_at: now };
  }

  /**
   * Append a single message and update conversation updated_at
   * @param {object} params
   * @param {string} params.conversationId
   * @param {string} params.userId
   * @param {string} params.role
   * @param {string} params.content
   * @param {string} [params.language]
   * @param {string} [params.model]
   * @returns {object}
   */
  addMessage({ conversationId, userId, role, content, language, model }) {
    const db = getDb();
    const now = new Date().toISOString();
    const msgId = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const targetUserId = userId || DEMO_USER.id;

    // Ensure conversation exists and belongs to targetUserId
    this.ensureConversation(conversationId, targetUserId, language || 'en', content.substring(0, 40));

    // Insert message
    db.prepare(`
      INSERT INTO messages (id, conversation_id, role, content, language, model, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(msgId, conversationId, role, content, language || null, model || null, now);

    // Update conversation timestamp
    db.prepare(`
      UPDATE conversations SET updated_at = ? WHERE id = ?
    `).run(now, conversationId);

    return {
      id: msgId,
      conversationId,
      role,
      content,
      language,
      model,
      createdAt: now
    };
  }

  /**
   * Delete conversation by ID strictly checking user ownership
   * @param {string} id
   * @param {string} userId
   * @returns {boolean}
   */
  deleteConversation(id, userId) {
    if (!id) return false;
    const db = getDb();
    const targetUserId = userId || DEMO_USER.id;

    const stmt = db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?');
    const result = stmt.run(id, targetUserId);
    return result.changes > 0;
  }
}

module.exports = new ConversationService();
