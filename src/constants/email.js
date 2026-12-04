const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_OTP_VALIDITY_MS = 10 * 60 * 1000;

module.exports = { EMAIL_REGEX, EMAIL_OTP_VALIDITY_MS };
