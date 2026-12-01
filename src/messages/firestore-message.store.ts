import { Inject, Injectable } from '@nestjs/common';
import { FieldPath, FieldValue, Firestore, Timestamp } from 'firebase-admin/firestore';
import { FIRESTORE } from '../firebase/firebase.module';
import { CHATS, LAST_SEEN, MESSAGES } from './firestore-paths';
import { LastSeen, Message } from './message.model';
import { MessageStore, ReadReceiptStore } from './message.store';

interface MessageDoc {
  senderId: string;
  text: string | null;
  createdAt: Timestamp;
  editedAt: Timestamp | null;
  deletedAt: Timestamp | null;
  readBy: Record<string, Timestamp>;
}

interface LastSeenDoc {
  messageId: string;
  updatedAt: Timestamp;
}

@Injectable()
export class FirestoreMessageStore implements MessageStore, ReadReceiptStore {
  constructor(@Inject(FIRESTORE) private readonly db: Firestore) {}

  async add(chatId: string, input: { senderId: string; text: string }): Promise<Message> {
    // Let Firestore generate the message id.
    const messageRef = this.messagesOf(chatId).doc();
    await messageRef.set({
      senderId: input.senderId,
      text: input.text,
      createdAt: FieldValue.serverTimestamp(), // server clock: one ordering source for all instances
      editedAt: null,
      deletedAt: null,
      readBy: {},
    });
    // Read it back so the caller gets the real server timestamp.
    return this.requireMessage(chatId, messageRef.id);
  }

  async get(chatId: string, messageId: string): Promise<Message | null> {
    const snapshot = await this.messagesOf(chatId).doc(messageId).get();
    return snapshot.exists ? this.toMessage(chatId, snapshot.id, snapshot.data() as MessageDoc) : null;
  }

  async listLatest(chatId: string, limit: number, beforeMessage?: Message): Promise<Message[]> {
    // Newest first with a limit, so we fetch only the last N messages...
    let query = this.messagesOf(chatId)
      .orderBy('createdAt', 'desc')
      .orderBy(FieldPath.documentId(), 'desc');
    // Paging backwards: continue after the cursor message (same sort keys as above).
    if (beforeMessage) {
      query = query.startAfter(Timestamp.fromDate(beforeMessage.createdAt), beforeMessage.id);
    }
    const snapshot = await query.limit(limit).get();
    // ...then flip to oldest first, which is the order a chat screen shows.
    return snapshot.docs.map((doc) => this.toMessage(chatId, doc.id, doc.data() as MessageDoc)).reverse();
  }

  async updateText(chatId: string, messageId: string, text: string): Promise<Message> {
    await this.messagesOf(chatId).doc(messageId).update({ text, editedAt: FieldValue.serverTimestamp() });
    return this.requireMessage(chatId, messageId);
  }

  async softDelete(chatId: string, messageId: string): Promise<Message> {
    await this.messagesOf(chatId)
      .doc(messageId)
      .update({ text: null, deletedAt: FieldValue.serverTimestamp() });
    return this.requireMessage(chatId, messageId);
  }

  async markRead(chatId: string, messageId: string, userId: string): Promise<Date> {
    const messageRef = this.messagesOf(chatId).doc(messageId);
    // A transaction makes check-then-write atomic, so the first read time is never overwritten.
    return this.db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(messageRef);
      const messageData = snapshot.data() as MessageDoc | undefined;
      const existingReadAt = messageData?.readBy[userId];
      // Already read: return the original time.
      if (existingReadAt) return existingReadAt.toDate();
      // First read: set only this user's key inside the readBy map.
      const readAt = Timestamp.now();
      transaction.update(messageRef, new FieldPath('readBy', userId), readAt);
      return readAt.toDate();
    });
  }

  async setLastSeen(chatId: string, userId: string, messageId: string): Promise<LastSeen> {
    const lastSeenRef = this.db.collection(CHATS).doc(chatId).collection(LAST_SEEN).doc(userId);
    // One document per user per chat, overwritten on every update.
    await lastSeenRef.set({ messageId, updatedAt: FieldValue.serverTimestamp() });
    const lastSeenData = (await lastSeenRef.get()).data() as LastSeenDoc;
    return {
      chatId,
      userId,
      messageId: lastSeenData.messageId,
      updatedAt: lastSeenData.updatedAt.toDate(),
    };
  }

  private messagesOf(chatId: string) {
    return this.db.collection(CHATS).doc(chatId).collection(MESSAGES);
  }

  private async requireMessage(chatId: string, messageId: string): Promise<Message> {
    const message = await this.get(chatId, messageId);
    if (!message) throw new Error(`Message ${messageId} vanished right after write`);
    return message;
  }

  private toMessage(chatId: string, id: string, document: MessageDoc): Message {
    return {
      id,
      chatId,
      senderId: document.senderId,
      text: document.text,
      createdAt: document.createdAt.toDate(),
      editedAt: document.editedAt?.toDate() ?? null,
      deletedAt: document.deletedAt?.toDate() ?? null,
      readBy: Object.fromEntries(Object.entries(document.readBy).map(([userId, readTimestamp]) => [userId, readTimestamp.toDate()])),
    };
  }
}
