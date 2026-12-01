export type ChatType = 'direct' | 'group';

export interface Chat {
  id: string;
  type: ChatType;
  /** Group name; null for 1:1 chats. */
  name: string | null;
  /** Who created a group (the only user allowed to remove other members); null for 1:1 chats. */
  createdBy: string | null;
  memberIds: string[];
  createdAt: Date;
  /** Time of the latest message (or creation). Chat lists are sorted by this, newest first. */
  lastActivityAt: Date;
}
