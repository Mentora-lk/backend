const { pool } = require('../config/db');

const findAdminByEmail = (email) => {
  return pool.query('SELECT * FROM admins WHERE email = $1', [email]);
};

const adminEmailExists = (email) => {
  return pool.query('SELECT id FROM admins WHERE email = $1', [email]);
};

const insertAdmin = (fullName, email, passwordHash, adminCode) => {
  return pool.query(
    'INSERT INTO admins (full_name, email, password_hash, admin_code) VALUES ($1, $2, $3, $4) RETURNING *',
    [fullName, email, passwordHash, adminCode]
  );
};

const saveAdminResetToken = (token, expiresAt, adminId) => {
  return pool.query(
    'UPDATE admins SET reset_token = $1, reset_token_expiry = $2 WHERE id = $3',
    [token, expiresAt, adminId]
  );
};

const findAdminByActiveResetToken = (token) => {
  return pool.query('SELECT * FROM admins WHERE reset_token = $1 AND reset_token_expiry > NOW()', [token]);
};

const resetAdminPassword = (passwordHash, adminId) => {
  return pool.query(
    'UPDATE admins SET password_hash = $1, reset_token = NULL, reset_token_expiry = NULL WHERE id = $2',
    [passwordHash, adminId]
  );
};

module.exports = {
  findAdminByEmail,
  adminEmailExists,
  insertAdmin,
  saveAdminResetToken,
  findAdminByActiveResetToken,
  resetAdminPassword,
};
