const { jsonEndpoint } = require('../middleware/endpoint');
const studentService = require('../services/studentService');

module.exports = {
  getProfile: jsonEndpoint((req) => studentService.getProfile(req.user)),
  updateProfile: jsonEndpoint((req) => studentService.updateProfile(req.body, req.user, req.file)),
};
