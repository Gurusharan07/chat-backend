import { LastSeen, Message } from './message.model';

export const MESSAGE_STORE = Symbol('MESSAGE_STORE');
export const READ_RECEIPT_STORE = Symbol('READ_RECEIPT_STORE');

export interface MessageStore {
  add(chatId: string, input: { senderId: string; text: string }): Promise<Message>;
  get(chatId: string, messageId: string): Promise<Message | null>;
  /**
   * The newest `limit` messages, returned oldest-first (ascending timestamp).
   * With `beforeMessage`, only messages older than that one (used to page backwards).
   */
  listLatest(chatId: string, limit: number, beforeMessage?: Message): Promise<Message[]>;
  updateText(chatId: string, messageId: string, text: string): Promise<Message>;
  softDelete(chatId: string, messageId: string): Promise<Message>;
}

export interface ReadReceiptStore {
  /** Idempotent: if the user already read the message, the original read time is kept. */
  markRead(chatId: string, messageId: string, userId: string): Promise<Date>;
  setLastSeen(chatId: string, userId: string, messageId: string): Promise<LastSeen>;
}
