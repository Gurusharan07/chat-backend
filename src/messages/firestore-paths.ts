/**
 * Firestore layout:
 *   chats/{chatId}/messages/{messageId}   { senderId, text, createdAt, editedAt, deletedAt, readBy: { [userId]: Timestamp } }
 *   chats/{chatId}/lastSeen/{userId}      { messageId, updatedAt }
 *
 * Read receipts live on the message document as a map keyed by userId, so one query returns messages
 * together with their receipts, and two users reading at once touch different fields.
 */
export const CHATS = 'chats';
export const MESSAGES = 'messages';
export const LAST_SEEN = 'lastSeen';
