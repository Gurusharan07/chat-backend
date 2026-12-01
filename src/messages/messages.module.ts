import { Module } from '@nestjs/common';
import { ChatsModule } from '../chats/chats.module';
import { FirestoreMessageStore } from './firestore-message.store';
import { MESSAGE_STORE, READ_RECEIPT_STORE } from './message.store';
import { MessagesController } from './messages.controller';
import { MessagesService } from './messages.service';

@Module({
  imports: [ChatsModule],
  controllers: [MessagesController],
  providers: [
    MessagesService,
    FirestoreMessageStore,
    { provide: MESSAGE_STORE, useExisting: FirestoreMessageStore },
    { provide: READ_RECEIPT_STORE, useExisting: FirestoreMessageStore },
  ],
})
export class MessagesModule {}
