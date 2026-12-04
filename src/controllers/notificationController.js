const { jsonEndpoint } = require('../middleware/endpoint');
const notificationService = require('../services/notificationService');

module.exports = {
  getNotifications: jsonEndpoint((req) => notificationService.getNotifications(req.query, req.user)),
  getUnreadCount: jsonEndpoint((req) => notificationService.getUnreadCount(req.user)),
  markAsRead: jsonEndpoint((req) => notificationService.markAsRead(req.params, req.user)),
  markAllAsRead: jsonEndpoint((req) => notificationService.markAllAsRead(req.user)),
};
