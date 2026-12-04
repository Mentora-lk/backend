const { jsonEndpoint } = require('../middleware/endpoint');
const adminAuthService = require('../services/adminAuthService');

module.exports = {
  login: jsonEndpoint((req) => adminAuthService.login(req.body)),
  register: jsonEndpoint((req) => adminAuthService.register(req.body), 201),
  forgotPassword: jsonEndpoint((req) => adminAuthService.forgotPassword(req.body)),
  resetPassword: jsonEndpoint((req) => adminAuthService.resetPassword(req.body)),
};
