const { jsonEndpoint } = require('../middleware/endpoint');
const tutorService = require('../services/tutorService');

module.exports = {
  getDashboardData: jsonEndpoint((req) => tutorService.getDashboardData(req.user)),
  getTutorRequests: jsonEndpoint((req) => tutorService.getTutorRequests(req.user)),
  getAllTutors: (_req, res) => res.json({ message: 'Get all tutors' }),
  getRevenueAnalytics: jsonEndpoint((req) => tutorService.getRevenueAnalytics(req.query, req.user)),
  addTransaction: jsonEndpoint((req) => tutorService.addTransaction(req.body, req.user), 201),
  deleteTransaction: jsonEndpoint((req) => tutorService.deleteTransaction(req.params, req.user)),
  getProfile: jsonEndpoint((req) => tutorService.getProfile(req.user)),
  updateProfile: jsonEndpoint((req) => tutorService.updateProfile(req.body, req.user)),
  updateProfilePicture: jsonEndpoint((req) => tutorService.updateProfilePicture(req.user, req.file)),
  getTodos: jsonEndpoint((req) => tutorService.getTodos(req.user)),
  addTodo: jsonEndpoint((req) => tutorService.addTodo(req.body, req.user), 201),
  updateTodoStatus: jsonEndpoint((req) => tutorService.updateTodoStatus(req.body, req.params, req.user)),
  deleteTodo: jsonEndpoint((req) => tutorService.deleteTodo(req.params, req.user)),
};
