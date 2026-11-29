const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const config = require('../config/env');

let dbInstance = null;

const DEMO_USER = {
  id: 'usr_demo_vaani',
  name: 'Vaani Demo User',
  email: 'demo@vaani.ai',
  // bcrypt hash for password "Demo@1234"
  passwordHash: bcrypt.hashSync('Demo@1234', 10)
};

/**
 * Initializes and returns the SQLite database instance
 * Runs initial schema migrations, ensures user isolation schema, and seeds default demo archive data.
 * @param {string} [customPath] - Optional override path (useful for isolated unit testing)
 * @returns {DatabaseSync}
 */
function initDatabase(customPath) {
  if (dbInstance && !customPath) {
    return dbInstance;
  }

  const dbPath = customPath || config.databasePath;

  // Ensure directory exists if not an in-memory database
  if (dbPath !== ':memory:') {
    const dbDir = path.dirname(dbPath);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }
  }

  const db = new DatabaseSync(dbPath);

  // Performance and integrity pragmas
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  // Schema creation
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      phone_number TEXT,
      phone_verified_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      language TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user', 'model', 'assistant')),
      content TEXT NOT NULL,
      language TEXT,
      model TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      status TEXT NOT NULL CHECK(status IN ('pending', 'in_progress', 'completed')) DEFAULT 'pending',
      priority TEXT NOT NULL CHECK(priority IN ('low', 'medium', 'high')) DEFAULT 'medium',
      due_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ai_usage (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      model TEXT NOT NULL,
      source TEXT NOT NULL CHECK(source IN ('chat', 'task_assistant', 'phone_call')),
      status TEXT NOT NULL CHECK(status IN ('success', 'error')),
      error_code TEXT,
      error_message TEXT,
      duration_ms INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS phone_verifications (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      phone_number TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      attempts INTEGER DEFAULT 0,
      max_attempts INTEGER DEFAULT 3,
      expires_at TEXT NOT NULL,
      verified_at TEXT,
      created_at TEXT NOT NULL
    );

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

    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      provider_name TEXT NOT NULL,
      service_name TEXT NOT NULL,
      appointment_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('confirmed', 'cancelled', 'completed')) DEFAULT 'confirmed',
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      item_name TEXT NOT NULL,
      tracking_number TEXT UNIQUE NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('order_placed', 'processing', 'dispatched', 'out_for_delivery', 'delivered')) DEFAULT 'processing',
      estimated_delivery TEXT NOT NULL,
      current_location TEXT NOT NULL DEFAULT 'Regional Fulfillment Hub',
      carrier TEXT NOT NULL DEFAULT 'Vaani Express Courier (Demo)',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      issue TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('billing', 'technical', 'delivery', 'general', 'account')) DEFAULT 'general',
      priority TEXT NOT NULL CHECK(priority IN ('low', 'medium', 'high', 'urgent')) DEFAULT 'medium',
      status TEXT NOT NULL CHECK(status IN ('open', 'in_progress', 'resolved', 'closed')) DEFAULT 'open',
      contact_preference TEXT DEFAULT 'in_app',
      resolution_notes TEXT,
      escalated_to_human INTEGER DEFAULT 0 CHECK(escalated_to_human IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_conversations_updated ON conversations(updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_conversations_language ON conversations(language);
    CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_tasks_user ON tasks(user_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(user_id, due_at);
    CREATE INDEX IF NOT EXISTS idx_ai_usage_user ON ai_usage(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ai_usage_created ON ai_usage(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ai_usage_status ON ai_usage(status, error_code);
    CREATE INDEX IF NOT EXISTS idx_phone_verifications_phone ON phone_verifications(phone_number, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_phone_verifications_user ON phone_verifications(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_telephony_sessions_expires ON telephony_sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_telephony_sessions_user ON telephony_sessions(verified_user_id);
    CREATE INDEX IF NOT EXISTS idx_appointments_user ON appointments(user_id, appointment_date, start_time);
    CREATE INDEX IF NOT EXISTS idx_appointments_overlap ON appointments(provider_name, appointment_date, status);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_tracking ON orders(tracking_number);
    CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON support_tickets(user_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets(user_id, status);
  `);

  // Migration: Ensure user_id column exists on existing conversations table
  const convColumns = db.prepare('PRAGMA table_info(conversations)').all();
  const hasUserId = convColumns.some(col => col.name === 'user_id');
  if (!hasUserId) {
    db.exec('ALTER TABLE conversations ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE CASCADE;');
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, updated_at DESC);');

  // Migration: Ensure phone_number and phone_verified_at exist on users table
  const userColumns = db.prepare('PRAGMA table_info(users)').all();
  if (!userColumns.some(col => col.name === 'phone_number')) {
    db.exec('ALTER TABLE users ADD COLUMN phone_number TEXT;');
  }
  if (!userColumns.some(col => col.name === 'phone_verified_at')) {
    db.exec('ALTER TABLE users ADD COLUMN phone_verified_at TEXT;');
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone_number) WHERE phone_number IS NOT NULL AND phone_verified_at IS NOT NULL;');

  // Migration: Ensure ai_usage check constraint supports 'phone_call'
  const usageSql = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='ai_usage'").get();
  if (usageSql && usageSql.sql && !usageSql.sql.includes('phone_call')) {
    db.exec(`
      CREATE TABLE ai_usage_new (
        id TEXT PRIMARY KEY,
        user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        model TEXT NOT NULL,
        source TEXT NOT NULL CHECK(source IN ('chat', 'task_assistant', 'phone_call')),
        status TEXT NOT NULL CHECK(status IN ('success', 'error')),
        error_code TEXT,
        error_message TEXT,
        duration_ms INTEGER DEFAULT 0,
        created_at TEXT NOT NULL
      );
      INSERT INTO ai_usage_new SELECT * FROM ai_usage;
      DROP TABLE ai_usage;
      ALTER TABLE ai_usage_new RENAME TO ai_usage;
      CREATE INDEX IF NOT EXISTS idx_ai_usage_user ON ai_usage(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_ai_usage_created ON ai_usage(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_ai_usage_status ON ai_usage(status, error_code);
    `);
  }

  // Ensure Demo User exists
  ensureDemoUser(db);
  ensureDemoAppointments(db);
  ensureDemoOrders(db);
  ensureDemoSupportTickets(db);

  // Assign any legacy unowned conversations (user_id IS NULL) to the demo user safely
  db.exec(`UPDATE conversations SET user_id = '${DEMO_USER.id}' WHERE user_id IS NULL;`);

  // Seed default archive data if conversations table is brand new
  const countStmt = db.prepare('SELECT COUNT(*) AS count FROM conversations');
  const result = countStmt.get();

  if (result.count === 0) {
    seedInitialData(db);
  }

  if (!customPath) {
    dbInstance = db;
  }

  return db;
}

/**
 * Ensures baseline demo user exists for legacy conversation migration and test suites
 * @param {DatabaseSync} db
 */
function ensureDemoUser(db) {
  const checkUser = db.prepare('SELECT id FROM users WHERE id = ?');
  const existing = checkUser.get(DEMO_USER.id);

  if (!existing) {
    const now = new Date().toISOString();
    const insertUser = db.prepare(`
      INSERT INTO users (id, name, email, password_hash, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertUser.run(
      DEMO_USER.id,
      DEMO_USER.name,
      DEMO_USER.email,
      DEMO_USER.passwordHash,
      now,
      now
    );
  }
}

/**
 * Ensures baseline demo appointments exist for demo user
 * @param {DatabaseSync} db
 */
function ensureDemoAppointments(db) {
  const checkStmt = db.prepare('SELECT COUNT(*) AS count FROM appointments WHERE user_id = ?');
  const res = checkStmt.get(DEMO_USER.id);

  if (res && res.count === 0) {
    const now = new Date().toISOString();
    const insertApt = db.prepare(`
      INSERT INTO appointments (
        id, user_id, provider_name, service_name, appointment_date,
        start_time, end_time, status, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertApt.run(
      'apt_demo_1',
      DEMO_USER.id,
      'Dr. Mehta Dental Clinic',
      'Dental Checkup & Cleaning',
      '2026-11-30',
      '10:00',
      '10:30',
      'confirmed',
      'Routine dental examination and teeth cleaning.',
      now,
      now
    );

    insertApt.run(
      'apt_demo_2',
      DEMO_USER.id,
      'Apollo Healthcare Diagnostics',
      'Full Body Health Screening',
      '2026-12-02',
      '09:00',
      '10:00',
      'confirmed',
      'Annual fasting metabolic diagnostics panel.',
      now,
      now
    );
  }
}

/**
 * Ensures baseline demo orders exist for demo user
 * @param {DatabaseSync} db
 */
function ensureDemoOrders(db) {
  const checkStmt = db.prepare('SELECT COUNT(*) AS count FROM orders WHERE user_id = ?');
  const res = checkStmt.get(DEMO_USER.id);

  if (res && res.count === 0) {
    const now = new Date().toISOString();
    const insertOrd = db.prepare(`
      INSERT INTO orders (
        id, user_id, customer_name, item_name, tracking_number,
        status, estimated_delivery, current_location, carrier, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertOrd.run(
      'ord_demo_1',
      DEMO_USER.id,
      'Aman Kumar',
      'Ergonomic Office Chair & Lumbar Support',
      'VN-4091-EXP',
      'out_for_delivery',
      '2026-11-29',
      'Local Delivery Hub (En Route)',
      'Vaani Express Logistics (Demo Tracking)',
      now,
      now
    );

    insertOrd.run(
      'ord_demo_2',
      DEMO_USER.id,
      'Aman Kumar',
      'Wireless Noise-Canceling Headphones',
      'VN-8820-IND',
      'dispatched',
      '2026-11-30',
      'Ahmedabad Sorting Facility',
      'BlueDart Express Partner (Demo Tracking)',
      now,
      now
    );
  }
}

/**
 * Seed demo support tickets for demo user if none exist
 * @param {DatabaseSync} db
 */
function ensureDemoSupportTickets(db) {
  const countStmt = db.prepare('SELECT COUNT(*) AS count FROM support_tickets WHERE user_id = ?');
  const result = countStmt.get(DEMO_USER.id);

  if (result.count === 0) {
    const insertTkt = db.prepare(`
      INSERT INTO support_tickets (
        id, user_id, issue, category, priority, status, contact_preference, resolution_notes, escalated_to_human, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const now = new Date().toISOString();
    const yesterday = new Date(Date.now() - 86400000).toISOString();

    insertTkt.run(
      'tkt_demo_101',
      DEMO_USER.id,
      'Express Office Chair delivery window confirmation (VN-4091-EXP)',
      'delivery',
      'high',
      'open',
      'in_app',
      null,
      0,
      now,
      now
    );

    insertTkt.run(
      'tkt_demo_102',
      DEMO_USER.id,
      'Gujarati speech synthesis audio clarity feedback and pronunciation inquiry',
      'technical',
      'medium',
      'in_progress',
      'in_app',
      'Engineering team investigating phonetic dictionary enhancement for Western Indian dialects.',
      1,
      yesterday,
      now
    );
  }
}

/**
 * Seed initial conversations so demo archives and regression tests have predictable baseline data
 * @param {DatabaseSync} db
 */
function seedInitialData(db) {
  const insertConv = db.prepare(`
    INSERT INTO conversations (id, user_id, title, language, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertMsg = db.prepare(`
    INSERT INTO messages (id, conversation_id, role, content, language, model, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const seeds = [
    {
      id: 'conv_seed_1',
      title: 'Client briefing call and bullet points',
      language: 'en',
      createdAt: new Date(Date.now() - 3600000).toISOString(),
      updatedAt: new Date(Date.now() - 3600000).toISOString(),
      userMsg: 'Schedule a client briefing call for tomorrow at 3 PM and draft bullet points.',
      aiReply: '[Simulated Engine (EN)]: Briefing scheduled for tomorrow 3:00 PM. Note: Real AI integration will be added in a future task.'
    },
    {
      id: 'conv_seed_2',
      title: 'टीम मीटिंग रिमाइंडर और मुख्य एजेंडा',
      language: 'hi',
      createdAt: new Date(Date.now() - 7200000).toISOString(),
      updatedAt: new Date(Date.now() - 7200000).toISOString(),
      userMsg: 'कल सुबह 10 बजे टीम मीटिंग का रिमाइंडर सेट करें और मुख्य एजेंडा नोट करें।',
      aiReply: '[सिम्युलेटेड इंजन (HI)]: कल सुबह 10:00 बजे टीम मीटिंग का रिमाइंडर सेट किया गया। नोट: एआई मॉडल बाद के टास्क में जोड़ा जाएगा।'
    },
    {
      id: 'conv_seed_3',
      title: 'પ્રોજેક્ટ રિવ્યુ મીટિંગ શેડ્યૂલ',
      language: 'gu',
      createdAt: new Date(Date.now() - 10800000).toISOString(),
      updatedAt: new Date(Date.now() - 10800000).toISOString(),
      userMsg: 'આવતીકાલે સવારે 11 વાગ્યે પ્રોજેક્ટ રિવ્યુ મીટિંગ શેડ્યૂલ કરો.',
      aiReply: '[સિમ્યુલેટેડ એન્જિન (GU)]: પ્રોજેક્ટ રિવ્યુ મીટિંગ શેડ્યૂલ કરવામાં આવી છે. નોંધ: એઆઈ ઈન્ટીગ્રેશન ભવિષ્યના ટાસ્કમાં ઉમેરાશે.'
    }
  ];

  for (const s of seeds) {
    insertConv.run(s.id, DEMO_USER.id, s.title, s.language, s.createdAt, s.updatedAt);
    insertMsg.run(`msg_${s.id}_u`, s.id, 'user', s.userMsg, s.language, null, s.createdAt);
    insertMsg.run(`msg_${s.id}_m`, s.id, 'model', s.aiReply, s.language, 'simulated', s.updatedAt);
  }
}

/**
 * Helper to get the active db instance (initializes if needed)
 * @returns {DatabaseSync}
 */
function getDb() {
  if (!dbInstance) {
    return initDatabase();
  }
  return dbInstance;
}

function resetDbInstance() {
  dbInstance = null;
}

module.exports = {
  initDatabase,
  getDb,
  resetDbInstance,
  DEMO_USER
};
