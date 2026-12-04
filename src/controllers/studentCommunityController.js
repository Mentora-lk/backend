const { jsonEndpoint } = require('../middleware/endpoint');
const studentCommunityService = require('../services/studentCommunityService');

module.exports = {
  discoverCommunities: jsonEndpoint((req) => studentCommunityService.discoverCommunities(req.query, req.user)),
  requestCommunityAccess: jsonEndpoint((req) => studentCommunityService.requestCommunityAccess(req.params, req.user, req.app?.locals?.io), 201),
  cancelCommunityRequest: jsonEndpoint((req) => studentCommunityService.cancelCommunityRequest(req.params, req.user, req.app?.locals?.io)),
  leaveCommunity: jsonEndpoint((req) => studentCommunityService.leaveCommunity(req.params, req.user, req.app?.locals?.io)),
  getMyPendingRequests: jsonEndpoint((req) => studentCommunityService.getMyPendingRequests(req.user)),
  getMyClasses: jsonEndpoint((req) => studentCommunityService.getMyClasses(req.user)),
  getCommunityStats: jsonEndpoint(() => studentCommunityService.getCommunityStats()),
  getMyDeadlines: jsonEndpoint((req) => studentCommunityService.getMyDeadlines(req.user)),
  getCommunityFeed: jsonEndpoint((req) => studentCommunityService.getCommunityFeed(req.params, req.user)),
  togglePostReaction: jsonEndpoint((req) => studentCommunityService.togglePostReaction(req.params, req.user)),
  downloadMaterial: jsonEndpoint((req) => studentCommunityService.downloadMaterial(req.params, req.user)),
  dismissDeclinedRequest: jsonEndpoint((req) => studentCommunityService.dismissDeclinedRequest(req.params, req.user)),
  getPostComments: jsonEndpoint((req) => studentCommunityService.getPostComments(req.params, req.user)),
  addPostComment: jsonEndpoint((req) => studentCommunityService.addPostComment(req.body, req.params, req.user), 201),
  deletePostComment: jsonEndpoint((req) => studentCommunityService.deletePostComment(req.params, req.user)),
  submitAssignment: jsonEndpoint((req) => studentCommunityService.submitAssignment(req.params, req.user, req.file), 201),
};
