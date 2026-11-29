const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getDb } = require('../db/database');
const config = require('../config/env');

class AuthError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

class AuthService {
  /**
   * Normalize an email address
   * @param {string} email
   * @returns {string}
   */
  normalizeEmail(email) {
    return (email || '').trim().toLowerCase();
  }

  /**
   * Validate password requirements: at least 8 characters
   * @param {string} password
   */
  validatePassword(password) {
    if (!password || typeof password !== 'string' || password.length < 8) {
      throw new AuthError('Password must be at least 8 characters long', 'WEAK_PASSWORD', 400);
    }
  }

  /**
   * Generate JWT authentication token
   * @param {object} user
   * @returns {string}
   */
  generateToken(user) {
    return jwt.sign(
      {
        id: user.id,
        email: user.email,
        name: user.name
      },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn }
    );
  }

  /**
   * Register a new user
   * @param {object} params
   * @param {string} params.name
   * @param {string} params.email
   * @param {string} params.password
   * @returns {{ user: object, token: string }}
   */
  register({ name, email, password }) {
    const cleanName = (name || '').trim();
    const cleanEmail = this.normalizeEmail(email);

    if (!cleanName || cleanName.length < 2) {
      throw new AuthError('Full name must be at least 2 characters long', 'INVALID_NAME', 400);
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!cleanEmail || !emailRegex.test(cleanEmail)) {
      throw new AuthError('Please provide a valid email address', 'INVALID_EMAIL', 400);
    }

    this.validatePassword(password);

    const db = getDb();

    // Check duplicate email
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existing) {
      throw new AuthError('An account with this email address already exists', 'EMAIL_ALREADY_REGISTERED', 409);
    }

    const userId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const passwordHash = bcrypt.hashSync(password, 10);
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO users (id, name, email, password_hash, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(userId, cleanName, cleanEmail, passwordHash, now, now);

    const userObj = {
      id: userId,
      name: cleanName,
      email: cleanEmail,
      createdAt: now
    };

    const token = this.generateToken(userObj);

    return { user: userObj, token };
  }

  /**
   * Authenticate an existing user
   * @param {object} params
   * @param {string} params.email
   * @param {string} params.password
   * @returns {{ user: object, token: string }}
   */
  login({ email, password }) {
    const cleanEmail = this.normalizeEmail(email);

    if (!cleanEmail || !password) {
      throw new AuthError('Email and password are required', 'MISSING_CREDENTIALS', 400);
    }

    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);

    if (!user) {
      // Generic error message to prevent user enumeration
      throw new AuthError('Invalid email or password', 'INVALID_CREDENTIALS', 401);
    }

    const isMatch = bcrypt.compareSync(password, user.password_hash);
    if (!isMatch) {
      throw new AuthError('Invalid email or password', 'INVALID_CREDENTIALS', 401);
    }

    const userObj = {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.created_at
    };

    const token = this.generateToken(userObj);

    return { user: userObj, token };
  }

  /**
   * Retrieve safe user profile by ID
   * @param {string} id
   * @returns {object|null}
   */
  getUserById(id) {
    if (!id) return null;
    const db = getDb();
    const user = db.prepare('SELECT id, name, email, phone_number, phone_verified_at, created_at, updated_at FROM users WHERE id = ?').get(id);
    if (!user) return null;

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      phoneNumber: user.phone_number || null,
      phoneVerifiedAt: user.phone_verified_at || null,
      createdAt: user.created_at,
      updatedAt: user.updated_at
    };
  }
}

module.exports = {
  AuthService: new AuthService(),
  AuthError
};
