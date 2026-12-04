const ApplicationError = require('../utils/ApplicationError');
const { EMAIL_REGEX } = require('../constants/email');

function requireLoginCredentials(email, password) {
  if (!email || !password) {
    throw new ApplicationError('invalidInput', { message: 'Email and password are required' });
  }
}

function requireRegistrationFields(fullName, email, password, adminCode) {
  if (!fullName || !email || !password || !adminCode) {
    throw new ApplicationError('invalidInput', { message: 'All fields are required' });
  }
}

function validateAdminEmail(email) {
  if (!EMAIL_REGEX.test(email)) {
    throw new ApplicationError('invalidInput', { message: 'Please enter a valid email address' });
  }
}

function validateAdminPassword(password) {
  if (password.length < 8) {
    throw new ApplicationError('invalidInput', { message: 'Password must be at least 8 characters' });
  }
}

function requireAdminEmail(email) {
  if (!email) {
    throw new ApplicationError('invalidInput', { message: 'Email is required' });
  }
}

function requirePasswordResetFields(token, newPassword) {
  if (!token || !newPassword) {
    throw new ApplicationError('invalidInput', { message: 'Token and new password are required' });
  }
}

module.exports = {
  requireLoginCredentials,
  requireRegistrationFields,
  validateAdminEmail,
  validateAdminPassword,
  requireAdminEmail,
  requirePasswordResetFields,
};
