// Central PostgreSQL connection pool.
// Every model imports `query` from here instead of creating its own
// client, so we get one shared, reusable pool for the whole app.
const { Pool } = require('pg');
const logger = require('./logger');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

pool.on('error', (err) => {
  // A background/idle client crashed — log it, don't crash the process.
  logger.error(`Unexpected PostgreSQL pool error: ${err.message}`);
});

/**
 * Run a single SQL query using the shared pool.
 * @param {string} text - parameterized SQL (use $1, $2, ... placeholders)
 * @param {Array} params
 */
async function query(text, params) {
  const start = Date.now();
  const result = await pool.query(text, params);
  const duration = Date.now() - start;
  logger.debug(`query executed { text: '${text}', duration: ${duration}ms, rows: ${result.rowCount} }`);
  return result;
}

/**
 * Get a dedicated client for multi-statement transactions.
 * Caller is responsible for BEGIN / COMMIT / ROLLBACK / release().
 */
async function getClient() {
  const client = await pool.connect();
  return client;
}

module.exports = { pool, query, getClient };
