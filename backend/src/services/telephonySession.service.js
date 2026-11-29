/**
 * Secure Persistent Telephony Call Session Management Service (Phase 9.5 Step 3)
 *
 * Replaces in-memory Map with SQLite-backed persistent session storage.
 * Sessions survive backend process restarts and multi-turn reloads while preserving
 * strict caller identity, OTP verification, and task confirmation security.
 *
 * Safeguards:
 * - Sessions keyed strictly by CallSid with isolation across callers.
 * - Identity verification state: isVerified is FALSE by default.
 *   Caller ID (From) is never treated as proof of user account ownership.
 * - Sequence tracking protects against duplicate webhook retries.
 * - Strict 15-minute TTL expiration removes dead sessions from SQLite.
 * - Never stores raw audio, OTPs, JWTs, API secrets, or passwords.
 * - Parameterized SQL statements prevent SQL injection.
 */

const { getDb } = require('../db/database');

const SESSION_TTL_MS = 15 * 60 * 1000; // 15 minutes TTL

class TelephonySessionService {
  constructor(customDb = null) {
    this._db = customDb;
    this._tableEnsured = false;
  }

  /**
   * Database accessor with lazy initialization
   */
  get db() {
    const db = this._db || getDb();
    if (!this._tableEnsured && db) {
      this._ensureTable(db);
    }
    return db;
  }

  /**
   * Set custom database instance (used for isolated test suites)
   */
  setDb(customDb) {
    this._db = customDb;
    this._tableEnsured = false;
    if (customDb) {
      this._ensureTable(customDb);
    }
  }

  /**
   * Ensures the telephony_sessions table and indexes exist
   * @private
   */
  _ensureTable(db) {
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS telephony_sessions (
          call_sid TEXT PRIMARY KEY,
          caller_phone TEXT DEFAULT '',
          language TEXT CHECK(language IS NULL OR language IN ('en', 'hi', 'gu')),
          state TEXT NOT NULL DEFAULT 'INIT',
          is_verified INTEGER NOT NULL DEFAULT 0 CHECK(is_verified IN (0, 1)),
          verified_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
          verification_phone TEXT,
          verification_challenge_id TEXT,
          verification_attempts INTEGER NOT NULL DEFAULT 0,
          pending_action TEXT,
          silence_count INTEGER NOT NULL DEFAULT 0,
          processed_sequences TEXT NOT NULL DEFAULT '[]',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_telephony_sessions_expires ON telephony_sessions(expires_at);
        CREATE INDEX IF NOT EXISTS idx_telephony_sessions_user ON telephony_sessions(verified_user_id);
      `);
      this._tableEnsured = true;
    } catch {
      // Non-fatal if table already configured
    }
  }

  /**
   * Converts a database row into a reactive session object that synchronizes mutations back to SQLite
   * @private
   */
  _rowToSession(row) {
    if (!row) return null;

    const db = this.db;
    const cleanSid = row.call_sid;

    let processedArray = [];
    try {
      processedArray = JSON.parse(row.processed_sequences || '[]');
    } catch {
      processedArray = [];
    }

    const processedSet = new Set(processedArray);
    const origAdd = processedSet.add.bind(processedSet);
    processedSet.add = (seqVal) => {
      origAdd(String(seqVal));
      try {
        const json = JSON.stringify(Array.from(processedSet));
        const now = Date.now();
        db.prepare(`
          UPDATE telephony_sessions
          SET processed_sequences = ?, updated_at = ?, expires_at = ?
          WHERE call_sid = ?
        `).run(json, now, now + SESSION_TTL_MS, cleanSid);
      } catch {}
      return processedSet;
    };

    let parsedPendingAction = null;
    if (row.pending_action) {
      try {
        parsedPendingAction = JSON.parse(row.pending_action);
      } catch {
        parsedPendingAction = null;
      }
    }

    const baseSession = {
      callSid: row.call_sid,
      callerPhone: row.caller_phone || '',
      language: row.language || null,
      state: row.state || 'INIT',
      isVerified: Boolean(row.is_verified),
      verifiedUserId: row.verified_user_id || null,
      verificationPhone: row.verification_phone || null,
      verificationChallengeId: row.verification_challenge_id || null,
      verificationAttempts: row.verification_attempts || 0,
      pendingAction: parsedPendingAction,
      silenceCount: row.silence_count || 0,
      processedSequences: processedSet,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
      expiresAt: Number(row.expires_at)
    };

    // Proxy wrapper persists any direct property assignment immediately to SQLite
    // and dynamically re-reads current database state for reactive consistency
    return new Proxy(baseSession, {
      get(target, prop) {
        if (typeof prop === 'string' && prop in target && prop !== 'callSid' && prop !== 'createdAt' && prop !== 'processedSequences') {
          try {
            const freshRow = db.prepare('SELECT * FROM telephony_sessions WHERE call_sid = ?').get(cleanSid);
            if (!freshRow) {
              if (prop === 'pendingAction' || prop === 'verifiedUserId' || prop === 'verificationPhone' || prop === 'verificationChallengeId') return null;
              if (prop === 'isVerified') return false;
              if (prop === 'verificationAttempts' || prop === 'silenceCount') return 0;
              return undefined;
            }
            if (prop === 'language') return freshRow.language || null;
            if (prop === 'state') return freshRow.state || 'INIT';
            if (prop === 'isVerified') return Boolean(freshRow.is_verified);
            if (prop === 'verifiedUserId') return freshRow.verified_user_id || null;
            if (prop === 'verificationPhone') return freshRow.verification_phone || null;
            if (prop === 'verificationChallengeId') return freshRow.verification_challenge_id || null;
            if (prop === 'verificationAttempts') return freshRow.verification_attempts || 0;
            if (prop === 'pendingAction') {
              return freshRow.pending_action ? JSON.parse(freshRow.pending_action) : null;
            }
            if (prop === 'silenceCount') return freshRow.silence_count || 0;
            if (prop === 'callerPhone') return freshRow.caller_phone || '';
            if (prop === 'updatedAt') return Number(freshRow.updated_at);
            if (prop === 'expiresAt') return Number(freshRow.expires_at);
          } catch {}
        }
        return target[prop];
      },

      set(target, prop, value) {
        target[prop] = value;
        try {
          const now = Date.now();
          switch (prop) {
            case 'language': {
              const cleanLang = ['en', 'hi', 'gu'].includes(value) ? value : 'en';
              db.prepare('UPDATE telephony_sessions SET language = ?, updated_at = ?, expires_at = ? WHERE call_sid = ?')
                .run(cleanLang, now, now + SESSION_TTL_MS, cleanSid);
              target.updatedAt = now;
              target.expiresAt = now + SESSION_TTL_MS;
              break;
            }
            case 'state': {
              db.prepare('UPDATE telephony_sessions SET state = ?, updated_at = ?, expires_at = ? WHERE call_sid = ?')
                .run(String(value), now, now + SESSION_TTL_MS, cleanSid);
              target.updatedAt = now;
              target.expiresAt = now + SESSION_TTL_MS;
              break;
            }
            case 'isVerified': {
              db.prepare('UPDATE telephony_sessions SET is_verified = ?, updated_at = ?, expires_at = ? WHERE call_sid = ?')
                .run(value ? 1 : 0, now, now + SESSION_TTL_MS, cleanSid);
              target.updatedAt = now;
              target.expiresAt = now + SESSION_TTL_MS;
              break;
            }
            case 'verifiedUserId': {
              db.prepare('UPDATE telephony_sessions SET verified_user_id = ?, updated_at = ?, expires_at = ? WHERE call_sid = ?')
                .run(value || null, now, now + SESSION_TTL_MS, cleanSid);
              target.updatedAt = now;
              target.expiresAt = now + SESSION_TTL_MS;
              break;
            }
            case 'verificationPhone': {
              db.prepare('UPDATE telephony_sessions SET verification_phone = ?, updated_at = ?, expires_at = ? WHERE call_sid = ?')
                .run(value || null, now, now + SESSION_TTL_MS, cleanSid);
              target.updatedAt = now;
              target.expiresAt = now + SESSION_TTL_MS;
              break;
            }
            case 'verificationChallengeId': {
              db.prepare('UPDATE telephony_sessions SET verification_challenge_id = ?, updated_at = ?, expires_at = ? WHERE call_sid = ?')
                .run(value || null, now, now + SESSION_TTL_MS, cleanSid);
              target.updatedAt = now;
              target.expiresAt = now + SESSION_TTL_MS;
              break;
            }
            case 'verificationAttempts': {
              db.prepare('UPDATE telephony_sessions SET verification_attempts = ?, updated_at = ?, expires_at = ? WHERE call_sid = ?')
                .run(Number(value) || 0, now, now + SESSION_TTL_MS, cleanSid);
              target.updatedAt = now;
              target.expiresAt = now + SESSION_TTL_MS;
              break;
            }
            case 'pendingAction': {
              const actionJson = value ? JSON.stringify(value) : null;
              db.prepare('UPDATE telephony_sessions SET pending_action = ?, updated_at = ?, expires_at = ? WHERE call_sid = ?')
                .run(actionJson, now, now + SESSION_TTL_MS, cleanSid);
              target.updatedAt = now;
              target.expiresAt = now + SESSION_TTL_MS;
              break;
            }
            case 'silenceCount': {
              db.prepare('UPDATE telephony_sessions SET silence_count = ?, updated_at = ?, expires_at = ? WHERE call_sid = ?')
                .run(Number(value) || 0, now, now + SESSION_TTL_MS, cleanSid);
              target.updatedAt = now;
              target.expiresAt = now + SESSION_TTL_MS;
              break;
            }
            case 'updatedAt': {
              const numVal = Number(value);
              const newExp = numVal + SESSION_TTL_MS;
              db.prepare('UPDATE telephony_sessions SET updated_at = ?, expires_at = ? WHERE call_sid = ?')
                .run(numVal, newExp, cleanSid);
              target.expiresAt = newExp;
              break;
            }
            case 'expiresAt': {
              db.prepare('UPDATE telephony_sessions SET expires_at = ? WHERE call_sid = ?')
                .run(Number(value), cleanSid);
              break;
            }
          }
        } catch {}
        return true;
      }
    });
  }

  /**
   * Compatibility getter: returns a Map-like snapshot of active unexpired sessions
   */
  get sessions() {
    const map = new Map();
    try {
      const now = Date.now();
      const rows = this.db.prepare('SELECT * FROM telephony_sessions WHERE expires_at > ?').all(now);
      for (const row of rows) {
        map.set(row.call_sid, this._rowToSession(row));
      }
    } catch {}
    return map;
  }

  /**
   * Periodic or on-access cleanup of expired call sessions in SQLite
   * @returns {number} Count of removed expired sessions
   */
  cleanupExpiredSessions() {
    try {
      const now = Date.now();
      const stmt = this.db.prepare('DELETE FROM telephony_sessions WHERE expires_at <= ?');
      const result = stmt.run(now);
      return result?.changes || 0;
    } catch {
      return 0;
    }
  }

  /**
   * Retrieve an active session or create a new isolated persistent session
   * @param {object} params
   * @param {string} params.callSid - Unique Twilio Call identifier
   * @param {string} [params.callerPhone] - Inbound caller phone number (metadata only, NOT proof of identity)
   * @returns {object} Call session
   */
  getOrCreateSession({ callSid, callerPhone = '' }) {
    if (!callSid || typeof callSid !== 'string') {
      throw new Error('Valid callSid is required for telephony session');
    }

    const cleanSid = callSid.trim();
    if (!cleanSid) {
      throw new Error('Valid callSid is required for telephony session');
    }

    this.cleanupExpiredSessions();

    const existing = this.getSession(cleanSid);
    if (existing) {
      existing.updatedAt = Date.now();
      return existing;
    }

    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;

    const stmt = this.db.prepare(`
      INSERT INTO telephony_sessions (
        call_sid, caller_phone, language, state, is_verified, verified_user_id,
        verification_phone, verification_challenge_id, verification_attempts,
        pending_action, silence_count, processed_sequences,
        created_at, updated_at, expires_at
      ) VALUES (?, ?, NULL, 'INIT', 0, NULL, NULL, NULL, 0, NULL, 0, '[]', ?, ?, ?)
    `);

    stmt.run(cleanSid, (callerPhone || '').trim(), now, now, expiresAt);
    return this.getSession(cleanSid);
  }

  /**
   * Get an existing session safely from SQLite
   * Does NOT create a new session if missing.
   * @param {string} callSid
   * @returns {object|null} Call session or null
   */
  getSession(callSid) {
    if (!callSid || typeof callSid !== 'string') return null;
    const cleanSid = callSid.trim();
    if (!cleanSid) return null;

    this.cleanupExpiredSessions();

    const stmt = this.db.prepare(`
      SELECT * FROM telephony_sessions
      WHERE call_sid = ? AND expires_at > ?
    `);

    const row = stmt.get(cleanSid, Date.now());
    if (!row) return null;

    return this._rowToSession(row);
  }

  /**
   * Update session language
   * @param {string} callSid
   * @param {string} language
   * @returns {object|null}
   */
  setLanguage(callSid, language) {
    if (!callSid || typeof callSid !== 'string') return null;
    const cleanSid = callSid.trim();
    const cleanLang = ['en', 'hi', 'gu'].includes(language) ? language : 'en';
    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;

    const stmt = this.db.prepare(`
      UPDATE telephony_sessions
      SET language = ?, state = 'ACTIVE_DIALOG', updated_at = ?, expires_at = ?
      WHERE call_sid = ? AND expires_at > ?
    `);

    stmt.run(cleanLang, now, expiresAt, cleanSid, now);
    return this.getSession(cleanSid);
  }

  /**
   * Check if a webhook sequence number was already processed (Idempotency)
   * @param {string} callSid
   * @param {string|number} sequenceNumber
   * @returns {boolean} True if already processed
   */
  isDuplicateSequence(callSid, sequenceNumber) {
    if (!sequenceNumber) return false;
    const session = this.getSession(callSid);
    if (!session) return false;

    const seqStr = String(sequenceNumber);
    if (session.processedSequences.has(seqStr)) {
      return true;
    }

    session.processedSequences.add(seqStr);
    return false;
  }

  /**
   * Record silence / no-input count
   * @param {string} callSid
   * @returns {number} Current silence count
   */
  incrementSilence(callSid) {
    if (!callSid || typeof callSid !== 'string') return 1;
    const cleanSid = callSid.trim();
    const session = this.getSession(cleanSid);
    if (!session) return 1;

    const newCount = (session.silenceCount || 0) + 1;
    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;

    this.db.prepare(`
      UPDATE telephony_sessions
      SET silence_count = ?, updated_at = ?, expires_at = ?
      WHERE call_sid = ?
    `).run(newCount, now, expiresAt, cleanSid);

    return newCount;
  }

  /**
   * Reset silence count on active user speech
   * @param {string} callSid
   */
  resetSilence(callSid) {
    if (!callSid || typeof callSid !== 'string') return;
    const cleanSid = callSid.trim();
    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;

    this.db.prepare(`
      UPDATE telephony_sessions
      SET silence_count = 0, updated_at = ?, expires_at = ?
      WHERE call_sid = ?
    `).run(now, expiresAt, cleanSid);
  }

  /**
   * Store pending task action requiring explicit confirmation
   * @param {string} callSid
   * @param {object|null} action
   */
  setPendingAction(callSid, action) {
    if (!callSid || typeof callSid !== 'string') return;
    const cleanSid = callSid.trim();
    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;
    const state = action ? 'AWAITING_CONFIRMATION' : 'ACTIVE_DIALOG';
    const actionJson = action ? JSON.stringify(action) : null;

    this.db.prepare(`
      UPDATE telephony_sessions
      SET pending_action = ?, state = ?, updated_at = ?, expires_at = ?
      WHERE call_sid = ?
    `).run(actionJson, state, now, expiresAt, cleanSid);
  }

  /**
   * Clear pending action
   * @param {string} callSid
   */
  clearPendingAction(callSid) {
    if (!callSid || typeof callSid !== 'string') return;
    const cleanSid = callSid.trim();
    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;

    this.db.prepare(`
      UPDATE telephony_sessions
      SET pending_action = NULL, state = 'ACTIVE_DIALOG', updated_at = ?, expires_at = ?
      WHERE call_sid = ?
    `).run(now, expiresAt, cleanSid);
  }

  /**
   * Set in-call phone verification challenge
   * @param {string} callSid
   * @param {object} params
   * @param {string} params.phoneNumber
   * @param {string} params.challengeId
   */
  setVerificationChallenge(callSid, { phoneNumber, challengeId }) {
    if (!callSid || typeof callSid !== 'string') return;
    const cleanSid = callSid.trim();
    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;

    this.db.prepare(`
      UPDATE telephony_sessions
      SET verification_phone = ?,
          verification_challenge_id = ?,
          verification_attempts = 0,
          updated_at = ?,
          expires_at = ?
      WHERE call_sid = ?
    `).run(phoneNumber || null, challengeId || null, now, expiresAt, cleanSid);
  }

  /**
   * Clear in-call phone verification challenge
   * @param {string} callSid
   */
  clearVerificationChallenge(callSid) {
    if (!callSid || typeof callSid !== 'string') return;
    const cleanSid = callSid.trim();
    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;

    this.db.prepare(`
      UPDATE telephony_sessions
      SET verification_phone = NULL,
          verification_challenge_id = NULL,
          verification_attempts = 0,
          updated_at = ?,
          expires_at = ?
      WHERE call_sid = ?
    `).run(now, expiresAt, cleanSid);
  }

  /**
   * Secure identity verification interface
   * Only allows verified user attachment through verified credentials.
   * Validates user existence in database before marking session as verified.
   * @param {string} callSid
   * @param {string} userId
   * @returns {boolean} True if successfully verified and attached
   */
  verifySession(callSid, userId) {
    if (!callSid || !userId || typeof userId !== 'string') return false;
    const cleanSid = callSid.trim();
    const cleanUserId = userId.trim();

    const session = this.getSession(cleanSid);
    if (!session) return false;

    // Verify target user actually exists in the users table
    const user = this.db.prepare('SELECT id FROM users WHERE id = ?').get(cleanUserId);
    if (!user) {
      return false;
    }

    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;

    const stmt = this.db.prepare(`
      UPDATE telephony_sessions
      SET is_verified = 1,
          verified_user_id = ?,
          verification_phone = NULL,
          verification_challenge_id = NULL,
          verification_attempts = 0,
          updated_at = ?,
          expires_at = ?
      WHERE call_sid = ?
    `);

    stmt.run(cleanUserId, now, expiresAt, cleanSid);
    return true;
  }

  /**
   * End and delete call session from persistent storage
   * @param {string} callSid
   * @returns {boolean} True if deleted, false if already absent
   */
  endSession(callSid) {
    if (!callSid || typeof callSid !== 'string') return false;
    const cleanSid = callSid.trim();

    const stmt = this.db.prepare('DELETE FROM telephony_sessions WHERE call_sid = ?');
    const result = stmt.run(cleanSid);
    return Boolean(result && result.changes > 0);
  }
}

// Export singleton instance for normal application runtime
const telephonySessionService = new TelephonySessionService();

// Also export the Class for tests needing custom/isolated database instances
telephonySessionService.TelephonySessionService = TelephonySessionService;

module.exports = telephonySessionService;
