const { jsonEndpoint } = require('../middleware/endpoint');
const userService = require('../services/userService');

module.exports = {
  getProfile: jsonEndpoint((req) => userService.getProfile(req.user)),
  updateProfile: jsonEndpoint((req) => userService.updateProfile(req.body, req.user, req.file)),
  getAllUsers: (_req, res) => res.json({ message: 'Get all users' }),
};
