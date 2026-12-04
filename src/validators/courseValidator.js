const ApplicationError = require('../utils/ApplicationError');

function requireCourseFields(title, subject, fee) {
  if (!title || !subject || fee === undefined || fee === null || fee === '') {
    throw new ApplicationError('invalidInput', { message: 'Title, subject, and fee are required' });
  }
}

function validateReviewRating(rating) {
  if (!rating || rating < 1 || rating > 5) {
    throw new ApplicationError('invalidInput', { message: 'Rating must be 1-5' });
  }
}

function validateFee(fee) {
  if (fee !== undefined && fee !== null && (isNaN(Number(fee)) || Number(fee) < 0)) {
    throw new ApplicationError('invalidInput', { message: 'Fee must be a non-negative number' });
  }
}

function validateDaysPerMonth(daysPerMonth) {
  if (daysPerMonth !== undefined && daysPerMonth !== null && daysPerMonth !== '' &&
        (isNaN(Number(daysPerMonth)) || Number(daysPerMonth) < 0 || Number(daysPerMonth) > 31)) {
    throw new ApplicationError('invalidInput', { message: 'Days per month must be between 0 and 31' });
  }
}

function validateMonthlySpend(monthlySpend) {
  if (monthlySpend !== undefined && monthlySpend !== null && (isNaN(Number(monthlySpend)) || Number(monthlySpend) < 0)) {
    throw new ApplicationError('invalidInput', { message: 'Monthly spend must be a non-negative number' });
  }
}

module.exports = {
  requireCourseFields,
  validateReviewRating,
  validateFee,
  validateDaysPerMonth,
  validateMonthlySpend,
};
