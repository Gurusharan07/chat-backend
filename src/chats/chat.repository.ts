import { Chat } from './chat.model';

export const CHAT_REPOSITORY = Symbol('CHAT_REPOSITORY');

export interface NewGroupChat {
  name: string;
  createdBy: string;
  /** Includes the creator. */
  memberIds: string[];
}

export interface ChatRepository {
  /** Atomically returns the existing 1:1 chat for the pair, or creates it. */
  findOrCreateDirect(userAId: string, userBId: string): Promise<{ chat: Chat; created: boolean }>;
  createGroup(input: NewGroupChat): Promise<Chat>;
  findById(chatId: string): Promise<Chat | null>;
  /** All chats of a user, most recent activity first. */
  findByMember(userId: string): Promise<Chat[]>;
  addMember(chatId: string, userId: string): Promise<void>;
  removeMember(chatId: string, userId: string): Promise<void>;
  /** Records that something happened in the chat (a new message). */
  touchActivity(chatId: string, at: Date): Promise<void>;
}
