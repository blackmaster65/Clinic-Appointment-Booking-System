const logger = require('../config/logger');

/** 404 fallback for unmatched routes. */
function notFound(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

/**
 * Single place that turns thrown errors into JSON responses.
 * Recognizes a few common Postgres/JWT error shapes so callers get a
 * useful status code instead of a generic 500.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  logger.error(`${req.method} ${req.originalUrl} -> ${err.message}`);

  // Postgres unique_violation (e.g. double-booked slot, duplicate email)
  if (err.code === '23505') {
    return res.status(409).json({ error: 'That resource already exists or conflicts with an existing one.' });
  }
  // Postgres foreign_key_violation
  if (err.code === '23503') {
    return res.status(400).json({ error: 'Referenced resource does not exist.' });
  }

  const status = err.status || 500;
  return res.status(status).json({
    error: status === 500 ? 'Internal server error' : err.message,
  });
}

module.exports = { notFound, errorHandler };
