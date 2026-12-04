const db = require('../config/db');

async function getDatabaseTime() {
  const result = await db.query('SELECT NOW()');
  return result.rows[0].now;
}

async function findDebugAccount(email) {
  const result = await db.query(
    'SELECT id, email, role, password_hash, created_at FROM users WHERE email = $1',
    [email]
  );
  return result.rows[0];
}

module.exports = { getDatabaseTime, findDebugAccount };
