const { pool } = require('../config/db');

function listDiscoverableCommunities(studentId, tag) {
  // Base query: exclude communities where the student has an active membership
  // request (pending or approved). A declined request should NOT permanently
  // hide the community — it must reappear so the student can re-request.
  let query = `
    SELECT
      c.id,
      c.name,
      c.description,
      c.tags,
      c.created_at,
      COALESCE(tp.full_name, 'Unknown') AS tutor_name,
      tp.profile_picture_url AS tutor_avatar,
      (SELECT COUNT(*) FROM community_memberships cm2
       WHERE cm2.community_id = c.id AND cm2.status = 'approved') AS member_count
    FROM communities c
    LEFT JOIN tutor_profiles tp ON tp.user_id = c.tutor_id
    WHERE c.id NOT IN (
      SELECT community_id
      FROM community_memberships
      WHERE student_id = $1 AND status IN ('pending', 'approved')
    )
  `;

  const params = [studentId];

  // Optional tag filter — uses the PostgreSQL array operator @>
  if (tag) {
    params.push(tag);
    query += ` AND c.tags @> ARRAY[$${params.length}]::text[]`;
  }

  query += ' ORDER BY c.created_at DESC';

  return pool.query(query, params);
}

const findCommunityId = (communityId) => {
  return pool.query('SELECT id FROM communities WHERE id = $1', [communityId]);
};

const findMembership = (communityId, studentId) => {
  return pool.query(
    'SELECT id, status FROM community_memberships WHERE community_id = $1 AND student_id = $2',
    [communityId, studentId]
  );
};

const deleteMembership = (membershipId) => {
  return pool.query('DELETE FROM community_memberships WHERE id = $1', [membershipId]);
};

const insertPendingMembership = (communityId, studentId) => {
  return pool.query(
    `INSERT INTO community_memberships (community_id, student_id, status, requested_at)
     VALUES ($1, $2, 'pending', NOW())
     RETURNING *`,
    [communityId, studentId]
  );
};

const findMembershipNotification = (membershipId) => {
  return pool.query(
    `SELECT cm.id AS membership_id, cm.status, cm.requested_at,
            COALESCE(sp.full_name, 'Unknown') AS student_name,
            c.id AS community_id, c.name AS community_name, c.tutor_id
     FROM community_memberships cm
     JOIN communities c ON cm.community_id = c.id
     LEFT JOIN student_profiles sp ON sp.user_id = cm.student_id
     WHERE cm.id = $1`,
    [membershipId]
  );
};

const cancelPendingMembership = (communityId, studentId) => {
  return pool.query(
    `DELETE FROM community_memberships cm
     USING communities c
     WHERE cm.community_id = c.id
       AND cm.community_id = $1 AND cm.student_id = $2 AND cm.status = 'pending'
     RETURNING cm.id, c.tutor_id`,
    [communityId, studentId]
  );
};

const deleteApprovedMembership = (communityId, studentId) => {
  return pool.query(
    `DELETE FROM community_memberships
     WHERE community_id = $1 AND student_id = $2 AND status = 'approved'
     RETURNING id`,
    [communityId, studentId]
  );
};

const findPendingMembership = (communityId, studentId) => {
  return pool.query(
    `SELECT id FROM community_memberships
     WHERE community_id = $1 AND student_id = $2 AND status = 'pending'`,
    [communityId, studentId]
  );
};

const findCommunityTutor = (communityId) => {
  return pool.query('SELECT name, tutor_id FROM communities WHERE id = $1', [communityId]);
};

const listStudentRequests = (studentId) => {
  return pool.query(
    `SELECT
       cm.id AS membership_id,
       cm.requested_at,
       c.id AS community_id,
       c.name,
       c.description,
       c.tags,
       COALESCE(tp.full_name, 'Unknown') AS tutor_name,
       tp.profile_picture_url AS tutor_avatar
     FROM community_memberships cm
     JOIN communities c ON c.id = cm.community_id
     LEFT JOIN tutor_profiles tp ON tp.user_id = c.tutor_id
     WHERE cm.student_id = $1 AND cm.status = 'pending'
     ORDER BY cm.requested_at DESC`,
    [studentId]
  );
};

const listStudentCommunities = (studentId) => {
  return pool.query(
    `SELECT
       c.id,
       c.name,
       c.description,
       c.tags,
       c.created_at,
       c.tutor_id,
       COALESCE(tp.full_name, 'Unknown') AS tutor_name,
       tp.profile_picture_url AS tutor_avatar,
       cm.requested_at AS joined_at,
       (SELECT COUNT(*) FROM community_memberships cm2
        WHERE cm2.community_id = c.id AND cm2.status = 'approved') AS member_count
     FROM communities c
     JOIN community_memberships cm ON cm.community_id = c.id
     LEFT JOIN tutor_profiles tp ON tp.user_id = c.tutor_id
     WHERE cm.student_id = $1 AND cm.status = 'approved'
     ORDER BY c.name ASC`,
    [studentId]
  );
};

const getCommunityStatistics = () => {
  return pool.query(
    `
       SELECT
         (SELECT COUNT(DISTINCT student_id) FROM community_memberships WHERE status = 'approved')::int AS "activeStudents",
         (SELECT COUNT(*) FROM posts WHERE created_at >= CURRENT_DATE)::int AS "postsToday",
         (SELECT COUNT(*) FROM posts WHERE media_url IS NOT NULL)::int AS "resourcesShared"
     `
  );
};

const listStudentDeadlines = (studentId) => {
  return pool.query(
    `SELECT
       d.id,
       d.title,
       d.due_date,
       d.link_url,
       c.id   AS community_id,
       c.name AS community_name,
       ds.file_url, ds.submitted_at, (ds.id IS NOT NULL) AS submitted
     FROM deadlines d
     JOIN communities c ON c.id = d.community_id
     JOIN community_memberships cm
       ON cm.community_id = d.community_id
      AND cm.student_id  = $1
      AND cm.status      = 'approved'
     LEFT JOIN deadline_submissions ds ON ds.deadline_id = d.id AND ds.student_id = $1
     WHERE d.due_date >= NOW()
     ORDER BY d.due_date ASC`,
    [studentId]
  );
};

const findApprovedMembership = (communityId, studentId) => {
  return pool.query(
    `SELECT id FROM community_memberships
     WHERE community_id = $1 AND student_id = $2 AND status = 'approved'`,
    [communityId, studentId]
  );
};

const listCommunityFeed = (studentId, communityId) => {
  return pool.query(
    `SELECT
       p.id,
       p.type,
       p.content,
       p.media_url,
       p.poll_options,
       p.is_pinned,
       p.created_at,
       p.author_id,
       COALESCE(tp.full_name, sp.full_name, 'Unknown') AS author_name,
       tp.profile_picture_url AS author_avatar,
       CASE WHEN tp.user_id IS NOT NULL THEN 'Tutor' ELSE 'Student' END AS role,
       (SELECT COUNT(*) FROM post_reactions pr WHERE pr.post_id = p.id) AS reaction_count,
       (SELECT COUNT(*) FROM post_comments pc WHERE pc.post_id = p.id) AS comment_count,
       EXISTS (
         SELECT 1 FROM post_reactions pr
         WHERE pr.post_id = p.id AND pr.student_id = $1
       ) AS has_reacted
     FROM posts p
     LEFT JOIN tutor_profiles tp ON tp.user_id = p.author_id
     LEFT JOIN student_profiles sp ON sp.user_id = p.author_id
     WHERE p.community_id = $2
     ORDER BY p.is_pinned DESC, p.created_at DESC`,
    [studentId, communityId]
  );
};

const findPostId = (postId) => {
  return pool.query('SELECT id FROM posts WHERE id = $1', [postId]);
};

const findReaction = (postId, studentId) => {
  return pool.query('SELECT id FROM post_reactions WHERE post_id = $1 AND student_id = $2', [postId, studentId]);
};

const deleteReaction = (postId, studentId) => {
  return pool.query('DELETE FROM post_reactions WHERE post_id = $1 AND student_id = $2', [postId, studentId]);
};

const insertReaction = (postId, studentId) => {
  return pool.query('INSERT INTO post_reactions (post_id, student_id) VALUES ($1, $2)', [postId, studentId]);
};

const countPostReactions = (postId) => {
  return pool.query('SELECT COUNT(*) FROM post_reactions WHERE post_id = $1', [postId]);
};

const findPostMaterial = (postId) => {
  return pool.query(
    `SELECT p.id, p.media_url, p.community_id, p.created_at
     FROM posts p
     WHERE p.id = $1`,
    [postId]
  );
};

const dismissDeclinedMembership = (communityId, studentId) => {
  return pool.query(
    `DELETE FROM community_memberships
     WHERE community_id = $1 AND student_id = $2 AND status = 'declined'
     RETURNING id`,
    [communityId, studentId]
  );
};

const findPostMembership = (postId, studentId, status) => {
  return pool.query(
    'SELECT 1 FROM posts item JOIN community_memberships cm ON cm.community_id = item.community_id WHERE item.id = $1 AND cm.student_id = $2 AND cm.status = $3',
    [postId, studentId, status]
  );
};

const listPostComments = (postId) => {
  return pool.query(
    `SELECT
       pc.id,
       pc.content,
       pc.created_at,
       pc.author_id,
       COALESCE(tp.full_name, sp.full_name, 'Unknown') AS author_name,
       tp.profile_picture_url AS author_avatar,
       CASE WHEN tp.user_id IS NOT NULL THEN 'Tutor' ELSE 'Student' END AS role
     FROM post_comments pc
     LEFT JOIN tutor_profiles tp ON tp.user_id = pc.author_id
     LEFT JOIN student_profiles sp ON sp.user_id = pc.author_id
     WHERE pc.post_id = $1
     ORDER BY pc.created_at ASC`,
    [postId]
  );
};

const insertPostComment = (postId, authorId, content) => {
  return pool.query(
    `INSERT INTO post_comments (post_id, author_id, content)
     VALUES ($1, $2, $3)
     RETURNING id, content, created_at, author_id`,
    [postId, authorId, content]
  );
};

const findCommentAuthor = (authorId) => {
  return pool.query(
    `SELECT
       COALESCE(tp.full_name, sp.full_name, 'Unknown') AS author_name,
       tp.profile_picture_url AS author_avatar,
       CASE WHEN tp.user_id IS NOT NULL THEN 'Tutor' ELSE 'Student' END AS role
     FROM users u
     LEFT JOIN tutor_profiles tp ON tp.user_id = u.id
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     WHERE u.id = $1`,
    [authorId]
  );
};

const deleteOwnPostComment = (commentId, authorId, postId) => {
  return pool.query(
    `DELETE FROM post_comments
     WHERE id = $1 AND author_id = $2 AND post_id = $3
     RETURNING id`,
    [commentId, authorId, postId]
  );
};

const findDeadlineMembership = (deadlineId, studentId, status) => {
  return pool.query(
    'SELECT 1 FROM deadlines item JOIN community_memberships cm ON cm.community_id = item.community_id WHERE item.id = $1 AND cm.student_id = $2 AND cm.status = $3',
    [deadlineId, studentId, status]
  );
};

const upsertDeadlineSubmission = (deadlineId, studentId, fileUrl, fileName) => {
  return pool.query(
    `INSERT INTO deadline_submissions (deadline_id, student_id, file_url, file_name, submitted_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (deadline_id, student_id)
     DO UPDATE SET file_url = EXCLUDED.file_url, file_name = EXCLUDED.file_name, submitted_at = NOW()
     RETURNING *`,
    [deadlineId, studentId, fileUrl, fileName]
  );
};

module.exports = {
  listDiscoverableCommunities,
  findCommunityId,
  findMembership,
  deleteMembership,
  insertPendingMembership,
  findMembershipNotification,
  cancelPendingMembership,
  deleteApprovedMembership,
  findPendingMembership,
  findCommunityTutor,
  listStudentRequests,
  listStudentCommunities,
  getCommunityStatistics,
  listStudentDeadlines,
  findApprovedMembership,
  listCommunityFeed,
  findPostId,
  findReaction,
  deleteReaction,
  insertReaction,
  countPostReactions,
  findPostMaterial,
  dismissDeclinedMembership,
  findPostMembership,
  listPostComments,
  insertPostComment,
  findCommentAuthor,
  deleteOwnPostComment,
  findDeadlineMembership,
  upsertDeadlineSubmission,
};
