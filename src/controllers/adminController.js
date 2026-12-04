const { jsonEndpoint } = require('../middleware/endpoint');
const adminService = require('../services/adminService');

module.exports = {
  triggerWeeklyReminders: jsonEndpoint(() => adminService.triggerWeeklyReminders()),
  getDashboard: jsonEndpoint(() => adminService.getDashboard()),
  getTutors: jsonEndpoint(() => adminService.getTutors()),
  createTutor: jsonEndpoint((req) => adminService.createTutor(req.body), 201),
  getStudents: jsonEndpoint(() => adminService.getStudents()),
  createStudent: jsonEndpoint((req) => adminService.createStudent(req.body), 201),
  getSessions: jsonEndpoint(() => adminService.getSessions()),
  createSession: jsonEndpoint((req) => adminService.createSession(req.body), 201),
  updateSessionStatus: jsonEndpoint((req) => adminService.updateSessionStatus(req.body, req.params)),
  getPayments: jsonEndpoint(() => adminService.getPayments()),
  getTutorPayments: jsonEndpoint(() => adminService.getTutorPayments()),
  getAds: jsonEndpoint(() => adminService.getAds()),
  createAd: jsonEndpoint((req) => adminService.createAd(req.body), 201),
  updateAdStatus: jsonEndpoint((req) => adminService.updateAdStatus(req.body, req.params)),
  getMe: jsonEndpoint((req) => adminService.getMe(req.user)),
  updateMe: jsonEndpoint((req) => adminService.updateMe(req.body, req.user)),
  changePassword: jsonEndpoint((req) => adminService.changePassword(req.body, req.user)),
};
