const ApplicationError = require('../utils/ApplicationError');

function validateTransactionType(type) {
  if (type !== 'income' && type !== 'outcome') {
    throw new ApplicationError('invalidInput', { message: "Type must be 'income' or 'outcome'" });
  }
}

function validateTransactionAmount(amount) {
  if (amount === undefined || amount === null || isNaN(Number(amount)) || Number(amount) < 0) {
    throw new ApplicationError('invalidInput', { message: 'Amount must be a non-negative number' });
  }
}

function requireProfileImage(uploadFile) {
  if (!uploadFile) {
    throw new ApplicationError('invalidInput', { message: 'No image file provided' });
  }
}

function requireTodoTask(task) {
  if (!task || !task.trim()) {
    throw new ApplicationError('invalidInput', { message: 'Task description is required' });
  }
}

function validateTodoDuration(durationMinutes) {
  if (durationMinutes !== undefined && durationMinutes !== null && durationMinutes !== '' &&
        (isNaN(Number(durationMinutes)) || Number(durationMinutes) < 0)) {
    throw new ApplicationError('invalidInput', { message: 'Duration must be a non-negative number of minutes' });
  }
}

function validateTodoStatus(status) {
  if (status !== 'pending' && status !== 'completed') {
    throw new ApplicationError('invalidInput', { message: "Status must be 'pending' or 'completed'" });
  }
}

module.exports = {
  validateTransactionType,
  validateTransactionAmount,
  requireProfileImage,
  requireTodoTask,
  validateTodoDuration,
  validateTodoStatus,
};
