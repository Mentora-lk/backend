const ApplicationError = require('../utils/ApplicationError');
const validators = require('../validators/messageValidator');
const messageRepository = require('../repositories/messageRepository');
const { isUserOnline } = require('../socket');

// Direct messages are a simple sender/recipient pair (see `messages` table:
// id, sender_id, recipient_id, content, is_read, created_at) — there is no
// separate "conversation" row; a conversation is identified by the other
// user's id.

/**
 * GET /api/messages/contacts
 *
 * Returns the people the current user can chat with: anyone they share an
 * enrollment with (student <-> tutor of one of their courses) unioned with
 * anyone they already have message history with (covers the case where the
 * other side messaged first, or the enrollment was later cancelled).
 */
const getContacts = async (actor) => {
  try {
    const myId = actor.id;
    const myRole = actor.role;

    const contactIdsResult = await messageRepository.listContactIds(myId, myRole);

    const contactIds = contactIdsResult.rows.map((r) => r.other_id);

    if (contactIds.length === 0) {
      return { status: 'success', data: [] };
    }

    const [profilesResult, lastMessagesResult, unreadResult] = await Promise.all([
      messageRepository.listContactProfiles(contactIds),
      messageRepository.listLatestContactMessages(myId, contactIds),
      messageRepository.countUnreadByContact(myId, contactIds),
    ]);

    const lastMessageByContact = new Map(lastMessagesResult.rows.map((r) => [r.other_id, r]));
    const unreadByContact = new Map(unreadResult.rows.map((r) => [r.sender_id, r.unread_count]));

    const contacts = profilesResult.rows.map((profile) => {
      const lastMessage = lastMessageByContact.get(profile.id);
      return {
        userId: profile.id,
        name: profile.name || 'Unknown User',
        role: profile.role,
        avatarUrl: profile.avatar_url || null,
        subject: profile.subject || null,
        online: isUserOnline(profile.id),
        lastMessage: lastMessage ? lastMessage.content : null,
        lastMessageAt: lastMessage ? lastMessage.created_at : null,
        lastMessageFromMe: lastMessage ? lastMessage.sender_id === myId : null,
        unreadCount: unreadByContact.get(profile.id) || 0,
      };
    });

    // Most recently active conversations first; contacts with no messages yet go last.
    contacts.sort((a, b) => {
      if (!a.lastMessageAt && !b.lastMessageAt) return a.name.localeCompare(b.name);
      if (!a.lastMessageAt) return 1;
      if (!b.lastMessageAt) return -1;
      return new Date(b.lastMessageAt) - new Date(a.lastMessageAt);
    });

    return { status: 'success', data: contacts };
  } catch (error) {
    if (error instanceof ApplicationError) throw error;
    console.error('❌ Error fetching contacts:', error);
    throw new ApplicationError('internal', { status: 'error', message: error.message });
  }
};

/**
 * GET /api/messages/unread-count
 *
 * Unread DM count for the current user, both as a single total (sidebar
 * badge) and broken down per sender with their display name (bell dropdown
 * text, e.g. "3 new messages from Jane Silva") — cheaper than getContacts(),
 * which also joins avatars/last-message/subject for the full contact list.
 */
const getUnreadCount = async (actor) => {
  try {
    const bySenderResult = await messageRepository.listUnreadBySender(actor.id);

    const totalUnread = bySenderResult.rows.reduce((sum, r) => sum + r.count, 0);

    return {
      status: 'success',
      data: { totalUnread, bySender: bySenderResult.rows },
    };
  } catch (error) {
    if (error instanceof ApplicationError) throw error;
    console.error('❌ Error fetching unread message count:', error);
    throw new ApplicationError('internal', { status: 'error', message: error.message });
  }
};

/**
 * GET /api/messages/:userId
 *
 * Returns the full message history between the current user and :userId,
 * oldest first, and marks any unread messages from :userId as read.
 */
const getMessages = async (routeParams, actor, io) => {
  try {
    const myId = actor.id;
    const otherId = parseInt(routeParams.userId, 10);

    validators.validateOtherUserId(otherId);

    const result = await messageRepository.listConversation(myId, otherId);

    const unreadIds = result.rows
      .filter((m) => m.recipient_id === myId && !m.is_read)
      .map((m) => m.id);

    if (unreadIds.length > 0) {
      await messageRepository.markMessagesRead(unreadIds);

      if (io) {
        // To the other party: updates their "· Read" receipt on the messages they sent.
        io.to(`user:${otherId}`).emit('messages_read', { by: myId, messageIds: unreadIds });
        // Back to the reader's own other tabs/devices: clears their bell/sidebar
        // unread badge for this sender without waiting on any other trigger.
        io.to(`user:${myId}`).emit('messages_read', { by: myId, messageIds: unreadIds });
      }
    }

    return { status: 'success', data: result.rows };
  } catch (error) {
    if (error instanceof ApplicationError) throw error;
    console.error('❌ Error fetching messages:', error);
    throw new ApplicationError('internal', { status: 'error', message: error.message });
  }
};

/**
 * POST /api/messages/:userId
 * Body: { content: string }
 *
 * Persists a new message and pushes it in real time to the recipient (and
 * back to the sender's other open tabs/devices) over Socket.io.
 */
const sendMessage = async (payload, routeParams, actor, io) => {
  try {
    const myId = actor.id;
    const otherId = parseInt(routeParams.userId, 10);
    const { content } = payload;

    validators.validateOtherUserId(otherId);
    validators.requireMessageContent(content);

    const result = await messageRepository.insertMessage(myId, otherId, content.trim());

    const message = result.rows[0];

    if (io) {
      io.to(`user:${otherId}`).emit('new_message', message);
      io.to(`user:${myId}`).emit('new_message', message);
    }

    return { status: 'success', data: message };
  } catch (error) {
    if (error instanceof ApplicationError) throw error;
    console.error('❌ Error sending message:', error);
    throw new ApplicationError('internal', { status: 'error', message: error.message });
  }
};

module.exports = { getContacts, getMessages, sendMessage, getUnreadCount };
