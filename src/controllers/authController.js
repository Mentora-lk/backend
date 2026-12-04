const { jsonEndpoint } = require('../middleware/endpoint');
const authService = require('../services/authService');

module.exports = {
  registerStudent: jsonEndpoint((req) => authService.registerStudent(req.body), 201),
  registerTutor: jsonEndpoint((req) => authService.registerTutor(req.body, req.files), 201),
  loginUser: jsonEndpoint((req) => authService.loginUser(req.body)),
  loginWithGoogle: jsonEndpoint((req) => authService.loginWithGoogle(req.body)),
  deleteAccount: jsonEndpoint((req) => authService.deleteAccount(req.user)),
  googleVerifyForSignup: jsonEndpoint((req) => authService.googleVerifyForSignup(req.body)),
  forgotPassword: jsonEndpoint((req) => authService.forgotPassword(req.body)),
  resetPassword: jsonEndpoint((req) => authService.resetPassword(req.body)),
  sendEmailVerification: jsonEndpoint((req) => authService.sendEmailVerification(req.body)),
  verifyEmailCode: jsonEndpoint((req) => authService.verifyEmailCode(req.body)),
  tutorDashboard: (req, res) => res.json({ message: 'Welcome to the tutor dashboard', userId: req.user.id }),
  studentDashboard: (req, res) => res.json({ message: 'Welcome to the student dashboard!', userId: req.user.id }),
};
