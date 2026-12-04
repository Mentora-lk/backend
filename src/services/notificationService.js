const ApplicationError = require('../utils/ApplicationError');
const notificationRepository = require('../repositories/notificationRepository');

// Columns: id, user_id, type, title, body, related_enrollment_id,
// related_community_id, related_membership_id, related_post_id,
// related_deadline_id, related_message_id, related_review_id, is_read,
// created_at. This table + its indexes (idx_notifications_user,
// idx_notifications_user_unread) already existed in the DB, unused by any
// code — this controller is the first thing to read/write it.

// GET /api/notifications?limit=20
const getNotifications = async (filters, actor) => {
  try {
    const limit = Math.min(parseInt(filters.limit, 10) || 20, 100);
    const result = await notificationRepository.listNotifications(actor.id, limit);
    return { status: 'success', data: result.rows };
  } catch (error) {
    if (error instanceof ApplicationError) throw error;
    console.error('❌ Error fetching notifications:', error);
    throw new ApplicationError('internal', { status: 'error', message: error.message });
  }
};

// GET /api/notifications/unread-count
const getUnreadCount = async (actor) => {
  try {
    const result = await notificationRepository.countUnread(actor.id);
    return { status: 'success', data: { count: result.rows[0].count } };
  } catch (error) {
    if (error instanceof ApplicationError) throw error;
    console.error('❌ Error fetching unread notification count:', error);
    throw new ApplicationError('internal', { status: 'error', message: error.message });
  }
};

// PATCH /api/notifications/:id/read
const markAsRead = async (routeParams, actor) => {
  try {
    const result = await notificationRepository.markAsRead(routeParams.id, actor.id);
    if (result.rows.length === 0) {
      throw new ApplicationError('notFound', { status: 'error', message: 'Notification not found' });
    }
    return { status: 'success', data: result.rows[0] };
  } catch (error) {
    if (error instanceof ApplicationError) throw error;
    console.error('❌ Error marking notification read:', error);
    throw new ApplicationError('internal', { status: 'error', message: error.message });
  }
};

// PATCH /api/notifications/read-all
const markAllAsRead = async (actor) => {
  try {
    await notificationRepository.markAllAsRead(actor.id);
    return { status: 'success' };
  } catch (error) {
    if (error instanceof ApplicationError) throw error;
    console.error('❌ Error marking all notifications read:', error);
    throw new ApplicationError('internal', { status: 'error', message: error.message });
  }
};

/**
 * Persists a notification before emitting it to the recipient's socket room.
 *
 * `related` populates one or more of the table's typed FK columns (e.g.
 * { related_membership_id: 5, related_community_id: 12 }) — the frontend
 * bell uses these to deep-link a click straight to the relevant page.
 * Omit/leave empty for notification types that don't need one.
 */
const createNotification = async ({ io, userId, type, title, body, related = {} }) => {
  const result = await notificationRepository.insertNotification({ userId, type, title, body, related });
  const notification = result.rows[0];
  if (io) io.to(`user:${userId}`).emit('new_notification', notification);
  return notification;
};

module.exports = { getNotifications, getUnreadCount, markAsRead, markAllAsRead, createNotification };
