const ApplicationError = require('../utils/ApplicationError');

function requireStudentPassword(password) {
  if (!password) {
    throw new ApplicationError('invalidInput', { message: 'Password is required' });
  }
}

function requireTutorRegistrationFields(fullName, ticket, email, password) {
  if (!fullName || (!ticket && (!email || !password))) {
    throw new ApplicationError('invalidInput', { message: 'Email, password and full name are required' });
  }
}

function requireGoogleIdToken(idToken) {
  if (!idToken) {
    throw new ApplicationError('invalidInput', { message: 'Google ID token is required' });
  }
}

function requireEmail(email) {
  if (!email) {
    throw new ApplicationError('invalidInput', { message: 'Email is required' });
  }
}

function requireVerificationCode(otp) {
  if (!otp) {
    throw new ApplicationError('invalidInput', { message: 'Verification code is required' });
  }
}

function validateResetPassword(newPassword) {
  if (!newPassword || newPassword.length < 8) {
    throw new ApplicationError('invalidInput', { message: 'Password must be at least 8 characters long' });
  }
}

module.exports = {
  requireStudentPassword,
  requireTutorRegistrationFields,
  requireGoogleIdToken,
  requireEmail,
  requireVerificationCode,
  validateResetPassword,
};
