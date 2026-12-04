const ApplicationError = require('../utils/ApplicationError');

function validateOtherUserId(otherId) {
  if (!otherId) {
    throw new ApplicationError('invalidInput', { status: 'error', message: 'Invalid userId' });
  }
}

function requireMessageContent(content) {
  if (!content || !content.trim()) {
    throw new ApplicationError('invalidInput', { status: 'error', message: 'Message content is required' });
  }
}

module.exports = {
  validateOtherUserId,
  requireMessageContent,
};
