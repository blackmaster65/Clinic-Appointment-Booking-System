// Models talk to the database and nothing else — no req/res, no
// business rules, just SQL in and rows out. Controllers decide what
// to do with the data.
const { query } = require('../config/db');

async function createUser({ fullName, email, passwordHash, role, phone }) {
  const result = await query(
    `INSERT INTO users (full_name, email, password_hash, role, phone)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, full_name, email, role, phone, created_at`,
    [fullName, email, passwordHash, role, phone || null]
  );
  return result.rows[0];
}

async function findByEmail(email) {
  const result = await query('SELECT * FROM users WHERE email = $1', [email]);
  return result.rows[0] || null;
}

async function findById(id) {
  const result = await query(
    'SELECT id, full_name, email, role, phone, is_active, created_at FROM users WHERE id = $1',
    [id]
  );
  return result.rows[0] || null;
}

module.exports = { createUser, findByEmail, findById };
