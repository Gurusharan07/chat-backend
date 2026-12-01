import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { CHAT_REPOSITORY } from './chat.repository';
import { ChatsController } from './chats.controller';
import { ChatsService } from './chats.service';
import { PrismaChatRepository } from './prisma-chat.repository';

@Module({
  imports: [UsersModule],
  controllers: [ChatsController],
  providers: [ChatsService, { provide: CHAT_REPOSITORY, useClass: PrismaChatRepository }],
  exports: [ChatsService],
})
export class ChatsModule {}
