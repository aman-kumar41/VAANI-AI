const config = require('../config/env');

const startTime = Date.now();

/**
 * Health Check Controller
 * GET /api/health
 */
const getHealth = (_req, res) => {
  const uptimeSeconds = Math.floor((Date.now() - startTime) / 1000);

  res.status(200).json({
    success: true,
    data: {
      service: 'Vaani AI Backend API',
      status: 'operational',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      uptimeSeconds,
      environment: config.nodeEnv,
      storage: 'SQLite persistent database (conversations & messages)',
      supportedLanguages: config.supportedLanguages,
      aiEngine: 'simulated (no real AI or telephony connected)'
    }
  });
};

module.exports = {
  getHealth
};
