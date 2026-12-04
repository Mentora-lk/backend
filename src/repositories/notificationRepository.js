const { pool } = require('../config/db');

const RELATED_COLUMNS = new Set([
  'related_enrollment_id',
  'related_community_id',
  'related_membership_id',
  'related_post_id',
  'related_deadline_id',
  'related_message_id',
  'related_review_id',
]);

function insertNotification({ userId, type, title, body, related }) {
  const columns = ['user_id', 'type', 'title', 'body'];
  const values = [userId, type, title, body];
  for (const [col, val] of Object.entries(related)) {
    if (!RELATED_COLUMNS.has(col)) {
      throw new TypeError('Unsupported notification relation');
    }
    columns.push(col);
    values.push(val);
  }
  const placeholders = values.map((_, i) => `$${i + 1}`).join(', ');

  return pool.query(
    `INSERT INTO notifications (${columns.join(', ')}) VALUES (${placeholders}) RETURNING *`,
    values
  );
}

const listNotifications = (userId, limit) => {
  return pool.query(
    `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [userId, limit]
  );
};

const countUnread = (userId) => {
  return pool.query(
    `SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND is_read = false`,
    [userId]
  );
};

const markAsRead = (notificationId, userId) => {
  return pool.query(
    `UPDATE notifications SET is_read = true WHERE id = $1 AND user_id = $2 RETURNING *`,
    [notificationId, userId]
  );
};

const markAllAsRead = (userId) => {
  return pool.query(`UPDATE notifications SET is_read = true WHERE user_id = $1 AND is_read = false`, [userId]);
};

module.exports = {
  insertNotification,
  listNotifications,
  countUnread,
  markAsRead,
  markAllAsRead,
};
