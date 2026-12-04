const ApplicationError = require('../utils/ApplicationError');

function requireAdFields(title, subject, fee) {
  if (!title || !subject || !fee) {
    throw new ApplicationError('invalidInput', { message: 'Title, subject, and fee are required' });
  }
}

function validateClassMode(mode) {
  if (!['online', 'offline', 'both'].includes(mode)) {
    throw new ApplicationError('invalidInput', { message: 'Invalid class mode' });
  }
}

module.exports = {
  requireAdFields,
  validateClassMode,
};
