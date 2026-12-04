const ApplicationError = require('../utils/ApplicationError');

function validateCommunityId(communityId) {
  if (Number.isNaN(communityId)) {
    throw new ApplicationError('invalidInput', { message: 'Invalid community id' });
  }
}

function requireCommentContent(content) {
  if (typeof content !== 'string' || !content.trim()) {
    throw new ApplicationError('invalidInput', { message: 'Comment content is required.' });
  }
}

function requireAssignmentFile(file) {
  if (!file) {
    throw new ApplicationError('invalidInput', { message: 'No file uploaded.' });
  }
}

module.exports = {
  validateCommunityId,
  requireCommentContent,
  requireAssignmentFile,
};
