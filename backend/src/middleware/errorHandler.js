const config = require('../config/env');

/**
 * 404 Not Found Middleware
 */
const notFoundHandler = (req, res, _next) => {
  res.status(404).json({
    success: false,
    error: {
      message: `Endpoint ${req.method} ${req.originalUrl} not found`,
      code: 'ROUTE_NOT_FOUND'
    }
  });
};

/**
 * Centralized Error Handling Middleware
 */
const errorHandler = (err, _req, res, _next) => {
  // CORS Error
  if (err.message && err.message.startsWith('CORS blocked')) {
    return res.status(403).json({
      success: false,
      error: {
        message: err.message,
        code: 'CORS_ERROR'
      }
    });
  }

  // JSON Body Parser Syntax Error
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      error: {
        message: 'Malformed JSON payload in request body',
        code: 'INVALID_JSON'
      }
    });
  }

  // Payload Too Large Error (Safe size limits)
  if (err.type === 'entity.too.large' || err.status === 413) {
    return res.status(413).json({
      success: false,
      error: {
        message: `Request payload exceeds size limit (${config.maxRequestSize})`,
        code: 'PAYLOAD_TOO_LARGE'
      }
    });
  }

  // Custom Application Error or Upstream Service Error
  const errMsg = (err && err.message) ? err.message : '';
  const isQuotaExhausted =
    err.code === 'QUOTA_EXCEEDED' ||
    err.status === 429 ||
    err.statusCode === 429 ||
    errMsg.includes('RESOURCE_EXHAUSTED') ||
    errMsg.toLowerCase().includes('quota exceeded') ||
    errMsg.toLowerCase().includes('rate limit');

  const statusCode = isQuotaExhausted
    ? 429
    : (err.statusCode || err.status || 500);

  const isServerFault = statusCode >= 500;

  let errorCode = err.code;
  if (!errorCode) {
    if (isQuotaExhausted) {
      errorCode = 'QUOTA_EXCEEDED';
    } else {
      errorCode = isServerFault ? 'INTERNAL_SERVER_ERROR' : 'APPLICATION_ERROR';
    }
  }

  const response = {
    success: false,
    error: {
      message: isServerFault && config.isProduction
        ? 'Internal Server Error'
        : (err.message || 'An unexpected error occurred'),
      code: errorCode
    }
  };

  // Stack traces are strictly hidden in production
  if (!config.isProduction && err.stack) {
    response.error.stack = err.stack;
  }

  return res.status(statusCode).json(response);
};

module.exports = {
  notFoundHandler,
  errorHandler
};
