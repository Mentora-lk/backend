const { jsonEndpoint } = require('../middleware/endpoint');
const tutorCommunityService = require('../services/tutorCommunityService');

module.exports = {
  testRoute: (req, res) => {
    console.log('✅ Test route hit - authentication working');
    return res.json({ message: 'Tutor routes are working', user: req.user });
  },
  getCommunityById: jsonEndpoint((req) => tutorCommunityService.getCommunityById(req.params)),
  getCommunityPosts: jsonEndpoint((req) => tutorCommunityService.getCommunityPosts(req.params)),
  getCommunityMembers: jsonEndpoint((req) => tutorCommunityService.getCommunityMembers(req.params)),
  deleteCommunity: jsonEndpoint((req) => tutorCommunityService.deleteCommunity(req.params, req.user)),
  removeMember: jsonEndpoint((req) => tutorCommunityService.removeMember(req.params, req.user)),
  getCommunities: jsonEndpoint((req) => tutorCommunityService.getCommunities(req.user)),
  createCommunity: jsonEndpoint((req) => tutorCommunityService.createCommunity(req.body, req.user), 201),
  getPendingRequests: jsonEndpoint((req) => tutorCommunityService.getPendingRequests(req.user)),
  updateRequestStatus: jsonEndpoint((req) => tutorCommunityService.updateRequestStatus(req.body, req.params, req.app?.locals?.io)),
  createPost: jsonEndpoint((req) => tutorCommunityService.createPost(req.body, req.params, req.user, req.file, req.app?.locals?.io), 201),
  pinPost: jsonEndpoint((req) => tutorCommunityService.pinPost(req.body, req.params)),
  createDeadline: jsonEndpoint((req) => tutorCommunityService.createDeadline(req.body, req.params, req.app?.locals?.io), 201),
  downloadMaterial: jsonEndpoint((req) => tutorCommunityService.downloadMaterial(req.params, req.user)),
};
