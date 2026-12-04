const { jsonEndpoint } = require('../middleware/endpoint');
const enrollmentService = require('../services/enrollmentService');

module.exports = {
  createEnrollment: jsonEndpoint((req) => enrollmentService.createEnrollment(req.body, req.user, req.app?.locals?.io), 201),
  getMyEnrollments: jsonEndpoint((req) => enrollmentService.getMyEnrollments(req.query, req.user)),
  getMySchedule: jsonEndpoint((req) => enrollmentService.getMySchedule(req.user)),
  updateEnrollmentStatus: jsonEndpoint((req) => enrollmentService.updateEnrollmentStatus(req.body, req.params, req.app?.locals?.io)),
  deleteEnrollment: jsonEndpoint((req) => enrollmentService.deleteEnrollment(req.params, req.user, req.app?.locals?.io)),
  getEnrollmentById: jsonEndpoint((req) => enrollmentService.getEnrollmentById(req.params, req.user)),
  updateEnrollmentDetails: jsonEndpoint((req) => enrollmentService.updateEnrollmentDetails(req.body, req.params, req.user)),
  testEnrollmentEmail: jsonEndpoint((req) => enrollmentService.testEnrollmentEmail(req.body)),
};
