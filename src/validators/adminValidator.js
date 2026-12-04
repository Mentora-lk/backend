const ApplicationError = require('../utils/ApplicationError');

function requireAccountFields(fullName, email, password) {
  if (!fullName || !email || !password) {
    throw new ApplicationError('invalidInput', { message: 'Full name, email and password are required' });
  }
}

function requireSessionFields(classId, studentId, fullName, selectedDay, selectedTime) {
  if (!classId || !studentId || !fullName || !selectedDay || !selectedTime) {
    throw new ApplicationError('invalidInput', { message: 'Class ID, Student ID, name, day and time are required' });
  }
}

function requireSessionStatus(status) {
  if (!status) {
    throw new ApplicationError('invalidInput', { message: 'Status is required' });
  }
}

function requireAdvertisementFields(tutorId, title) {
  if (!tutorId || !title) {
    throw new ApplicationError('invalidInput', { message: 'Tutor and title are required' });
  }
}

function requireAdminFullName(fullName) {
  if (!fullName || !fullName.trim()) {
    throw new ApplicationError('invalidInput', { message: 'Full name is required' });
  }
}

function requirePasswordChangeFields(currentPassword, newPassword) {
  if (!currentPassword || !newPassword) {
    throw new ApplicationError('invalidInput', { message: 'Current and new password are required' });
  }
}

function validateNewPassword(newPassword) {
  if (newPassword.length < 8) {
    throw new ApplicationError('invalidInput', { message: 'New password must be at least 8 characters' });
  }
}

module.exports = {
  requireAccountFields,
  requireSessionFields,
  requireSessionStatus,
  requireAdvertisementFields,
  requireAdminFullName,
  requirePasswordChangeFields,
  validateNewPassword,
};
