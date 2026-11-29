const dotenv = require('dotenv');
const path = require('path');

// Load environment variables from .env file
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

// Production JWT secret validation
let jwtSecret = process.env.JWT_SECRET;
if (isProduction) {
  if (!jwtSecret || typeof jwtSecret !== 'string' || jwtSecret.trim() === '' || jwtSecret === 'your_jwt_secret_key_here') {
    throw new Error('Fatal Configuration Error: JWT_SECRET environment variable is required and must not be empty in production mode.');
  }
} else {
  jwtSecret = jwtSecret || 'vaani-ai-jwt-secret-key-2026-production-token';
}

const config = {
  port: parseInt(process.env.PORT, 10) || 5000,
  nodeEnv,
  isProduction,
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  maxRequestSize: process.env.MAX_REQUEST_SIZE || '50kb',
  maxMessageLength: parseInt(process.env.MAX_MESSAGE_LENGTH, 10) || 2000,
  supportedLanguages: ['en', 'hi', 'gu'],
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    model: process.env.GEMINI_MODEL || 'gemini-3.8-flash',
    historyLimit: parseInt(process.env.AI_HISTORY_LIMIT, 10) || 8
  },
  databasePath: process.env.DATABASE_PATH || path.resolve(__dirname, '../../data/vaani.sqlite'),
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID || '',
    authToken: process.env.TWILIO_AUTH_TOKEN || '',
    phoneNumber: process.env.TWILIO_PHONE_NUMBER || '',
    verifyServiceSid: process.env.TWILIO_VERIFY_SERVICE_SID || '',
    verifyEnabled: process.env.TWILIO_VERIFY_ENABLED === 'true',
    webhookBaseUrl: (process.env.TWILIO_WEBHOOK_BASE_URL || '').replace(/\/+$/, ''),
    isConfigured: !!(
      process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_ACCOUNT_SID.trim() !== '' &&
      process.env.TWILIO_AUTH_TOKEN.trim() !== '' &&
      !process.env.TWILIO_ACCOUNT_SID.includes('your_') &&
      !process.env.TWILIO_AUTH_TOKEN.includes('your_')
    )
  },
  googleCloudTts: {
    enabled: process.env.GOOGLE_CLOUD_TTS_ENABLED === 'true',
    voice: process.env.GOOGLE_CLOUD_TTS_VOICE || 'gu-IN-Standard-A',
    allowedVoices: ['gu-IN-Standard-A', 'gu-IN-Wavenet-A'],
    languageCode: 'gu-IN',
    maxTextLength: 1000,
    rateLimitMax: 15,
    rateLimitWindowMs: 60 * 1000 // 1 minute
  }
};

module.exports = config;
