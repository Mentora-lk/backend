const { jsonEndpoint } = require('../middleware/endpoint');
const courseService = require('../services/courseService');

module.exports = {
  getCourses: jsonEndpoint((req) => courseService.getCourses(req.query)),
  createCourse: jsonEndpoint((req) => courseService.createCourse(req.body, req.user, req.file), 201),
  deleteCourse: jsonEndpoint((req) => courseService.deleteCourse(req.params, req.user)),
  getCourseById: jsonEndpoint((req) => courseService.getCourseById(req.params)),
  getCourseReviews: jsonEndpoint((req) => courseService.getCourseReviews(req.params)),
  addReview: jsonEndpoint((req) => courseService.addReview(req.body, req.params, req.user), 201),
  updateCourse: jsonEndpoint((req) => courseService.updateCourse(req.body, req.params, req.user, req.file)),
  updateCourseFinancials: jsonEndpoint((req) => courseService.updateCourseFinancials(req.body, req.params, req.user)),
  getPlatformStats: jsonEndpoint(() => courseService.getPlatformStats()),
};
