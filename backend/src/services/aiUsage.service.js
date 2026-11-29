const { getDb } = require('../db/database');
const config = require('../config/env');

const AI_STATUSES = {
  AVAILABLE: 'AVAILABLE',
  QUOTA_LIMIT_REACHED: 'QUOTA_LIMIT_REACHED',
  API_KEY_ERROR: 'API_KEY_ERROR',
  MODEL_ERROR: 'MODEL_ERROR',
  SERVICE_ERROR: 'SERVICE_ERROR',
  UNKNOWN: 'UNKNOWN'
};

const STATUS_MESSAGES = {
  AVAILABLE: 'AI service is operational and ready to process requests.',
  QUOTA_LIMIT_REACHED: 'Daily Google Gemini free tier quota has been exhausted. Please wait for the daily quota to reset tomorrow before making more requests.',
  API_KEY_ERROR: 'Gemini API key is invalid or not configured on the server. Please check GEMINI_API_KEY in backend/.env.',
  MODEL_ERROR: 'Configured Gemini model is not found or unsupported.',
  SERVICE_ERROR: 'Upstream Gemini AI service is temporarily unavailable. Please try again later.',
  UNKNOWN: 'AI service status is unverified.'
};

class AiUsageService {
  /**
   * Safely record an AI generation event
   * Never throws so telemetry failures never disrupt AI responses
   */
  recordUsage({
    userId,
    model = config.gemini.model,
    source = 'chat',
    status = 'success',
    errorCode = null,
    errorMessage = null,
    durationMs = 0
  }) {
    try {
      const db = getDb();
      const id = `use_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      const createdAt = new Date().toISOString();
      const cleanSource = ['chat', 'task_assistant', 'phone_call'].includes(source) ? source : 'chat';
      const cleanStatus = status === 'success' ? 'success' : 'error';
      // Truncate error message if needed, and never store sensitive keys
      const cleanErrMsg = errorMessage ? String(errorMessage).replace(/AIza[0-9A-Za-z-_]{35}/g, '***REDACTED***').substring(0, 255) : null;

      const stmt = db.prepare(`
        INSERT INTO ai_usage (id, user_id, model, source, status, error_code, error_message, duration_ms, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      stmt.run(
        id,
        userId || null,
        model || config.gemini.model || 'gemini-3.8-flash',
        cleanSource,
        cleanStatus,
        errorCode || null,
        cleanErrMsg,
        Math.max(0, parseInt(durationMs, 10) || 0),
        createdAt
      );

      return { id, recorded: true };
    } catch (err) {
      // Safe fallback - logging failure must never break caller
      console.error('[AI Usage Service] Failed to record usage:', err.message);
      return { recorded: false };
    }
  }

  /**
   * Detect current operational status
   */
  getServiceStatus() {
    // 1. Check API Key presence
    const apiKey = config.gemini.apiKey;
    if (!apiKey || apiKey === 'your_gemini_api_key_here') {
      return {
        status: AI_STATUSES.API_KEY_ERROR,
        statusMessage: STATUS_MESSAGES.API_KEY_ERROR,
        model: config.gemini.model,
        lastIncidentAt: null,
        quotaNotice: 'App request counts reflect local user interactions and are not Google official project quotas.'
      };
    }

    // 2. Check recent incident in database (within the last 24 hours)
    try {
      const db = getDb();
      const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();

      // Look for latest error
      const latestErrorStmt = db.prepare(`
        SELECT error_code, created_at
        FROM ai_usage
        WHERE status = 'error'
        ORDER BY created_at DESC
        LIMIT 1
      `);
      const latestError = latestErrorStmt.get();

      if (latestError) {
        // If the latest request overall was a success and happened after the error, we might be back online
        const latestReqStmt = db.prepare(`
          SELECT status, created_at
          FROM ai_usage
          ORDER BY created_at DESC
          LIMIT 1
        `);
        const latestReq = latestReqStmt.get();

        if (latestError.error_code === 'QUOTA_EXCEEDED' && latestError.created_at >= oneDayAgo) {
          // If a subsequent success happened after the quota incident, it's available again
          if (latestReq && latestReq.status === 'success' && latestReq.created_at > latestError.created_at) {
            return {
              status: AI_STATUSES.AVAILABLE,
              statusMessage: STATUS_MESSAGES.AVAILABLE,
              model: config.gemini.model,
              lastIncidentAt: latestError.created_at,
              quotaNotice: 'App request counts reflect local user interactions and are not Google official project quotas.'
            };
          }

          return {
            status: AI_STATUSES.QUOTA_LIMIT_REACHED,
            statusMessage: STATUS_MESSAGES.QUOTA_LIMIT_REACHED,
            model: config.gemini.model,
            lastIncidentAt: latestError.created_at,
            quotaNotice: 'App request counts reflect local user interactions and are not Google official project quotas.'
          };
        }

        if (latestError.error_code === 'INVALID_API_KEY') {
          return {
            status: AI_STATUSES.API_KEY_ERROR,
            statusMessage: STATUS_MESSAGES.API_KEY_ERROR,
            model: config.gemini.model,
            lastIncidentAt: latestError.created_at,
            quotaNotice: 'App request counts reflect local user interactions and are not Google official project quotas.'
          };
        }

        if (latestError.error_code === 'MODEL_NOT_FOUND') {
          return {
            status: AI_STATUSES.MODEL_ERROR,
            statusMessage: STATUS_MESSAGES.MODEL_ERROR,
            model: config.gemini.model,
            lastIncidentAt: latestError.created_at,
            quotaNotice: 'App request counts reflect local user interactions and are not Google official project quotas.'
          };
        }

        // Recent transient service error within 5 minutes
        if (latestError.created_at >= fiveMinutesAgo && (!latestReq || latestReq.status !== 'success' || latestReq.created_at <= latestError.created_at)) {
          return {
            status: AI_STATUSES.SERVICE_ERROR,
            statusMessage: STATUS_MESSAGES.SERVICE_ERROR,
            model: config.gemini.model,
            lastIncidentAt: latestError.created_at,
            quotaNotice: 'App request counts reflect local user interactions and are not Google official project quotas.'
          };
        }
      }

      return {
        status: AI_STATUSES.AVAILABLE,
        statusMessage: STATUS_MESSAGES.AVAILABLE,
        model: config.gemini.model,
        lastIncidentAt: latestError ? latestError.created_at : null,
        quotaNotice: 'App request counts reflect local user interactions and are not Google official project quotas.'
      };
    } catch {
      return {
        status: AI_STATUSES.AVAILABLE,
        statusMessage: STATUS_MESSAGES.AVAILABLE,
        model: config.gemini.model,
        lastIncidentAt: null,
        quotaNotice: 'App request counts reflect local user interactions and are not Google official project quotas.'
      };
    }
  }

  /**
   * Get user-isolated AI usage summary
   */
  getUsageSummary({ userId }) {
    const db = getDb();

    // Aggregates for user
    const statsStmt = db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) AS successes,
        SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS failures,
        SUM(CASE WHEN status = 'error' AND error_code = 'QUOTA_EXCEEDED' THEN 1 ELSE 0 END) AS quota_errors,
        SUM(CASE WHEN status = 'error' AND (error_code IS NULL OR error_code != 'QUOTA_EXCEEDED') THEN 1 ELSE 0 END) AS other_errors,
        MAX(created_at) AS last_request_at
      FROM ai_usage
      WHERE user_id = ?
    `);

    const row = statsStmt.get(userId) || {};
    const totalRequests = Number(row.total) || 0;
    const successfulRequests = Number(row.successes) || 0;
    const failedRequests = Number(row.failures) || 0;
    const quotaErrors = Number(row.quota_errors) || 0;
    const otherErrors = Number(row.other_errors) || 0;

    const successRate = totalRequests > 0
      ? parseFloat(((successfulRequests / totalRequests) * 100).toFixed(1))
      : 100.0;

    const statusInfo = this.getServiceStatus();

    return {
      totalRequests,
      successfulRequests,
      failedRequests,
      quotaErrors,
      otherErrors,
      successRate,
      currentStatus: statusInfo.status,
      statusMessage: statusInfo.statusMessage,
      model: config.gemini.model,
      lastRequestAt: row.last_request_at || null,
      quotaNotice: statusInfo.quotaNotice
    };
  }

  /**
   * Get user-isolated paginated history
   */
  getUsageHistory({ userId, page = 1, limit = 20, status = 'all', startDate = null, endDate = null }) {
    const db = getDb();
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (safePage - 1) * safeLimit;

    let whereClause = 'WHERE user_id = ?';
    const params = [userId];

    if (status === 'success') {
      whereClause += " AND status = 'success'";
    } else if (status === 'error') {
      whereClause += " AND status = 'error'";
    } else if (status === 'quota') {
      whereClause += " AND status = 'error' AND error_code = 'QUOTA_EXCEEDED'";
    }

    if (startDate) {
      whereClause += ' AND created_at >= ?';
      params.push(startDate);
    }

    if (endDate) {
      whereClause += ' AND created_at <= ?';
      params.push(endDate);
    }

    const countStmt = db.prepare(`SELECT COUNT(*) AS total FROM ai_usage ${whereClause}`);
    const totalRow = countStmt.get(...params);
    const total = Number(totalRow.total) || 0;

    const selectQuery = `
      SELECT id, model, source, status, error_code, error_message, duration_ms, created_at
      FROM ai_usage
      ${whereClause}
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `;

    const itemsStmt = db.prepare(selectQuery);
    const rows = itemsStmt.all(...params, safeLimit, offset);

    const formattedItems = rows.map(r => ({
      id: r.id,
      model: r.model,
      source: r.source,
      status: r.status,
      errorCode: r.error_code,
      errorMessage: r.error_message,
      durationMs: r.duration_ms,
      createdAt: r.created_at
    }));

    return {
      items: formattedItems,
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.ceil(total / safeLimit) || 1
    };
  }
}

module.exports = {
  AiUsageService: new AiUsageService(),
  AI_STATUSES,
  STATUS_MESSAGES
};
