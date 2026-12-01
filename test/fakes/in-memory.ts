import { randomUUID } from 'crypto';
import { Chat } from '../../src/chats/chat.model';
import { ChatRepository, NewGroupChat } from '../../src/chats/chat.repository';
import { LastSeen, Message } from '../../src/messages/message.model';
import { MessageStore, ReadReceiptStore } from '../../src/messages/message.store';
import { User } from '../../src/users/user.model';
import { UserRepository } from '../../src/users/user.repository';

export class InMemoryUserRepository implements UserRepository {
  private readonly users = new Map<string, User>();

  async create(displayName: string): Promise<User> {
    const user: User = { id: randomUUID(), displayName, createdAt: new Date() };
    this.users.set(user.id, user);
    return user;
  }
  async findById(id: string): Promise<User | null> {
    return this.users.get(id) ?? null;
  }
  async findExistingIds(ids: readonly string[]): Promise<string[]> {
    return ids.filter((id) => this.users.has(id));
  }
}

export class InMemoryChatRepository implements ChatRepository {
  private readonly chats = new Map<string, Chat>();
  private readonly byPair = new Map<string, string>();
  private tick = 0;

  /** Deterministic clock, always earlier than the message store's clock. */
  private nextTime(): Date {
    return new Date(Date.UTC(2025, 0, 1) + ++this.tick * 1000);
  }

  async findOrCreateDirect(userAId: string, userBId: string): Promise<{ chat: Chat; created: boolean }> {
    const pairKey = [userAId, userBId].sort().join(':');
    const existingId = this.byPair.get(pairKey);
    const existing = existingId ? this.chats.get(existingId) : undefined;
    if (existing) return { chat: existing, created: false };
    const now = this.nextTime();
    const chat: Chat = {
      id: randomUUID(),
      type: 'direct',
      name: null,
      createdBy: null,
      memberIds: [userAId, userBId].sort(),
      createdAt: now,
      lastActivityAt: now,
    };
    this.chats.set(chat.id, chat);
    this.byPair.set(pairKey, chat.id);
    return { chat, created: true };
  }
  async createGroup(input: NewGroupChat): Promise<Chat> {
    const now = this.nextTime();
    const chat: Chat = {
      id: randomUUID(),
      type: 'group',
      name: input.name,
      createdBy: input.createdBy,
      memberIds: [...input.memberIds].sort(),
      createdAt: now,
      lastActivityAt: now,
    };
    this.chats.set(chat.id, chat);
    return chat;
  }
  async addMember(chatId: string, userId: string): Promise<void> {
    const chat = this.chats.get(chatId);
    if (chat) chat.memberIds = [...chat.memberIds, userId].sort();
  }
  async removeMember(chatId: string, userId: string): Promise<void> {
    const chat = this.chats.get(chatId);
    if (chat) chat.memberIds = chat.memberIds.filter((memberId) => memberId !== userId);
  }
  async touchActivity(chatId: string, at: Date): Promise<void> {
    const chat = this.chats.get(chatId);
    if (chat) chat.lastActivityAt = at;
  }
  async findById(chatId: string): Promise<Chat | null> {
    return this.chats.get(chatId) ?? null;
  }
  async findByMember(userId: string): Promise<Chat[]> {
    return [...this.chats.values()]
      .filter((chat) => chat.memberIds.includes(userId))
      .sort((first, second) => second.lastActivityAt.getTime() - first.lastActivityAt.getTime());
  }
}

/** Monotonic fake clock so message ordering is deterministic. */
export class InMemoryMessageStore implements MessageStore, ReadReceiptStore {
  private readonly messages = new Map<string, Message>(); // key: chatId/messageId
  private readonly lastSeen = new Map<string, LastSeen>();
  private tick = 0;

  private now(): Date {
    return new Date(Date.UTC(2026, 0, 1) + ++this.tick * 1000);
  }
  private key(chatId: string, messageId: string): string {
    return `${chatId}/${messageId}`;
  }

  async add(chatId: string, input: { senderId: string; text: string }): Promise<Message> {
    const message: Message = {
      id: randomUUID().replace(/-/g, '').slice(0, 20),
      chatId,
      senderId: input.senderId,
      text: input.text,
      createdAt: this.now(),
      editedAt: null,
      deletedAt: null,
      readBy: {},
    };
    this.messages.set(this.key(chatId, message.id), message);
    return { ...message };
  }
  async get(chatId: string, messageId: string): Promise<Message | null> {
    const message = this.messages.get(this.key(chatId, messageId));
    return message ? { ...message, readBy: { ...message.readBy } } : null;
  }
  async listLatest(chatId: string, limit: number, beforeMessage?: Message): Promise<Message[]> {
    return [...this.messages.values()]
      .filter((message) => message.chatId === chatId)
      .filter((message) => !beforeMessage || message.createdAt < beforeMessage.createdAt)
      .sort((first, second) => first.createdAt.getTime() - second.createdAt.getTime())
      .slice(-limit)
      .map((message) => ({ ...message, readBy: { ...message.readBy } }));
  }
  async updateText(chatId: string, messageId: string, text: string): Promise<Message> {
    const message = this.mustGet(chatId, messageId);
    message.text = text;
    message.editedAt = this.now();
    return { ...message };
  }
  async softDelete(chatId: string, messageId: string): Promise<Message> {
    const message = this.mustGet(chatId, messageId);
    message.text = null;
    message.deletedAt = this.now();
    return { ...message };
  }
  async markRead(chatId: string, messageId: string, userId: string): Promise<Date> {
    const message = this.mustGet(chatId, messageId);
    const existing = message.readBy[userId];
    if (existing) return existing;
    const at = this.now();
    message.readBy[userId] = at;
    return at;
  }
  async setLastSeen(chatId: string, userId: string, messageId: string): Promise<LastSeen> {
    const entry: LastSeen = { chatId, userId, messageId, updatedAt: this.now() };
    this.lastSeen.set(`${chatId}/${userId}`, entry);
    return entry;
  }
  getLastSeen(chatId: string, userId: string): LastSeen | undefined {
    return this.lastSeen.get(`${chatId}/${userId}`);
  }

  private mustGet(chatId: string, messageId: string): Message {
    const message = this.messages.get(this.key(chatId, messageId));
    if (!message) throw new Error('fake store: missing message');
    return message;
  }
}
