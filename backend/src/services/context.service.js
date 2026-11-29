/**
 * In-Memory Conversation Context Service
 * Manages isolated, sliding-window conversation histories per conversationId.
 */

class ConversationContextService {
  constructor(options = {}) {
    this.historyLimit = options.historyLimit || 8; // Max turns (user + assistant pairs)
    this.maxConversations = options.maxConversations || 300;
    this.ttlMs = options.ttlMs || 2 * 60 * 60 * 1000; // 2 hours
    this.conversations = new Map();
  }

  /**
   * Retrieve formatted history turns for Gemini API
   * @param {string} conversationId
   * @returns {Array<{ role: 'user' | 'model', parts: Array<{ text: string }> }>}
   */
  getHistory(conversationId) {
    if (!conversationId) {
      return [];
    }

    if (!this.conversations.has(conversationId)) {
      // Attempt hydration from persistent SQLite database
      try {
        const { getDb } = require('../db/database');
        const db = getDb();
        const maxTurns = (this.historyLimit || 8) * 2;
        const rows = db.prepare(`
          SELECT role, content FROM messages
          WHERE conversation_id = ?
          ORDER BY created_at DESC
          LIMIT ?
        `).all(conversationId, maxTurns);

        if (rows && rows.length > 0) {
          const turns = rows.reverse().map(r => ({
            role: r.role === 'assistant' ? 'model' : r.role,
            text: r.content,
            timestamp: Date.now()
          }));
          this.conversations.set(conversationId, { turns, lastAccessed: Date.now() });
          return turns.map(t => ({ role: t.role, parts: [{ text: t.text }] }));
        }
      } catch (_e) {
        // Fallback to empty if db query fails
      }
      return [];
    }

    const conv = this.conversations.get(conversationId);
    conv.lastAccessed = Date.now();

    return conv.turns.map((t) => ({
      role: t.role,
      parts: [{ text: t.text }]
    }));
  }

  /**
   * Append a completed user/model turn to the conversation history
   * @param {string} conversationId
   * @param {string} userMessage
   * @param {string} modelReply
   */
  appendTurn(conversationId, userMessage, modelReply) {
    if (!conversationId) return;

    this.pruneOld();

    let conv = this.conversations.get(conversationId);
    if (!conv) {
      if (this.conversations.size >= this.maxConversations) {
        // Evict least-recently used conversation
        const oldestKey = this.conversations.keys().next().value;
        this.conversations.delete(oldestKey);
      }
      conv = { turns: [], lastAccessed: Date.now() };
      this.conversations.set(conversationId, conv);
    }

    // Add user and model turns
    conv.turns.push({ role: 'user', text: userMessage, timestamp: Date.now() });
    conv.turns.push({ role: 'model', text: modelReply, timestamp: Date.now() });
    conv.lastAccessed = Date.now();

    // Maintain sliding window (historyLimit pairs = historyLimit * 2 messages)
    const maxEntries = this.historyLimit * 2;
    if (conv.turns.length > maxEntries) {
      conv.turns = conv.turns.slice(-maxEntries);
    }
  }

  /**
   * Reset or clear an existing conversation
   * @param {string} conversationId
   */
  clearConversation(conversationId) {
    if (!conversationId) return false;
    return this.conversations.delete(conversationId);
  }

  /**
   * Prune expired conversation contexts
   */
  pruneOld() {
    const now = Date.now();
    for (const [id, data] of this.conversations.entries()) {
      if (now - data.lastAccessed > this.ttlMs) {
        this.conversations.delete(id);
      }
    }
  }

  /**
   * Active count for monitoring
   */
  getActiveCount() {
    return this.conversations.size;
  }
}

module.exports = new ConversationContextService();
