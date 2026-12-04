const { pool } = require('../config/db');

const listContactIds = (userId, role) => {
  return pool.query(
    `WITH contact_ids AS (
       SELECT DISTINCT
         CASE WHEN $2 = 'student' THEN c.tutor_id ELSE e.student_id END AS other_id
       FROM enrollments e
       JOIN courses c ON c.id = e.class_id
       WHERE ($2 = 'student' AND e.student_id = $1)
          OR ($2 = 'tutor' AND c.tutor_id = $1)
       UNION
       SELECT DISTINCT
         CASE WHEN sender_id = $1 THEN recipient_id ELSE sender_id END AS other_id
       FROM messages
       WHERE sender_id = $1 OR recipient_id = $1
     )
     SELECT other_id FROM contact_ids WHERE other_id IS NOT NULL AND other_id != $1`,
    [userId, role]
  );
};

const listContactProfiles = (contactIds) => {
  return pool.query(
    `SELECT u.id, u.role,
            COALESCE(sp.full_name, tp.full_name, tp.name) AS name,
            COALESCE(sp.profile_picture_url, tp.profile_picture_url) AS avatar_url,
            tp.subject
     FROM users u
     LEFT JOIN student_profiles sp ON sp.user_id = u.id AND u.role = 'student'
     LEFT JOIN tutor_profiles tp ON tp.user_id = u.id AND u.role = 'tutor'
     WHERE u.id = ANY($1::int[])`,
    [contactIds]
  );
};

const listLatestContactMessages = (userId, contactIds) => {
  return pool.query(
    `SELECT DISTINCT ON (other_id) other_id, content, created_at, sender_id
     FROM (
       SELECT CASE WHEN sender_id = $1 THEN recipient_id ELSE sender_id END AS other_id,
              content, created_at, sender_id
       FROM messages
       WHERE sender_id = $1 OR recipient_id = $1
     ) t
     WHERE other_id = ANY($2::int[])
     ORDER BY other_id, created_at DESC`,
    [userId, contactIds]
  );
};

const countUnreadByContact = (userId, contactIds) => {
  return pool.query(
    `SELECT sender_id, COUNT(*)::int AS unread_count
     FROM messages
     WHERE recipient_id = $1 AND is_read = false AND sender_id = ANY($2::int[])
     GROUP BY sender_id`,
    [userId, contactIds]
  );
};

const listUnreadBySender = (userId) => {
  return pool.query(
    `SELECT m.sender_id AS "senderId",
            COALESCE(sp.full_name, tp.full_name, tp.name, 'Unknown User') AS "senderName",
            COUNT(*)::int AS count
     FROM messages m
     JOIN users u ON u.id = m.sender_id
     LEFT JOIN student_profiles sp ON sp.user_id = m.sender_id AND u.role = 'student'
     LEFT JOIN tutor_profiles tp ON tp.user_id = m.sender_id AND u.role = 'tutor'
     WHERE m.recipient_id = $1 AND m.is_read = false
     GROUP BY m.sender_id, sp.full_name, tp.full_name, tp.name
     ORDER BY count DESC`,
    [userId]
  );
};

const listConversation = (userId, otherUserId) => {
  return pool.query(
    `SELECT id, sender_id, recipient_id, content, is_read, created_at
     FROM messages
     WHERE (sender_id = $1 AND recipient_id = $2)
        OR (sender_id = $2 AND recipient_id = $1)
     ORDER BY created_at ASC`,
    [userId, otherUserId]
  );
};

const markMessagesRead = (messageIds) => {
  return pool.query(`UPDATE messages SET is_read = true WHERE id = ANY($1::int[])`, [messageIds]);
};

const insertMessage = (senderId, recipientId, content) => {
  return pool.query(
    `INSERT INTO messages (sender_id, recipient_id, content, is_read, created_at)
     VALUES ($1, $2, $3, false, NOW() AT TIME ZONE 'UTC')
     RETURNING id, sender_id, recipient_id, content, is_read, created_at`,
    [senderId, recipientId, content]
  );
};

module.exports = {
  listContactIds,
  listContactProfiles,
  listLatestContactMessages,
  countUnreadByContact,
  listUnreadBySender,
  listConversation,
  markMessagesRead,
  insertMessage,
};
