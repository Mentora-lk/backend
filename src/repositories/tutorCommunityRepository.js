const db = require('../config/db');

const findCommunity = (communityId) => {
  return db.query(
    `SELECT c.id, c.name, c.description, c.tags, c.created_at,
     (SELECT COUNT(*) FROM community_memberships cm WHERE cm.community_id = c.id AND cm.status = 'approved') as members_count
     FROM communities c WHERE c.id = $1`,
    [communityId]
  );
};

const listCommunityPosts = (communityId) => {
  return db.query(
    `SELECT p.id, p.type, p.content, p.media_url, p.poll_options, p.is_pinned, p.created_at,
     COALESCE(sp.full_name, tp.full_name, 'Unknown User') as author_name, u.role as author_role
     FROM posts p
     JOIN users u ON p.author_id = u.id
     LEFT JOIN student_profiles sp ON u.id = sp.user_id
     LEFT JOIN tutor_profiles tp ON u.id = tp.user_id
     WHERE p.community_id = $1
     ORDER BY p.is_pinned DESC, p.created_at DESC`,
    [communityId]
  );
};

const findCommunityTutor = (communityId) => {
  return db.query(
    `SELECT u.id, tp.full_name as name, u.role, c.created_at as joined_at
     FROM communities c
     JOIN users u ON c.tutor_id = u.id
     LEFT JOIN tutor_profiles tp ON u.id = tp.user_id
     WHERE c.id = $1`,
    [communityId]
  );
};

const listApprovedMembers = (communityId) => {
  return db.query(
    `SELECT u.id, sp.full_name as name, u.role, cm.requested_at as joined_at
     FROM community_memberships cm
     JOIN users u ON cm.student_id = u.id
     LEFT JOIN student_profiles sp ON u.id = sp.user_id
     WHERE cm.community_id = $1 AND cm.status = 'approved'`,
    [communityId]
  );
};

const findOwnedCommunity = (communityId, tutorId) => {
  return db.query('SELECT id FROM communities WHERE id = $1 AND tutor_id = $2', [communityId, tutorId]);
};

const deleteCommunityMemberships = (communityId) => {
  return db.query('DELETE FROM community_memberships WHERE community_id = $1', [communityId]);
};

const deleteCommunityPostReactions = (communityId) => {
  return db.query(
    'DELETE FROM post_reactions WHERE post_id IN (SELECT id FROM posts WHERE community_id = $1)',
    [communityId]
  );
};

const deleteCommunityPosts = (communityId) => {
  return db.query('DELETE FROM posts WHERE community_id = $1', [communityId]);
};

const deleteCommunity = (communityId) => {
  return db.query('DELETE FROM communities WHERE id = $1', [communityId]);
};

const deleteMembership = (communityId, memberId) => {
  return db.query(
    'DELETE FROM community_memberships WHERE community_id = $1 AND student_id = $2 RETURNING id',
    [communityId, memberId]
  );
};

const listTutorCommunities = (tutorId) => {
  return db.query(
    'SELECT id, name, description, tags, created_at FROM communities WHERE tutor_id = $1',
    [tutorId]
  );
};

const getCommunityStatistics = (tutorId) => {
  return db.query(
    `SELECT
     (SELECT COUNT(*) FROM community_memberships cm
      JOIN communities c ON cm.community_id = c.id
      WHERE c.tutor_id = $1 AND cm.status = 'approved') as total_students,
     (SELECT COUNT(*) FROM posts p
      JOIN communities c ON p.community_id = c.id
      WHERE c.tutor_id = $1) as total_resources`,
    [tutorId]
  );
};

const insertCommunity = (tutorId, name, description, tags) => {
  return db.query(
    'INSERT INTO communities (tutor_id, name, description, tags, created_at) VALUES ($1, $2, $3, $4, NOW()) RETURNING *',
    [tutorId, name, description, tags]
  );
};

const listPendingRequests = (tutorId) => {
  return db.query(
    `SELECT cm.id as membership_id, cm.status, cm.requested_at, sp.full_name as student_name, c.name as community_name
     FROM community_memberships cm
     JOIN users u ON cm.student_id = u.id
     LEFT JOIN student_profiles sp ON u.id = sp.user_id
     JOIN communities c ON cm.community_id = c.id
     WHERE c.tutor_id = $1 AND cm.status = 'pending'`,
    [tutorId]
  );
};

const updateMembershipStatus = (status, membershipId) => {
  return db.query(
    'UPDATE community_memberships SET status = $1 WHERE id = $2 RETURNING *',
    [status, membershipId]
  );
};

const findCommunityName = (communityId) => {
  return db.query('SELECT name FROM communities WHERE id = $1', [communityId]);
};

const insertPost = ({ communityId, tutorId, type, content, mediaUrl, pollOptions, isPinned }) => {
  return db.query(
    `WITH inserted AS (
       INSERT INTO posts (community_id, author_id, type, content, media_url, poll_options, is_pinned, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW()) RETURNING *
     )
     SELECT i.*, COALESCE(sp.full_name, tp.full_name, 'Unknown User') AS author_name, u.role AS author_role
     FROM inserted i
     JOIN users u ON i.author_id = u.id
     LEFT JOIN student_profiles sp ON u.id = sp.user_id
     LEFT JOIN tutor_profiles tp ON u.id = tp.user_id`,
    [communityId, tutorId, type, content, mediaUrl, pollOptions, isPinned]
  );
};

const updatePostPinned = (pinned, postId) => {
  return db.query('UPDATE posts SET is_pinned = $1 WHERE id = $2 RETURNING *', [pinned, postId]);
};

const insertDeadline = (communityId, title, dueDate, linkUrl) => {
  return db.query(
    'INSERT INTO deadlines (community_id, title, due_date, link_url) VALUES ($1, $2, $3, $4) RETURNING *',
    [communityId, title, dueDate, linkUrl]
  );
};

const findPostMaterial = (postId) => {
  return db.query(
    `SELECT p.id, p.media_url, p.community_id, c.tutor_id
     FROM posts p
     JOIN communities c ON p.community_id = c.id
     WHERE p.id = $1`,
    [postId]
  );
};

const findApprovedMembership = (communityId, studentId) => {
  return db.query(
    `SELECT cm.status FROM community_memberships cm
     WHERE cm.community_id = $1 AND cm.student_id = $2 AND cm.status = 'approved'`,
    [communityId, studentId]
  );
};

module.exports = {
  findCommunity,
  listCommunityPosts,
  findCommunityTutor,
  listApprovedMembers,
  findOwnedCommunity,
  deleteCommunityMemberships,
  deleteCommunityPostReactions,
  deleteCommunityPosts,
  deleteCommunity,
  deleteMembership,
  listTutorCommunities,
  getCommunityStatistics,
  insertCommunity,
  listPendingRequests,
  updateMembershipStatus,
  findCommunityName,
  insertPost,
  updatePostPinned,
  insertDeadline,
  findPostMaterial,
  findApprovedMembership,
};
