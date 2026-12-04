const ApplicationError = require('../utils/ApplicationError');

function validateCommunityId(id) {
  if (isNaN(parseInt(id))) {
    throw new ApplicationError('notFound', { status: 'error', message: 'Community not found' });
  }
}

function validateMemberIds(id, memberId) {
  if (isNaN(parseInt(id)) || isNaN(parseInt(memberId))) {
    throw new ApplicationError('notFound', { status: 'error', message: 'Invalid IDs' });
  }
}

function validateMembershipStatus(status) {
  if (!['approved', 'declined'].includes(status)) {
    throw new ApplicationError('invalidInput', { status: 'error', message: 'Invalid status. Must be "approved" or "declined".' });
  }
}

function requirePostContent(uploadFile, content, poll_options) {
  if (!content && !uploadFile && !poll_options) {
    throw new ApplicationError('invalidInput', {
                    status: 'error',
                    message: 'Content, file, or poll is required'
                });
  }
}

module.exports = {
  validateCommunityId,
  validateMemberIds,
  validateMembershipStatus,
  requirePostContent,
};
