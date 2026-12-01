import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { startTestDatabase, TestDatabase } from './support/test-database';
import { AuthModule } from '../src/auth/auth.module';
import { ChatsModule } from '../src/chats/chats.module';
import { configureApp } from '../src/common/app-setup';
import { FirebaseModule } from '../src/firebase/firebase.module';
import { MessagesModule } from '../src/messages/messages.module';
import { PrismaModule } from '../src/prisma/prisma.module';
import { UsersModule } from '../src/users/users.module';

/**
 * Boots the real Nest modules (real DI wiring, real Prisma and Firestore adapters).
 * PostgreSQL is a real server with the real migrations; Firestore is the emulator. Runs only when FIRESTORE_EMULATOR_HOST is set.
 */
const describeIfEmulator = process.env['FIRESTORE_EMULATOR_HOST'] ? describe : describe.skip;

interface Body {
  [key: string]: unknown;
}

describeIfEmulator('Full stack (pg-mem + Firestore emulator)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let database: TestDatabase;

  beforeAll(async () => {
    // Real PostgreSQL with the real migrations; PrismaService reads DATABASE_URL.
    database = await startTestDatabase();
    process.env['DATABASE_URL'] = database.url;
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ FIREBASE_PROJECT_ID: 'demo-chat', AUTH_MODE: 'off' })],
        }),
        PrismaModule,
        FirebaseModule,
        UsersModule,
        AuthModule,
        ChatsModule,
        MessagesModule,
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    http = request(app.getHttpServer());
  });
  afterAll(async () => {
    await app.close();
    await database.stop();
  }, 120_000);

  it('runs the six endpoints end to end', async () => {
    const alice = ((await http.post('/users').send({ displayName: 'Alice' })).body as Body)['id'] as string;
    const bob = ((await http.post('/users').send({ displayName: 'Bob' })).body as Body)['id'] as string;

    const created = await http.post('/chat/create').send({ userAId: alice, userBId: bob });
    expect(created.status).toBe(201);
    const chatId = (created.body as Body)['chatId'] as string;
    expect((await http.post('/chat/create').send({ userAId: bob, userBId: alice })).status).toBe(200);

    const sent = await http.post(`/chat/${chatId}/message/send`).send({ senderId: alice, text: 'hello' });
    expect(sent.status).toBe(201);
    const messageId = (sent.body as Body)['id'] as string;
    await http.post(`/chat/${chatId}/message/send`).send({ senderId: bob, text: 'hi' });

    const list = await http.get(`/chat/${chatId}/messages?limit=50`);
    expect(((list.body as Body)['messages'] as Body[]).map((message) => message['text'])).toEqual(['hello', 'hi']);

    expect((await http.post(`/chat/${chatId}/message/${messageId}/read`).send({ userId: bob })).status).toBe(200);
    expect((await http.post(`/chat/${chatId}/lastseen`).send({ userId: bob, messageId })).status).toBe(200);

    const chatList = await http.get(`/user/${alice}/chats`);
    expect(((chatList.body as Body)['chats'] as Body[]).map((chat) => chat['id'])).toEqual([chatId]);
  });
});
