// Runs once before any test file. Wipes and re-applies schema.sql
// against the dedicated test database (see .env.test), so every test
// run starts from a known, empty state.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.test') });
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

module.exports = async function globalSetup() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  await pool.query(sql);
  await pool.end();
};
