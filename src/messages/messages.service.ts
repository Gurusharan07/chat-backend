import { Inject, Injectable } from '@nestjs/common';
import { ForbiddenError, NotFoundError, ValidationError } from '../common/domain-errors';
import { ChatsService } from '../chats/chats.service';
import { LastSeen, Message } from './message.model';
import {
  MESSAGE_STORE,
  MessageStore,
  READ_RECEIPT_STORE,
  ReadReceiptStore,
} from './message.store';

@Injectable()
export class MessagesService {
  constructor(
    private readonly chats: ChatsService,
    @Inject(MESSAGE_STORE) private readonly messages: MessageStore,
    @Inject(READ_RECEIPT_STORE) private readonly receipts: ReadReceiptStore,
  ) {}

  async send(chatId: string, senderId: string, text: string): Promise<Message> {
    // Step 1: the chat must exist and the sender must belong to it.
    await this.chats.assertMember(chatId, senderId);
    // Step 2: save the message in Firestore (the store adds the server timestamp).
    const message = await this.messages.add(chatId, { senderId, text });
    // Step 3: move the chat to the top of its members' chat lists.
    await this.chats.recordActivity(chatId, message.createdAt);
    return message;
  }

  /**
   * One page of messages, oldest first. Pass `beforeMessageId` (the `nextBefore` of the previous page)
   * to load older messages. `nextBefore` is null when there is nothing older.
   */
  async list(
    chatId: string,
    limit: number,
    beforeMessageId?: string,
    viewerId?: string,
  ): Promise<{ messages: Message[]; nextBefore: string | null }> {
    // Step 1: the chat must exist; when a verified viewer is known they must be a member.
    if (viewerId !== undefined) await this.chats.assertMember(chatId, viewerId);
    else await this.chats.getOrThrow(chatId);
    // Step 2: resolve the cursor message, if any.
    const beforeMessage = beforeMessageId
      ? await this.getMessageOrThrow(chatId, beforeMessageId)
      : undefined;
    // Step 3: fetch the page, oldest first.
    const messages = await this.messages.listLatest(chatId, limit, beforeMessage);
    // Step 4: a full page may have older messages behind it; point to the oldest one we returned.
    const oldest = messages[0];
    const nextBefore = messages.length === limit && oldest ? oldest.id : null;
    return { messages, nextBefore };
  }

  async markRead(
    chatId: string,
    messageId: string,
    userId: string,
  ): Promise<{ messageId: string; userId: string; readAt: Date }> {
    // Step 1: only chat members can mark messages as read.
    await this.chats.assertMember(chatId, userId);
    // Step 2: the message must exist in this chat.
    const message = await this.getMessageOrThrow(chatId, messageId);
    // Step 3: reading your own message is meaningless, so reject it.
    if (message.senderId === userId) {
      throw new ValidationError('Users cannot mark their own message as read');
    }
    // Step 4: record the receipt (safe to repeat: the first read time is kept).
    const readAt = await this.receipts.markRead(chatId, messageId, userId);
    return { messageId, userId, readAt };
  }

  async updateLastSeen(chatId: string, userId: string, messageId: string): Promise<LastSeen> {
    // Step 1: membership check, then Step 2: the message must exist in this chat.
    await this.chats.assertMember(chatId, userId);
    await this.getMessageOrThrow(chatId, messageId);
    // Step 3: store the user's last seen message.
    return this.receipts.setLastSeen(chatId, userId, messageId);
  }

  async edit(chatId: string, messageId: string, userId: string, text: string): Promise<Message> {
    // Only the sender may edit, and a deleted message cannot be edited.
    const message = await this.getOwnMessageOrThrow(chatId, messageId, userId);
    if (message.deletedAt) throw new ValidationError('Deleted messages cannot be edited');
    return this.messages.updateText(chatId, messageId, text);
  }

  async delete(chatId: string, messageId: string, userId: string): Promise<Message> {
    const message = await this.getOwnMessageOrThrow(chatId, messageId, userId);
    // Deleting twice is allowed and changes nothing.
    if (message.deletedAt) return message;
    return this.messages.softDelete(chatId, messageId);
  }

  private async getMessageOrThrow(chatId: string, messageId: string): Promise<Message> {
    const message = await this.messages.get(chatId, messageId);
    if (!message) throw new NotFoundError(`Message ${messageId} not found in chat ${chatId}`);
    return message;
  }

  private async getOwnMessageOrThrow(
    chatId: string,
    messageId: string,
    userId: string,
  ): Promise<Message> {
    // Member check, existence check, then ownership check.
    await this.chats.assertMember(chatId, userId);
    const message = await this.getMessageOrThrow(chatId, messageId);
    if (message.senderId !== userId) throw new ForbiddenError('Only the sender can change a message');
    return message;
  }
}
