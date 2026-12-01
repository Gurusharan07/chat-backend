import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { ChatsModule } from './chats/chats.module';
import { HealthController } from './common/health.controller';
import { FirebaseModule } from './firebase/firebase.module';
import { MessagesModule } from './messages/messages.module';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';

@Module({
  controllers: [HealthController],
  imports: [
    // Reads .env (DATABASE_URL, Firebase and auth settings).
    ConfigModule.forRoot({ isGlobal: true }),
    // PostgreSQL through Prisma (users, chats, members).
    PrismaModule,
    // Firestore (messages, read receipts, last seen).
    FirebaseModule,
    UsersModule,
    AuthModule,
    ChatsModule,
    MessagesModule,
  ],
})
export class AppModule {}
