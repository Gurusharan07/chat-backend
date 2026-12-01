import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { AuthUserId } from '../auth/auth-user.decorator';
import { assertSameUser } from '../auth/auth.types';
import { AddMemberDto, CreateChatDto, CreateGroupChatDto, RemoveMemberQuery } from './dto';
import { Chat } from './chat.model';
import { ChatsService } from './chats.service';

@Controller()
export class ChatsController {
  constructor(private readonly chats: ChatsService) {}

  /** 1. Create or get a 1:1 chat. 201 when created, 200 when the chat already existed. */
  @Post('chat/create')
  @HttpCode(200)
  async create(
    @Body() dto: CreateChatDto,
    @AuthUserId() authUserId: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ chatId: string }> {
    // With auth on, the caller must be one of the two users.
    if (authUserId !== undefined && authUserId !== dto.userAId && authUserId !== dto.userBId) {
      assertSameUser(authUserId, dto.userAId);
    }
    const { chat, created } = await this.chats.createOrGetDirect(dto.userAId, dto.userBId);
    if (created) response.status(201);
    return { chatId: chat.id };
  }

  /** 6. List a user's chats with member ids, most recent activity first. */
  @Get('user/:userId/chats')
  async listForUser(
    @Param('userId', ParseUUIDPipe) userId: string,
    @AuthUserId() authUserId: string | undefined,
  ): Promise<{ chats: Chat[] }> {
    assertSameUser(authUserId, userId);
    return { chats: await this.chats.listForUser(userId) };
  }

  /** Bonus: create a group chat. The creator is added automatically. */
  @Post('chat/group')
  async createGroup(
    @Body() dto: CreateGroupChatDto,
    @AuthUserId() authUserId: string | undefined,
  ): Promise<{ chatId: string; chat: Chat }> {
    assertSameUser(authUserId, dto.creatorId);
    const chat = await this.chats.createGroup(dto.creatorId, dto.name, dto.memberIds);
    return { chatId: chat.id, chat };
  }

  /** Bonus: add a member to a group. */
  @Post('chat/:chatId/members')
  @HttpCode(200)
  async addMember(
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @Body() dto: AddMemberDto,
    @AuthUserId() authUserId: string | undefined,
  ): Promise<Chat> {
    assertSameUser(authUserId, dto.requesterId);
    return this.chats.addMember(chatId, dto.requesterId, dto.userId);
  }

  /** Bonus: leave a group (requesterId = userId) or, as creator, remove someone. */
  @Delete('chat/:chatId/members/:userId')
  async removeMember(
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Query() query: RemoveMemberQuery,
    @AuthUserId() authUserId: string | undefined,
  ): Promise<Chat> {
    assertSameUser(authUserId, query.requesterId);
    return this.chats.removeMember(chatId, query.requesterId, userId);
  }
}
