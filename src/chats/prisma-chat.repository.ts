import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Chat } from './chat.model';
import { ChatRepository, NewGroupChat } from './chat.repository';

/** Prisma error code for "unique constraint failed". */
const PRISMA_UNIQUE_VIOLATION = 'P2002';

/** Every chat query loads the members too, because Chat.memberIds is part of the model. */
const withMembers = { members: { select: { userId: true } } } satisfies Prisma.ChatInclude;
type ChatWithMembers = Prisma.ChatGetPayload<{ include: typeof withMembers }>;

@Injectable()
export class PrismaChatRepository implements ChatRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findOrCreateDirect(userAId: string, userBId: string): Promise<{ chat: Chat; created: boolean }> {
    // Canonical key: the two user ids sorted, so (A, B) and (B, A) give the same key.
    const directKey = [userAId, userBId].sort().join(':');
    // Fast path: the chat already exists.
    const existing = await this.findByDirectKey(directKey);
    if (existing) return { chat: existing, created: false };

    try {
      // Create the chat and both membership rows in one write.
      const created = await this.prisma.chat.create({
        data: {
          type: 'direct',
          directKey,
          members: { create: [{ userId: userAId }, { userId: userBId }] },
        },
        include: withMembers,
      });
      return { chat: toChat(created), created: true };
    } catch (error) {
      // Lost a race with a concurrent request for the same pair: the unique index rejected us.
      if (isUniqueViolation(error)) {
        const winner = await this.findByDirectKey(directKey);
        if (winner) return { chat: winner, created: false };
      }
      throw error;
    }
  }

  async createGroup(input: NewGroupChat): Promise<Chat> {
    // One write inserts the chat and all membership rows together.
    const created = await this.prisma.chat.create({
      data: {
        type: 'group',
        name: input.name,
        createdBy: input.createdBy,
        members: { create: input.memberIds.map((userId) => ({ userId })) },
      },
      include: withMembers,
    });
    return toChat(created);
  }

  async findById(chatId: string): Promise<Chat | null> {
    const chat = await this.prisma.chat.findUnique({ where: { id: chatId }, include: withMembers });
    return chat ? toChat(chat) : null;
  }

  async findByMember(userId: string): Promise<Chat[]> {
    // One query: chats where this user is a member, most recent activity first.
    const chats = await this.prisma.chat.findMany({
      where: { members: { some: { userId } } },
      include: withMembers,
      orderBy: { lastActivityAt: 'desc' },
    });
    return chats.map(toChat);
  }

  async addMember(chatId: string, userId: string): Promise<void> {
    await this.prisma.chatMember.create({ data: { chatId, userId } });
  }

  async removeMember(chatId: string, userId: string): Promise<void> {
    await this.prisma.chatMember.deleteMany({ where: { chatId, userId } });
  }

  async touchActivity(chatId: string, at: Date): Promise<void> {
    await this.prisma.chat.update({ where: { id: chatId }, data: { lastActivityAt: at } });
  }

  private async findByDirectKey(directKey: string): Promise<Chat | null> {
    const chat = await this.prisma.chat.findUnique({ where: { directKey }, include: withMembers });
    return chat ? toChat(chat) : null;
  }
}

function toChat(chat: ChatWithMembers): Chat {
  return {
    id: chat.id,
    type: chat.type,
    name: chat.name,
    createdBy: chat.createdBy,
    memberIds: chat.members.map((member) => member.userId).sort(),
    createdAt: chat.createdAt,
    lastActivityAt: chat.lastActivityAt,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === PRISMA_UNIQUE_VIOLATION;
}
