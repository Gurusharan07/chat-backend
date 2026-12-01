export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  /** null once the message is deleted (soft delete: the row stays so ids and ordering are stable). */
  text: string | null;
  createdAt: Date;
  editedAt: Date | null;
  deletedAt: Date | null;
  /** userId -> when that user first marked the message read. */
  readBy: Record<string, Date>;
}

export interface LastSeen {
  chatId: string;
  userId: string;
  messageId: string;
  updatedAt: Date;
}
