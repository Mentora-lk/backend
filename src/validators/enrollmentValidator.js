const ApplicationError = require('../utils/ApplicationError');
const { EMAIL_REGEX } = require('../constants/email');

// Shared required-field check for both creating and editing an enrollment's
// content fields. classId is validated separately by callers since it only
// applies to creation (the enrolled class isn't editable after the fact).
function validateEnrollmentFields({ fullName, email, phone, grade, selectedDay, selectedTime }) {
  if (!fullName || !email || !phone || !grade || !selectedDay || !selectedTime) {
    throw new ApplicationError('invalidInput', { message: 'Missing required enrollment fields' });
  }

  if (!EMAIL_REGEX.test(email)) {
    throw new ApplicationError('invalidInput', { message: 'Please provide a valid email address' });
  }

  const phoneDigits = phone.replace(/\D/g, '');
  if (phoneDigits.length < 9 || phoneDigits.length > 15) {
    throw new ApplicationError('invalidInput', { message: 'Please provide a valid phone number' });
  }
}

const VALID_STATUSES = ['approved', 'rejected', 'active', 'cancelled'];

function requireEnrollmentCourse(classId) {
  if (!classId) {
    throw new ApplicationError('invalidInput', { message: 'Missing required enrollment fields' });
  }
}

function validateEnrollmentStatus(status) {
  if (!VALID_STATUSES.includes(status)) {
    throw new ApplicationError('invalidInput', {
      message: `Status must be one of: ${VALID_STATUSES.join(', ')}`,
    });
  }
}

function requireTestEmailRecipient(email) {
  if (!email) {
    throw new ApplicationError('invalidInput', { message: 'Recipient email is required in the request body' });
  }
}

module.exports = {
  validateEnrollmentFields,
  requireEnrollmentCourse,
  validateEnrollmentStatus,
  requireTestEmailRecipient,
};
