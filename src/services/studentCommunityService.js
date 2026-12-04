const ApplicationError = require('../utils/ApplicationError');
const validators = require('../validators/studentCommunityValidator');
const studentCommunityRepository = require('../repositories/studentCommunityRepository');
const { uploadToCloudinary } = require('../utils/cloudinaryUpload');
const { toDownloadUrl } = require('../utils/cloudinaryDownloadUrl');
const { createNotification } = require('./notificationService');

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/student/communities/discover
// Returns communities the student has NOT joined, with optional ?tag= filter.
// ─────────────────────────────────────────────────────────────────────────────
const discoverCommunities = async (filters, actor) => {
  const studentId = actor.id;
  const { tag } = filters;

  const result = await studentCommunityRepository.listDiscoverableCommunities(studentId, tag);
  return result.rows;
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/student/communities/:id/request
// Creates a membership request with status = 'pending'.
// ─────────────────────────────────────────────────────────────────────────────
const requestCommunityAccess = async (routeParams, actor, io) => {
  const studentId = actor.id;
  const communityId = parseInt(routeParams.id, 10);

  // Guard: community must exist
  const communityCheck = await studentCommunityRepository.findCommunityId(communityId);
  if (communityCheck.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'Community not found' });
  }

  // Guard: block only if there's an ACTIVE (pending/approved) request.
  // A prior declined request should not block a fresh request — remove the
  // stale declined row so the INSERT below can create a clean new one.
  const existing = await studentCommunityRepository.findMembership(communityId, studentId);
  if (existing.rows.length > 0) {
    const currentStatus = existing.rows[0].status;
    if (currentStatus === 'pending' || currentStatus === 'approved') {
      throw new ApplicationError('conflict', {
        message: `You already have a membership request with status: ${currentStatus}`,
      });
    }
    // currentStatus === 'declined' — clear the stale row before re-requesting
    await studentCommunityRepository.deleteMembership(existing.rows[0].id);
  }

  const result = await studentCommunityRepository.insertPendingMembership(communityId, studentId);

  // Notify the community's tutor in real time (same shape as
  // tutorCommunityController.getPendingRequests) so their "Student
  // Requests" widget updates without a refresh.
  const notifyResult = await studentCommunityRepository.findMembershipNotification(result.rows[0].id);
  const requestData = notifyResult.rows[0];

  if (io && requestData) {
    io.to(`user:${requestData.tutor_id}`).emit('new_membership_request', requestData);
  }

  // ── Notify tutor in-app (real-time via socket + persisted bell row) ────
  if (requestData) {
    try {
      await createNotification({
        io,
        userId: requestData.tutor_id,
        type: 'community_join_request',
        title: 'New community join request',
        body: `${requestData.student_name} requested to join "${requestData.community_name}"`,
        related: {
          related_membership_id: requestData.membership_id,
          related_community_id: requestData.community_id,
        },
      });
    } catch (notifErr) {
      // A notification failure must not fail the membership request itself.
      console.warn('⚠️ Notification creation failed:', notifErr.message);
    }
  }

  return {
    message: 'Request submitted successfully',
    membership: result.rows[0],
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/student/communities/:id/request
// Cancels (withdraws) the caller's own PENDING membership request.
// Does NOT allow cancelling an already-approved or already-declined membership.
// ─────────────────────────────────────────────────────────────────────────────
const cancelCommunityRequest = async (routeParams, actor, io) => {
  const studentId = actor.id;
  const communityId = parseInt(routeParams.id, 10);

  const result = await studentCommunityRepository.cancelPendingMembership(communityId, studentId);

  if (result.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'No pending request found for this community' });
  }

  // Tell the tutor's Requests page in real time so a cancelled request
  // disappears from their list immediately instead of only on their next
  // manual refresh.

  if (io) {
    io.to(`user:${result.rows[0].tutor_id}`).emit('community_request_cancelled', {
      membershipId: result.rows[0].id,
    });
  }

  return { message: 'Request cancelled successfully' };
};

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/student/communities/:id/leave
// Leaves a community the caller has already been APPROVED into. This is the
// counterpart to cancelCommunityRequest above: that one withdraws a still-
// pending request, this one exits an active membership. Keeping them separate
// means neither can silently do the other's job — a student can't "leave" a
// community they were never accepted into, and cancelling a request can't
// quietly drop an approved membership.
// ─────────────────────────────────────────────────────────────────────────────
const leaveCommunity = async (routeParams, actor, io) => {
  const studentId = actor.id;
  const communityId = parseInt(routeParams.id, 10);

  validators.validateCommunityId(communityId);

  const result = await studentCommunityRepository.deleteApprovedMembership(communityId, studentId);

  if (result.rows.length === 0) {
    // Distinguish "never a member" from "still only pending", since the fix
    // differs: the latter should be cancelled, not left.
    const pending = await studentCommunityRepository.findPendingMembership(communityId, studentId);

    if (pending.rows.length > 0) {
      throw new ApplicationError('conflict', {
        message: 'Your request for this community is still pending — cancel the request instead.',
      });
    }

    throw new ApplicationError('notFound', { message: 'You are not a member of this community' });
  }

  // Tell the tutor's dashboard so their member list and count update without
  // a refresh, mirroring how membership requests are pushed on creation.
  const communityResult = await studentCommunityRepository.findCommunityTutor(communityId);

  if (io && communityResult.rows.length > 0) {
    io.to(`user:${communityResult.rows[0].tutor_id}`).emit('community_member_left', {
      community_id: communityId,
      community_name: communityResult.rows[0].name,
      student_id: studentId,
    });
  }

  return { message: 'You have left the community' };
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/student/communities/my-requests
// Returns the student's own PENDING membership requests, with community info.
// Needed because discoverCommunities deliberately excludes pending/approved
// communities — without this, a requested community just disappears from the
// UI on refresh with no way to see it's pending or cancel it.
// ─────────────────────────────────────────────────────────────────────────────
const getMyPendingRequests = async (actor) => {
  const studentId = actor.id;

  const result = await studentCommunityRepository.listStudentRequests(studentId);

  return result.rows;
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/student/communities/my-classes
// Returns communities where the student's membership is 'approved'.
// ─────────────────────────────────────────────────────────────────────────────
const getMyClasses = async (actor) => {
  const studentId = actor.id;

  const result = await studentCommunityRepository.listStudentCommunities(studentId);

  return result.rows;
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/student/communities/stats
// Platform-wide community activity numbers for the Discover sidebar — replaces
// hardcoded filler ("4,850 active students / 156 posts today / 1.2K resources")
// that used to be shown regardless of real activity.
// ─────────────────────────────────────────────────────────────────────────────
const getCommunityStats = async () => {
  const result = await studentCommunityRepository.getCommunityStatistics();

  return result.rows[0];
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/student/deadlines
// Returns upcoming deadlines from all approved communities, ordered by due_date.
// ─────────────────────────────────────────────────────────────────────────────
const getMyDeadlines = async (actor) => {
  const studentId = actor.id;

  const result = await studentCommunityRepository.listStudentDeadlines(studentId);

  return result.rows;
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/student/communities/:id/feed
// Returns posts for a community. Student must be an approved member.
// ─────────────────────────────────────────────────────────────────────────────
const getCommunityFeed = async (routeParams, actor) => {
  const studentId = actor.id;
  const communityId = parseInt(routeParams.id, 10);

  // Access check — student must be an approved member
  const memberCheck = await studentCommunityRepository.findApprovedMembership(communityId, studentId);

  if (memberCheck.rows.length === 0) {
    throw new ApplicationError('forbidden', { message: 'You are not an approved member of this community' });
  }

  // Fetch posts, pinned ones first, then by newest
  const result = await studentCommunityRepository.listCommunityFeed(studentId, communityId);

  return result.rows;
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/student/posts/:id/react
// Toggles a reaction (like) on a post.
// - If the student HAS already reacted → removes the reaction (unlike)
// - If the student has NOT reacted     → inserts a new reaction (like)
// ─────────────────────────────────────────────────────────────────────────────
const togglePostReaction = async (routeParams, actor) => {
  const studentId = actor.id;
  const postId = parseInt(routeParams.id, 10);

  // Guard: post must exist
  const postCheck = await studentCommunityRepository.findPostId(postId);
  if (postCheck.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'Post not found' });
  }

  // Check for existing reaction
  const existing = await studentCommunityRepository.findReaction(postId, studentId);

  let reacted;

  if (existing.rows.length > 0) {
    // Already reacted → remove (toggle off)
    await studentCommunityRepository.deleteReaction(postId, studentId);
    reacted = false;
  } else {
    // Not yet reacted → insert (toggle on)
    await studentCommunityRepository.insertReaction(postId, studentId);
    reacted = true;
  }

  // Return updated reaction count
  const countResult = await studentCommunityRepository.countPostReactions(postId);

  return {
    reacted,
    reactionCount: parseInt(countResult.rows[0].count),
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/student/posts/:id/download
// Returns download URL for material attached to a post.
// Student must be an approved member of the community to download.
// ─────────────────────────────────────────────────────────────────────────────
const downloadMaterial = async (routeParams, actor) => {
  const studentId = actor.id;
  const postId = parseInt(routeParams.id, 10);

  // Fetch post details with community info
  const postResult = await studentCommunityRepository.findPostMaterial(postId);

  if (postResult.rows.length === 0) {
    throw new ApplicationError('notFound', { status: 'error', message: 'Post not found' });
  }

  const post = postResult.rows[0];

  if (!post.media_url) {
    throw new ApplicationError('notFound', { status: 'error', message: 'No material attached to this post' });
  }

  // Verify student is an approved member of the community
  const memberCheck = await studentCommunityRepository.findApprovedMembership(post.community_id, studentId);

  if (memberCheck.rows.length === 0) {
    throw new ApplicationError('forbidden', {
      status: 'error',
      message: 'You do not have permission to download this material'
    });
  }

  // fl_attachment so the CDN sends Content-Disposition: attachment — a bare
  // Cloudinary URL renders inline in the browser instead of saving.
  return {
    status: 'success',
    data: {
      download_url: toDownloadUrl(post.media_url),
      view_url: post.media_url,
      message: 'Click the URL to download the material'
    }
  };
};

const dismissDeclinedRequest = async (routeParams, actor) => {
  const studentId = actor.id;
  const communityId = parseInt(routeParams.id, 10);

  const result = await studentCommunityRepository.dismissDeclinedMembership(communityId, studentId);

  if (result.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'No declined request found for this community.' });
  }

  return { message: 'Declined request dismissed.' };
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/student/posts/:id/comments
// Returns all comments for a post, with author info.
// ─────────────────────────────────────────────────────────────────────────────
const getPostComments = async (routeParams, actor) => {
  const postId = parseInt(routeParams.id, 10);

  const membership = await studentCommunityRepository.findPostMembership(postId, actor.id, 'approved');
  if (!membership.rowCount) throw new ApplicationError('notFound', { message: 'Post not found.' });

  const result = await studentCommunityRepository.listPostComments(postId);

  return result.rows;
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/student/posts/:id/comments
// Adds a comment to a post.
// ─────────────────────────────────────────────────────────────────────────────
const addPostComment = async (payload, routeParams, actor) => {
  const authorId = actor.id;
  const postId   = parseInt(routeParams.id, 10);
  const { content } = payload;

  validators.requireCommentContent(content);

  const membership = await studentCommunityRepository.findPostMembership(postId, actor.id, 'approved');
  if (!membership.rowCount) throw new ApplicationError('notFound', { message: 'Post not found.' });

  const result = await studentCommunityRepository.insertPostComment(postId, authorId, content.trim());

  const comment = result.rows[0];

  // Fetch author info for the response
  const authorInfo = await studentCommunityRepository.findCommentAuthor(authorId);

  return { ...comment, ...authorInfo.rows[0] };
};

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/student/posts/:postId/comments/:commentId
// Deletes a comment — only the comment author may do this.
// ─────────────────────────────────────────────────────────────────────────────
const deletePostComment = async (routeParams, actor) => {
  const requesterId = actor.id;
  const commentId   = parseInt(routeParams.commentId, 10);

  const result = await studentCommunityRepository.deleteOwnPostComment(commentId, requesterId, parseInt(routeParams.postId, 10));

  if (result.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'Comment not found or you are not the author.' });
  }

  return { message: 'Comment deleted.', id: commentId };
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/student/deadlines/:id/submit
// Submits an assignment file for a deadline
// ─────────────────────────────────────────────────────────────────────────────
const submitAssignment = async (routeParams, actor, file) => {
  const studentId = actor.id;
  const deadlineId = parseInt(routeParams.id, 10);

  validators.requireAssignmentFile(file);

  const membership = await studentCommunityRepository.findDeadlineMembership(deadlineId, actor.id, 'approved');
  if (!membership.rowCount) throw new ApplicationError('notFound', { message: 'Deadline not found.' });

  // Upload file to Cloudinary
  const fileUrl = await uploadToCloudinary(file.buffer, 'mentora/submissions');

  // Insert or update submission
  const result = await studentCommunityRepository.upsertDeadlineSubmission(deadlineId, studentId, fileUrl, file.originalname);

  return { message: 'Assignment submitted successfully', submission: result.rows[0] };
};

module.exports = {
  dismissDeclinedRequest,
  getPostComments,
  addPostComment,
  deletePostComment,
  submitAssignment,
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
};
