const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const path = require('path');
const fs = require('fs');
const config = require('./src/config/env');
const corsOptions = require('./src/config/cors');
const apiRoutes = require('./src/routes');
const { notFoundHandler, errorHandler } = require('./src/middleware/errorHandler');

const app = express();

// Configure Express reverse proxy trust safely for production HTTPS deployment (Task 1)
if (config.isProduction) {
  app.set('trust proxy', 1);
}

// Disable x-powered-by header for security
app.disable('x-powered-by');

// Basic security response headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  next();
});

// Enable CORS for trusted local frontend origins
app.use(cors(corsOptions));

// Safe payload size limits (50kb default)
app.use(express.json({ limit: config.maxRequestSize }));
app.use(express.urlencoded({ extended: true, limit: config.maxRequestSize }));
app.use(cookieParser());

// Request Logger (Logs method, URL, status code, latency - NEVER logs sensitive body content)
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${duration}ms)`);
  });
  next();
});

// Mount API routes strictly under /api first
app.use('/api', apiRoutes);

// Production Frontend Static Asset Serving & SPA Routing (Task 3)
if (config.isProduction) {
  const frontendDist = path.resolve(__dirname, '../frontend/dist');

  if (!fs.existsSync(frontendDist)) {
    console.error('DEPLOYMENT WARNING: frontend/dist directory does not exist. Run "npm run build" in frontend.');
    app.use((req, res, next) => {
      if (!req.path.startsWith('/api')) {
        return res.status(503).json({
          success: false,
          error: {
            message: 'Frontend production build is missing. Please run "npm run build" in the frontend directory.',
            code: 'FRONTEND_NOT_BUILT'
          }
        });
      }
      next();
    });
  } else {
    // Serve static assets from frontend/dist (excluding private backend paths)
    app.use(express.static(frontendDist));

    // SPA fallback: Return index.html for all non-API GET routes (e.g. /dashboard, /tasks, /conversations)
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) {
        return next();
      }
      const indexPath = path.join(frontendDist, 'index.html');
      if (fs.existsSync(indexPath)) {
        return res.sendFile(indexPath);
      }
      return next();
    });
  }
} else {
  // Root welcome route in development mode
  app.get('/', (_req, res) => {
    res.status(200).json({
      success: true,
      message: 'Vaani AI Backend API is active',
      docs: {
        health: 'GET /api/health',
        conversations: 'GET /api/conversations, POST /api/conversations',
        aiChat: 'POST /api/ai/chat, GET /api/ai/status'
      }
    });
  });
}

// 404 handler for unmatched routes (all unmatched /api routes in prod & dev, or unmatched non-api routes in dev)
app.use(notFoundHandler);

// Centralized error handler
app.use(errorHandler);

// Start server if not imported as module
if (require.main === module) {
  const server = app.listen(config.port, () => {
    console.log(`===============================================`);
    console.log(`🚀 Vaani AI Backend running on port ${config.port}`);
    console.log(`📍 Environment: ${config.nodeEnv}`);
    console.log(`🔒 Allowed CORS: ${config.corsOrigin}`);
    console.log(`📡 Health Check: http://localhost:${config.port}/api/health`);
    console.log(`💬 Conversations: http://localhost:${config.port}/api/conversations`);
    console.log(`===============================================`);
  });

  // Graceful shutdown
  const handleShutdown = (signal) => {
    console.log(`\n[${signal}] Shutting down server gracefully...`);
    server.close(() => {
      console.log('HTTP server closed.');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
  process.on('SIGINT', () => handleShutdown('SIGINT'));
}

module.exports = app;
