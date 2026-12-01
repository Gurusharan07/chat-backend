import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { AuthUserId } from '../auth/auth-user.decorator';
import { assertSameUser } from '../auth/auth.types';
import {
  DeleteMessageQuery,
  EditMessageDto,
  LastSeenDto,
  ListMessagesQuery,
  SendMessageDto,
  UserActionDto,
} from './dto';
import { LastSeen, Message } from './message.model';
import { MessagesService } from './messages.service';

@Controller('chat/:chatId')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  /** 2. Send message (201). */
  @Post('message/send')
  send(
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @Body() dto: SendMessageDto,
    @AuthUserId() authUserId: string | undefined,
  ): Promise<Message> {
    assertSameUser(authUserId, dto.senderId);
    return this.messages.send(chatId, dto.senderId, dto.text);
  }

  /**
   * 3. Get messages, ordered by timestamp ascending. Returns the latest `limit` (default 50).
   * Use `before=<messageId>` (or the returned `nextBefore`) to load older messages.
   */
  @Get('messages')
  list(
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @Query() query: ListMessagesQuery,
    @AuthUserId() authUserId: string | undefined,
  ): Promise<{ messages: Message[]; nextBefore: string | null }> {
    return this.messages.list(chatId, query.limit, query.before, authUserId);
  }

  /** 4. Mark message read. */
  @Post('message/:messageId/read')
  @HttpCode(200)
  markRead(
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @Param('messageId') messageId: string,
    @Body() dto: UserActionDto,
    @AuthUserId() authUserId: string | undefined,
  ): Promise<{ messageId: string; userId: string; readAt: Date }> {
    assertSameUser(authUserId, dto.userId);
    return this.messages.markRead(chatId, messageId, dto.userId);
  }

  /** 5. Update last seen message for a user. */
  @Post('lastseen')
  @HttpCode(200)
  lastSeen(
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @Body() dto: LastSeenDto,
    @AuthUserId() authUserId: string | undefined,
  ): Promise<LastSeen> {
    assertSameUser(authUserId, dto.userId);
    return this.messages.updateLastSeen(chatId, dto.userId, dto.messageId);
  }

  /** Bonus: edit own message. */
  @Patch('message/:messageId')
  edit(
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @Param('messageId') messageId: string,
    @Body() dto: EditMessageDto,
    @AuthUserId() authUserId: string | undefined,
  ): Promise<Message> {
    assertSameUser(authUserId, dto.userId);
    return this.messages.edit(chatId, messageId, dto.userId, dto.text);
  }

  /** Bonus: soft-delete own message. */
  @Delete('message/:messageId')
  delete(
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @Param('messageId') messageId: string,
    @Query() query: DeleteMessageQuery,
    @AuthUserId() authUserId: string | undefined,
  ): Promise<Message> {
    assertSameUser(authUserId, query.userId);
    return this.messages.delete(chatId, messageId, query.userId);
  }
}
