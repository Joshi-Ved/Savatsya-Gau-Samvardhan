import logger from '../utils/logger.js';

/**
 * Global Error Handler Middleware
 * Catches all unhandled errors and returns a consistent JSON response.
 * In development, includes the stack trace for debugging.
 */

// eslint-disable-next-line no-unused-vars
export function globalErrorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || err.status || 500;
  let message = err.isOperational ? err.message : 'Internal server error';
  // Client mistakes should read as client errors, not as 500s
  if (err.type === 'entity.parse.failed') { statusCode = 400; message = 'Invalid JSON body'; }
  else if (err.type === 'entity.too.large') { statusCode = 413; message = 'Request body too large'; }
  else if (err.name === 'CastError') { statusCode = 404; message = 'Not found'; }
  else if (err.name === 'ValidationError') { statusCode = 400; message = err.message; }
  else if (err.name === 'MulterError') { statusCode = 400; message = err.message; }
  else if (err.message === 'Not allowed by CORS') { statusCode = 403; message = 'Origin not allowed'; }

  // Log the error using structured logger
  logger.error('http', `${req.method} ${req.originalUrl} — ${statusCode}: ${err.message}`);
  if (statusCode === 500) {
    logger.error('http', err.stack);
  }

  res.status(statusCode).json({
    error: message,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
}

/**
 * Custom operational error class.
 * Use this to throw predictable errors that should be forwarded to the client.
 * Example: throw new AppError('Product not found', 404);
 */
export class AppError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Wraps an async route handler so that rejected promises are forwarded to
 * Express's error-handling pipeline instead of crashing the process.
 *
 * Usage:
 *   router.get('/foo', asyncHandler(async (req, res) => { ... }));
 */
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
