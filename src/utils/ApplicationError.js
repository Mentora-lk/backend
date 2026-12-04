class ApplicationError extends Error {
  constructor(code, details) {
    super(typeof details === 'string' ? details : details.message);
    this.code = code;
    this.details = details;
  }
}

module.exports = ApplicationError;
