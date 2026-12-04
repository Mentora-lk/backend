const { jsonEndpoint } = require('../middleware/endpoint');
const messageService = require('../services/messageService');

module.exports = {
  getContacts: jsonEndpoint((req) => messageService.getContacts(req.user)),
  getUnreadCount: jsonEndpoint((req) => messageService.getUnreadCount(req.user)),
  getMessages: jsonEndpoint((req) => messageService.getMessages(req.params, req.user, req.app?.locals?.io)),
  sendMessage: jsonEndpoint((req) => messageService.sendMessage(req.body, req.params, req.user, req.app?.locals?.io), 201),
};
