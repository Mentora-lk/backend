// Student Community Routes
const express = require('express');
const multer = require('multer');
const {
  discoverCommunities,
  requestCommunityAccess,
  cancelCommunityRequest,
  leaveCommunity,
  getMyPendingRequests,
  getMyClasses,
  getMyDeadlines,
  getCommunityStats,
  getCommunityFeed,
  togglePostReaction,
  downloadMaterial,
  dismissDeclinedRequest,
  getPostComments,
  addPostComment,
  deletePostComment,
  submitAssignment,
} = require('../controllers/studentCommunityController');
const { protect } = require('../middleware/authMiddleware');
const { restrictTo } = require('../middleware/roleMiddleware');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// All routes below require a valid JWT and the 'student' role
router.use(protect, restrictTo('student'));

// ── Discovery & Access ────────────────────────────────────────────────────────
// GET  /api/student/communities/discover         (optional ?tag=Physics)
// POST /api/student/communities/:id/request
router.get('/communities/discover', discoverCommunities);
router.post('/communities/:id/request', requestCommunityAccess);
router.delete('/communities/:id/request', cancelCommunityRequest);
// DELETE /api/student/communities/:id/leave — exits an approved membership
// (distinct from cancelling a still-pending request above).
router.delete('/communities/:id/leave', leaveCommunity);
router.get('/communities/my-requests', getMyPendingRequests);

// ── Dashboard ─────────────────────────────────────────────────────────────────
// GET  /api/student/communities/my-classes
// GET  /api/student/deadlines
router.get('/communities/my-classes', getMyClasses);
router.get('/communities/stats', getCommunityStats);
router.get('/deadlines', getMyDeadlines);

// ── Feed & Engagement ─────────────────────────────────────────────────────────
// GET  /api/student/communities/:id/feed
// POST /api/student/posts/:id/react
router.get('/communities/:id/feed', getCommunityFeed);
router.post('/posts/:id/react', togglePostReaction);

// ── Material Download ─────────────────────────────────────────────────────────
// GET  /api/student/posts/:id/download
router.get('/posts/:id/download', downloadMaterial);

router.delete('/communities/:id/request/declined', dismissDeclinedRequest);
router.get('/posts/:id/comments', getPostComments);
router.post('/posts/:id/comments', addPostComment);
router.delete('/posts/:postId/comments/:commentId', deletePostComment);
router.post('/deadlines/:id/submit', upload.single('file'), submitAssignment);

module.exports = router;
