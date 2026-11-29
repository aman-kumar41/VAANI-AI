const crypto = require('crypto');
const { getDb } = require('../db/database');
const config = require('../config/env');

const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
const OTP_COOLDOWN_MS = 60 * 1000;   // 60 seconds cooldown between challenges
const MAX_ATTEMPTS = 3;

class PhoneVerificationError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'PhoneVerificationError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Provider Abstraction: Mock Verify Provider (Default)
 * Does NOT send actual SMS. Stores the last mock challenge in memory for automated test assertions.
 */
class MockVerifyProvider {
  constructor() {
    this.name = 'mock';
    this.lastDispatched = null;
  }

  async sendVerification({ phoneNumber, otp, challengeId }) {
    // Record in memory for automated tests only (never logged or exposed via API)
    this.lastDispatched = {
      challengeId,
      phoneNumber,
      otp, // Used only by automated test runners
      timestamp: Date.now()
    };

    return {
      success: true,
      provider: 'mock',
      sid: `mock_ver_${challengeId}`
    };
  }

  getLastMockOtp(phoneNumber) {
    if (this.lastDispatched && this.lastDispatched.phoneNumber === phoneNumber) {
      return this.lastDispatched.otp;
    }
    return null;
  }

  clear() {
    this.lastDispatched = null;
  }
}

/**
 * Provider Abstraction: Twilio Verify Provider Adapter
 * Disabled by default. Only used when explicitly enabled and configured.
 */
class TwilioVerifyProvider {
  constructor(options = {}) {
    this.name = 'twilio_verify';
    this.twilioClient = options.twilioClient || null; // Injected for unit testing
    this.timeoutMs = options.timeoutMs || 5000;
  }

  getClient() {
    if (this.twilioClient) {
      return this.twilioClient;
    }
    const twilio = require('twilio');
    if (!config.twilio.accountSid || !config.twilio.authToken) {
      throw new PhoneVerificationError(
        'Twilio credentials are not configured on this server.',
        'PROVIDER_NOT_CONFIGURED',
        503
      );
    }
    return twilio(config.twilio.accountSid, config.twilio.authToken);
  }

  async sendVerification({ phoneNumber, otp, challengeId }) {
    // 1. Enforce that real provider is explicitly enabled unless a test mock client was injected
    if (!config.twilio.verifyEnabled && !this.twilioClient) {
      throw new PhoneVerificationError(
        'Twilio Verify live provider is disabled by default. Mock verification is active.',
        'PROVIDER_DISABLED',
        503
      );
    }

    const client = this.getClient();
    const verifyServiceSid = config.twilio.verifyServiceSid;
    const fromNumber = config.twilio.phoneNumber;

    let timeoutHandle;
    const timeoutPromise = new Promise((_, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(new PhoneVerificationError(
          'Verification SMS delivery timed out. Please try again.',
          'PROVIDER_TIMEOUT',
          504
        ));
      }, this.timeoutMs);
    });

    try {
      const dispatchPromise = (async () => {
        if (verifyServiceSid && client.verify?.v2?.services) {
          // Use Twilio Verify v2 API
          return await client.verify.v2.services(verifyServiceSid).verifications.create({
            to: phoneNumber,
            channel: 'sms',
            customCode: otp
          });
        } else if (fromNumber && client.messages) {
          // Fall back to Programmable Messaging SMS delivery
          return await client.messages.create({
            from: fromNumber,
            to: phoneNumber,
            body: `Your Vaani AI verification code is: ${otp}. It expires in 5 minutes.`
          });
        } else {
          throw new PhoneVerificationError(
            'Neither TWILIO_VERIFY_SERVICE_SID nor TWILIO_PHONE_NUMBER is configured.',
            'PROVIDER_NOT_CONFIGURED',
            503
          );
        }
      })();

      const result = await Promise.race([dispatchPromise, timeoutPromise]);
      clearTimeout(timeoutHandle);

      return {
        success: true,
        provider: 'twilio_verify',
        sid: result.sid || `twilio_${challengeId}`,
        status: result.status || 'delivered'
      };
    } catch (err) {
      clearTimeout(timeoutHandle);

      if (err instanceof PhoneVerificationError) {
        throw err;
      }

      // Map Twilio-specific error codes without leaking secrets or credentials
      const twilioCode = err.code || err.status;
      if (twilioCode === 21211 || twilioCode === 60200) {
        throw new PhoneVerificationError(
          'Invalid destination phone number. Please check the number and try again.',
          'INVALID_PHONE_NUMBER',
          400
        );
      }
      if (twilioCode === 20429 || twilioCode === 60203) {
        throw new PhoneVerificationError(
          'Twilio SMS rate limit reached. Please wait before requesting another code.',
          'PROVIDER_RATE_LIMITED',
          429
        );
      }
      if (twilioCode === 20003) {
        throw new PhoneVerificationError(
          'Twilio authentication failed. Check server configuration.',
          'PROVIDER_AUTH_ERROR',
          502
        );
      }

      throw new PhoneVerificationError(
        'Failed to deliver verification code via SMS provider. Please try again later.',
        'PROVIDER_DELIVERY_FAILED',
        502
      );
    }
  }
}

class PhoneVerificationService {
  constructor() {
    this.mockProvider = new MockVerifyProvider();
    this.twilioProvider = new TwilioVerifyProvider();
    // Default to mock provider
    this.activeProvider = this.mockProvider;
  }

  /**
   * Set active provider (e.g. 'mock' | 'twilio_verify' | custom instance)
   */
  setActiveProvider(providerNameOrInstance) {
    if (typeof providerNameOrInstance === 'string') {
      if (providerNameOrInstance === 'twilio_verify') {
        this.activeProvider = this.twilioProvider;
      } else {
        this.activeProvider = this.mockProvider;
      }
    } else if (providerNameOrInstance && typeof providerNameOrInstance.sendVerification === 'function') {
      this.activeProvider = providerNameOrInstance;
    }
    return this.activeProvider;
  }

  /**
   * Get active provider instance
   */
  getActiveProvider() {
    return this.activeProvider;
  }

  /**
   * Reset active provider back to MockVerifyProvider
   */
  resetDefaultProvider() {
    this.activeProvider = this.mockProvider;
  }

  /**
   * Normalize and validate phone numbers to E.164 format
   * Supports: +919876543210, 09876543210, 9876543210
   */
  normalizePhoneNumber(phone) {
    if (!phone || typeof phone !== 'string') {
      throw new PhoneVerificationError('Phone number is required', 'INVALID_PHONE_NUMBER', 400);
    }

    let cleaned = phone.replace(/[\s\-\(\)\.]/g, '');

    // Handle Indian numbers starting with 0
    if (/^0[6-9]\d{9}$/.test(cleaned)) {
      cleaned = `+91${cleaned.substring(1)}`;
    }
    // Handle 10-digit Indian numbers without country code
    else if (/^[6-9]\d{9}$/.test(cleaned)) {
      cleaned = `+91${cleaned}`;
    }
    // Handle numbers starting without + but with country code (e.g. 919876543210)
    else if (/^91[6-9]\d{9}$/.test(cleaned)) {
      cleaned = `+${cleaned}`;
    }

    // Validate standard E.164 format: + followed by 10 to 15 digits
    const e164Regex = /^\+[1-9]\d{9,14}$/;
    if (!e164Regex.test(cleaned)) {
      throw new PhoneVerificationError(
        'Invalid phone number format. Please provide a valid E.164 number (e.g. +919876543210)',
        'INVALID_PHONE_NUMBER',
        400
      );
    }

    return cleaned;
  }

  /**
   * Cryptographically secure 6-digit OTP generation
   */
  generateOtp() {
    return String(crypto.randomInt(100000, 1000000));
  }

  /**
   * Hash OTP with random salt
   * Never store plaintext OTP
   */
  hashOtp(otp) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(otp, salt, 32).toString('hex');
    return `${salt}:${hash}`;
  }

  /**
   * Constant-time verification of OTP against stored hash
   */
  verifyOtpHash(otp, storedSaltHash) {
    if (!otp || !storedSaltHash || !storedSaltHash.includes(':')) {
      return false;
    }

    try {
      const [salt, expectedHash] = storedSaltHash.split(':');
      const actualHash = crypto.scryptSync(otp, salt, 32).toString('hex');

      const expectedBuf = Buffer.from(expectedHash, 'hex');
      const actualBuf = Buffer.from(actualHash, 'hex');

      if (expectedBuf.length !== actualBuf.length) {
        return false;
      }

      return crypto.timingSafeEqual(expectedBuf, actualBuf);
    } catch {
      return false;
    }
  }

  /**
   * Create an OTP verification challenge
   * Applies rate-limiting, cooldown, and invalidates previous challenges
   */
  async createChallenge({ phoneNumber, userId = null }) {
    const normalizedPhone = this.normalizePhoneNumber(phoneNumber);
    const db = getDb();
    const now = new Date();
    const nowIso = now.toISOString();

    // 1. Check duplicate phone link if userId provided
    if (userId) {
      const existingUser = db.prepare(`
        SELECT id FROM users
        WHERE phone_number = ? AND phone_verified_at IS NOT NULL AND id != ?
      `).get(normalizedPhone, userId);

      if (existingUser) {
        throw new PhoneVerificationError(
          'This phone number is already linked to another account',
          'PHONE_ALREADY_LINKED',
          409
        );
      }
    }

    // 2. Rate-limiting & Cooldown check (60s minimum cooldown between OTPs)
    const recentChallenge = db.prepare(`
      SELECT created_at
      FROM phone_verifications
      WHERE phone_number = ? AND verified_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1
    `).get(normalizedPhone);

    if (recentChallenge) {
      const diffMs = now.getTime() - new Date(recentChallenge.created_at).getTime();
      if (diffMs < OTP_COOLDOWN_MS) {
        const remainingSeconds = Math.ceil((OTP_COOLDOWN_MS - diffMs) / 1000);
        throw new PhoneVerificationError(
          `Please wait ${remainingSeconds} seconds before requesting another verification code`,
          'RATE_LIMITED',
          429
        );
      }
    }

    // 3. Invalidate any previous unverified challenges for this phone or user
    db.prepare(`
      UPDATE phone_verifications
      SET expires_at = ?
      WHERE (phone_number = ? OR (user_id IS NOT NULL AND user_id = ?))
        AND verified_at IS NULL
    `).run(nowIso, normalizedPhone, userId);

    // 4. Generate and hash cryptographically secure OTP
    const otp = this.generateOtp();
    const otpHash = this.hashOtp(otp);
    const challengeId = `vch_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MS).toISOString();

    // 5. Persist verification challenge (stores ONLY salt:hash, never plaintext)
    db.prepare(`
      INSERT INTO phone_verifications (id, user_id, phone_number, otp_hash, attempts, max_attempts, expires_at, created_at)
      VALUES (?, ?, ?, ?, 0, ?, ?, ?)
    `).run(challengeId, userId, normalizedPhone, otpHash, MAX_ATTEMPTS, expiresAt, nowIso);

    // 6. Dispatch via provider abstraction
    await this.activeProvider.sendVerification({
      phoneNumber: normalizedPhone,
      otp,
      challengeId
    });

    return {
      success: true,
      challengeId,
      phoneNumber: normalizedPhone,
      expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000)
    };
  }

  /**
   * Verify submitted OTP against challenge
   * Single-use, attempt-limited, and expiry-checked
   */
  verifyOtp({ phoneNumber, otp, userId = null }) {
    const normalizedPhone = this.normalizePhoneNumber(phoneNumber);
    const cleanOtp = (otp || '').trim();

    if (!cleanOtp || cleanOtp.length !== 6 || !/^\d{6}$/.test(cleanOtp)) {
      throw new PhoneVerificationError('Verification code must be exactly 6 digits', 'INVALID_OTP_FORMAT', 400);
    }

    const db = getDb();
    const now = new Date();
    const nowIso = now.toISOString();

    // 1. Fetch the active unverified challenge
    let query = `
      SELECT * FROM phone_verifications
      WHERE phone_number = ? AND verified_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1
    `;
    const challenge = db.prepare(query).get(normalizedPhone);

    if (!challenge) {
      throw new PhoneVerificationError(
        'No active verification challenge found. Please request a new code.',
        'CHALLENGE_NOT_FOUND',
        400
      );
    }

    // 2. Check Expiry
    if (new Date(challenge.expires_at) < now) {
      throw new PhoneVerificationError(
        'Verification code has expired. Please request a new code.',
        'OTP_EXPIRED',
        400
      );
    }

    // 3. Check Attempt Limit
    if (challenge.attempts >= challenge.max_attempts) {
      throw new PhoneVerificationError(
        'Maximum verification attempts exceeded. Please request a new code.',
        'MAX_ATTEMPTS_EXCEEDED',
        429
      );
    }

    // 4. Increment attempt counter
    db.prepare(`
      UPDATE phone_verifications
      SET attempts = attempts + 1
      WHERE id = ?
    `).run(challenge.id);

    // 5. Constant-time verification
    const isValid = this.verifyOtpHash(cleanOtp, challenge.otp_hash);

    if (!isValid) {
      const remainingAttempts = Math.max(0, challenge.max_attempts - (challenge.attempts + 1));
      throw new PhoneVerificationError(
        `Invalid verification code. ${remainingAttempts} attempts remaining.`,
        'INVALID_OTP',
        400
      );
    }

    // 6. Mark challenge verified (Single-use, prevents replay attacks)
    db.prepare(`
      UPDATE phone_verifications
      SET verified_at = ?
      WHERE id = ?
    `).run(nowIso, challenge.id);

    // 7. Resolve bound user ID
    let boundUserId = userId || challenge.user_id;

    if (boundUserId) {
      // Link verified phone to user record
      db.prepare(`
        UPDATE users
        SET phone_number = ?, phone_verified_at = ?, updated_at = ?
        WHERE id = ?
      `).run(normalizedPhone, nowIso, nowIso, boundUserId);
    } else {
      // If verifying in an incoming call, find account already linked to this verified phone
      const linkedUser = db.prepare(`
        SELECT id FROM users
        WHERE phone_number = ? AND phone_verified_at IS NOT NULL
      `).get(normalizedPhone);

      if (linkedUser) {
        boundUserId = linkedUser.id;
      }
    }

    return {
      success: true,
      verified: true,
      phoneNumber: normalizedPhone,
      userId: boundUserId || null
    };
  }

  /**
   * Remove phone link from an authenticated user account
   */
  unlinkPhone(userId) {
    if (!userId) return false;
    const db = getDb();
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE users
      SET phone_number = NULL, phone_verified_at = NULL, updated_at = ?
      WHERE id = ?
    `).run(now, userId);

    return true;
  }

  /**
   * Find verified user by phone number
   */
  getVerifiedUserByPhone(phoneNumber) {
    try {
      const normalizedPhone = this.normalizePhoneNumber(phoneNumber);
      const db = getDb();
      return db.prepare(`
        SELECT id, name, email, phone_number, phone_verified_at
        FROM users
        WHERE phone_number = ? AND phone_verified_at IS NOT NULL
      `).get(normalizedPhone) || null;
    } catch {
      return null;
    }
  }
}

module.exports = {
  PhoneVerificationService: new PhoneVerificationService(),
  PhoneVerificationError,
  MockVerifyProvider,
  TwilioVerifyProvider
};
