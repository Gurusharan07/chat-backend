import { Inject, Injectable, Logger } from '@nestjs/common';
import { ForbiddenError, NotFoundError, ValidationError } from '../common/domain-errors';
import { UsersService } from '../users/users.service';
import { Chat } from './chat.model';
import { CHAT_REPOSITORY, ChatRepository } from './chat.repository';
import { MAX_GROUP_MEMBERS } from './dto';

@Injectable()
export class ChatsService {
  private readonly logger = new Logger(ChatsService.name);

  constructor(
    @Inject(CHAT_REPOSITORY) private readonly chats: ChatRepository,
    private readonly users: UsersService,
  ) {}

  async createOrGetDirect(userAId: string, userBId: string): Promise<{ chat: Chat; created: boolean }> {
    // Step 1: a chat needs two different people.
    if (userAId === userBId) throw new ValidationError('A chat needs two different users');
    // Step 2: both users must exist in the relational database.
    await this.users.assertAllExist([userAId, userBId]);
    // Step 3: return the existing chat for this pair, or create it.
    return this.chats.findOrCreateDirect(userAId, userBId);
  }

  async createGroup(creatorId: string, name: string, otherMemberIds: readonly string[]): Promise<Chat> {
    // Step 1: the creator is always a member; remove duplicates.
    const memberIds = [...new Set([creatorId, ...otherMemberIds])];
    if (memberIds.length < 2) throw new ValidationError('A group needs at least one other member');
    if (memberIds.length > MAX_GROUP_MEMBERS) throw new ValidationError('Too many group members');
    // Step 2: everyone must exist.
    await this.users.assertAllExist(memberIds);
    // Step 3: create the group with all its members.
    return this.chats.createGroup({ name, createdBy: creatorId, memberIds });
  }

  async addMember(chatId: string, requesterId: string, userId: string): Promise<Chat> {
    // Step 1: only members of a group can add people to it.
    const chat = await this.assertGroupMember(chatId, requesterId);
    if (chat.memberIds.includes(userId)) throw new ValidationError('User is already a member');
    if (chat.memberIds.length >= MAX_GROUP_MEMBERS) throw new ValidationError('Group is full');
    // Step 2: the new user must exist, then join.
    await this.users.getOrThrow(userId);
    await this.chats.addMember(chatId, userId);
    return this.getOrThrow(chatId);
  }

  async removeMember(chatId: string, requesterId: string, userId: string): Promise<Chat> {
    // Step 1: the requester must be in the group.
    const chat = await this.assertGroupMember(chatId, requesterId);
    // Step 2: leaving is always allowed; removing someone else is for the creator only.
    if (requesterId !== userId && requesterId !== chat.createdBy) {
      throw new ForbiddenError('Only the group creator can remove other members');
    }
    // Step 3: the target must be in the group, then remove.
    if (!chat.memberIds.includes(userId)) throw new NotFoundError(`User ${userId} is not in chat ${chatId}`);
    await this.chats.removeMember(chatId, userId);
    return this.getOrThrow(chatId);
  }

  async listForUser(userId: string): Promise<Chat[]> {
    // The user must exist, then we return their chats, most recent activity first.
    await this.users.getOrThrow(userId);
    return this.chats.findByMember(userId);
  }

  async getOrThrow(chatId: string): Promise<Chat> {
    const chat = await this.chats.findById(chatId);
    if (!chat) throw new NotFoundError(`Chat ${chatId} not found`);
    return chat;
  }

  /** Used by the messaging layer: the chat must exist and the user must belong to it. */
  async assertMember(chatId: string, userId: string): Promise<Chat> {
    const chat = await this.getOrThrow(chatId);
    if (!chat.memberIds.includes(userId)) {
      throw new ForbiddenError(`User ${userId} is not a member of chat ${chatId}`);
    }
    return chat;
  }

  /**
   * Moves the chat to the top of its members' lists. The message is already stored in Firestore,
   * so a failure here must not make the send look failed: it is logged and ignored.
   */
  async recordActivity(chatId: string, at: Date): Promise<void> {
    try {
      await this.chats.touchActivity(chatId, at);
    } catch (error) {
      this.logger.warn(`Could not update lastActivityAt for chat ${chatId}: ${String(error)}`);
    }
  }

  private async assertGroupMember(chatId: string, userId: string): Promise<Chat> {
    const chat = await this.assertMember(chatId, userId);
    if (chat.type !== 'group') throw new ValidationError('Only group chats can change members');
    return chat;
  }
}
