const ApplicationError = require('../utils/ApplicationError');
const validators = require('../validators/adminAuthValidator');
const adminAuthRepository = require('../repositories/adminAuthRepository');
const { hashPassword, comparePassword } = require('../utils/passwordHash');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { sendResetEmail } = require('../utils/emailService');

const generateAdminToken = (id) => jwt.sign({ id, role: 'admin', purpose: 'admin_session' }, process.env.JWT_SECRET, { expiresIn: '7d' });

module.exports = {
  login: async (payload) => {
    const { email, password } = payload;
    validators.requireLoginCredentials(email, password);
    try {
      const result = await adminAuthRepository.findAdminByEmail(email);
      if (result.rows.length === 0) {
        throw new ApplicationError('unauthorized', { message: 'Invalid email or password' });
      }
      const admin = result.rows[0];
      const isMatch = await comparePassword(password, admin.password_hash);
      if (!isMatch) {
        throw new ApplicationError('unauthorized', { message: 'Invalid email or password' });
      }
      const token = generateAdminToken(admin.id);
      return { token, admin: { id: admin.id, fullName: admin.full_name, email: admin.email } };
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Login error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  register: async (payload) => {
    const { fullName, email, password, adminCode } = payload;
    validators.requireRegistrationFields(fullName, email, password, adminCode);
    validators.validateAdminEmail(email);
    validators.validateAdminPassword(password);
    if (!process.env.ADMIN_CODE || adminCode !== process.env.ADMIN_CODE) {
      throw new ApplicationError('forbidden', { message: 'Invalid admin access code' });
    }
    try {
      const exists = await adminAuthRepository.adminEmailExists(email);
      if (exists.rows.length > 0) {
        throw new ApplicationError('invalidInput', { message: 'Email already registered' });
      }
      const password_hash = await hashPassword(password);
      const result = await adminAuthRepository.insertAdmin(fullName, email, password_hash, adminCode);
      const admin = result.rows[0];
      const token = generateAdminToken(admin.id);
      return { token, admin: { id: admin.id, fullName: admin.full_name, email: admin.email } };
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Signup error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  forgotPassword: async (payload) => {
    const { email } = payload;
    validators.requireAdminEmail(email);
    validators.validateAdminEmail(email);
    try {
      const result = await adminAuthRepository.findAdminByEmail(email);
      if (result.rows.length === 0) {
        return { message: 'If that email exists, a reset link has been sent.' };
      }
      const admin = result.rows[0];
      // Generating a new token automatically invalidates any previous one for this admin,
      // since we overwrite reset_token / reset_token_expiry below.
      const resetToken = crypto.randomBytes(32).toString('hex');
      const expiry = new Date(Date.now() + 30 * 60 * 1000);

      await adminAuthRepository.saveAdminResetToken(resetToken, expiry, admin.id);

      await sendResetEmail(admin.email, resetToken);

      return { message: 'If that email exists, a reset link has been sent.' };
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Forgot password error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  resetPassword: async (payload) => {
    const { token, newPassword } = payload;
    validators.requirePasswordResetFields(token, newPassword);
    validators.validateAdminPassword(newPassword);
    try {
      const result = await adminAuthRepository.findAdminByActiveResetToken(token);
      if (result.rows.length === 0) {
        throw new ApplicationError('invalidInput', { message: 'Invalid or expired reset link' });
      }
      const admin = result.rows[0];
      const password_hash = await hashPassword(newPassword);

      await adminAuthRepository.resetAdminPassword(password_hash, admin.id);

      return { message: 'Password reset successful' };
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Reset password error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },
};
