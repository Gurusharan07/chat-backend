import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AuthController } from '../src/auth/auth.controller';
import { AuthGuard } from '../src/auth/auth.guard';
import { AuthService } from '../src/auth/auth.service';
import { CHAT_REPOSITORY } from '../src/chats/chat.repository';
import { ChatsController } from '../src/chats/chats.controller';
import { ChatsService } from '../src/chats/chats.service';
import { configureApp } from '../src/common/app-setup';
import { HealthController } from '../src/common/health.controller';
import { MESSAGE_STORE, READ_RECEIPT_STORE } from '../src/messages/message.store';
import { MessagesController } from '../src/messages/messages.controller';
import { MessagesService } from '../src/messages/messages.service';
import { USER_REPOSITORY } from '../src/users/user.repository';
import { UsersController } from '../src/users/users.controller';
import { UsersService } from '../src/users/users.service';
import {
  InMemoryChatRepository,
  InMemoryMessageStore,
  InMemoryUserRepository,
} from './fakes/in-memory';

interface Body {
  [key: string]: unknown;
}

describe('JWT auth mode (HTTP, in-memory adapters)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    const store = new InMemoryMessageStore();
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ AUTH_MODE: 'jwt' })],
        }),
        JwtModule.register({ secret: 'test-secret', signOptions: { expiresIn: '1h' } }),
      ],
      controllers: [HealthController, AuthController, UsersController, ChatsController, MessagesController],
      providers: [
        AuthService,
        { provide: APP_GUARD, useClass: AuthGuard },
        UsersService,
        ChatsService,
        MessagesService,
        { provide: USER_REPOSITORY, useValue: new InMemoryUserRepository() },
        { provide: CHAT_REPOSITORY, useValue: new InMemoryChatRepository() },
        { provide: MESSAGE_STORE, useValue: store },
        { provide: READ_RECEIPT_STORE, useValue: store },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    http = request(app.getHttpServer());
  });
  afterAll(() => app.close());

  const signUp = async (name: string): Promise<{ id: string; token: string }> => {
    const id = ((await http.post('/users').send({ displayName: name })).body as Body)['id'] as string;
    const token = ((await http.post('/auth/token').send({ userId: id })).body as Body)['accessToken'] as string;
    return { id, token };
  };
  const bearer = (token: string): [string, string] => ['Authorization', `Bearer ${token}`];

  it('keeps health and sign-up public, everything else needs a token', async () => {
    expect((await http.get('/health')).status).toBe(200);
    const alice = await signUp('Alice');
    expect((await http.get(`/user/${alice.id}/chats`)).status).toBe(401);
    expect((await http.get(`/user/${alice.id}/chats`).set('Authorization', 'Bearer nonsense')).status).toBe(401);
    expect((await http.get(`/user/${alice.id}/chats`).set(...bearer(alice.token))).status).toBe(200);
  });

  it('only accepts the token owner as the acting user', async () => {
    const alice = await signUp('Alice');
    const bob = await signUp('Bob');
    const eve = await signUp('Eve');

    const chat = await http
      .post('/chat/create')
      .set(...bearer(alice.token))
      .send({ userAId: alice.id, userBId: bob.id });
    const chatId = (chat.body as Body)['chatId'] as string;

    // Eve cannot create a chat between Alice and Bob, nor send as Alice.
    expect(
      (await http.post('/chat/create').set(...bearer(eve.token)).send({ userAId: alice.id, userBId: bob.id }))
        .status,
    ).toBe(403);
    expect(
      (await http.post(`/chat/${chatId}/message/send`).set(...bearer(eve.token)).send({ senderId: alice.id, text: 'x' }))
        .status,
    ).toBe(403);
    // Eve is not a member, so she cannot read the chat either.
    expect((await http.get(`/chat/${chatId}/messages`).set(...bearer(eve.token))).status).toBe(403);
    // Alice can send and Bob can read.
    expect(
      (await http.post(`/chat/${chatId}/message/send`).set(...bearer(alice.token)).send({ senderId: alice.id, text: 'hi' }))
        .status,
    ).toBe(201);
    const list = await http.get(`/chat/${chatId}/messages`).set(...bearer(bob.token));
    expect(list.status).toBe(200);
    expect(((list.body as Body)['messages'] as Body[]).length).toBe(1);
  });
});
