import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../src/common/app-setup';
import { CHAT_REPOSITORY } from '../src/chats/chat.repository';
import { ChatsController } from '../src/chats/chats.controller';
import { ChatsService } from '../src/chats/chats.service';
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

describe('Chat API (HTTP, in-memory adapters)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    const store = new InMemoryMessageStore();
    const moduleRef = await Test.createTestingModule({
      controllers: [UsersController, ChatsController, MessagesController],
      providers: [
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

  const newUser = async (name: string): Promise<string> =>
    ((await http.post('/users').send({ displayName: name })).body as Body)['id'] as string;

  it('runs the whole flow across all six endpoints', async () => {
    const alice = await newUser('Alice');
    const bob = await newUser('Bob');

    // 1. create or get
    const createdResponse = await http.post('/chat/create').send({ userAId: alice, userBId: bob });
    expect(createdResponse.status).toBe(201);
    const chatId = (createdResponse.body as Body)['chatId'] as string;
    const existingChatResponse = await http.post('/chat/create').send({ userAId: bob, userBId: alice });
    expect(existingChatResponse.status).toBe(200);
    expect((existingChatResponse.body as Body)['chatId']).toBe(chatId);

    // 2. send
    const firstMessage = await http.post(`/chat/${chatId}/message/send`).send({ senderId: alice, text: 'hi' });
    expect(firstMessage.status).toBe(201);
    const secondMessage = await http.post(`/chat/${chatId}/message/send`).send({ senderId: bob, text: ' hello ' });
    const firstMessageId = (firstMessage.body as Body)['id'] as string;
    const secondMessageId = (secondMessage.body as Body)['id'] as string;
    expect((secondMessage.body as Body)['text']).toBe('hello');

    // 3. get messages, ordered, honours limit
    const allMessages = await http.get(`/chat/${chatId}/messages`);
    expect(((allMessages.body as Body)['messages'] as Body[]).map((message) => message['id'])).toEqual([firstMessageId, secondMessageId]);
    const limitedMessages = await http.get(`/chat/${chatId}/messages?limit=1`);
    expect(((limitedMessages.body as Body)['messages'] as Body[]).map((message) => message['id'])).toEqual([secondMessageId]);

    // 4. read receipt
    const readResponse = await http.post(`/chat/${chatId}/message/${firstMessageId}/read`).send({ userId: bob });
    expect(readResponse.status).toBe(200);
    const messagesAfterRead = await http.get(`/chat/${chatId}/messages`);
    const firstListed = ((messagesAfterRead.body as Body)['messages'] as Body[])[0] as Body;
    expect(Object.keys(firstListed['readBy'] as Body)).toEqual([bob]);

    // 5. last seen
    const lastSeenResponse = await http.post(`/chat/${chatId}/lastseen`).send({ userId: alice, messageId: secondMessageId });
    expect(lastSeenResponse.status).toBe(200);
    expect((lastSeenResponse.body as Body)['messageId']).toBe(secondMessageId);

    // 6. list user chats
    const chatListResponse = await http.get(`/user/${alice}/chats`);
    const userChats = (chatListResponse.body as Body)['chats'] as Body[];
    expect(userChats).toHaveLength(1);
    expect((userChats[0] as Body)['memberIds']).toEqual([alice, bob].sort());

    // bonus: edit + delete
    const editResponse = await http
      .patch(`/chat/${chatId}/message/${firstMessageId}`)
      .send({ userId: alice, text: 'hi there' });
    expect((editResponse.body as Body)['text']).toBe('hi there');
    const deleteResponse = await http.delete(`/chat/${chatId}/message/${firstMessageId}?userId=${alice}`);
    expect((deleteResponse.body as Body)['text']).toBeNull();
  });

  it('supports group chats and paging with the before cursor', async () => {
    const alice = await newUser('Alice');
    const bob = await newUser('Bob');
    const cy = await newUser('Cy');

    const groupResponse = await http
      .post('/chat/group')
      .send({ creatorId: alice, name: ' Team ', memberIds: [bob] });
    expect(groupResponse.status).toBe(201);
    const groupId = (groupResponse.body as Body)['chatId'] as string;

    const added = await http.post(`/chat/${groupId}/members`).send({ requesterId: bob, userId: cy });
    expect(added.status).toBe(200);
    expect(((added.body as Body)['memberIds'] as string[]).length).toBe(3);
    expect((await http.delete(`/chat/${groupId}/members/${cy}?requesterId=${bob}`)).status).toBe(403);
    expect((await http.delete(`/chat/${groupId}/members/${cy}?requesterId=${cy}`)).status).toBe(200);

    for (const text of ['1', '2', '3']) {
      await http.post(`/chat/${groupId}/message/send`).send({ senderId: alice, text });
    }
    const firstPage = await http.get(`/chat/${groupId}/messages?limit=2`);
    const firstBody = firstPage.body as Body;
    expect((firstBody['messages'] as Body[]).map((message) => message['text'])).toEqual(['2', '3']);
    const secondPage = await http.get(`/chat/${groupId}/messages?limit=2&before=${String(firstBody['nextBefore'])}`);
    expect(((secondPage.body as Body)['messages'] as Body[]).map((message) => message['text'])).toEqual(['1']);
    expect((secondPage.body as Body)['nextBefore']).toBeNull();
  });

  it('maps errors to HTTP statuses', async () => {
    const alice = await newUser('A');
    const bob = await newUser('B');
    const eve = await newUser('E');
    const chatId = (
      (await http.post('/chat/create').send({ userAId: alice, userBId: bob })).body as Body
    )['chatId'] as string;

    expect((await http.post('/chat/create').send({ userAId: alice })).status).toBe(400);
    expect((await http.post('/chat/create').send({ userAId: alice, userBId: alice })).status).toBe(400);
    expect(
      (
        await http
          .post('/chat/create')
          .send({ userAId: alice, userBId: '11111111-1111-4111-8111-111111111111' })
      ).status,
    ).toBe(404);
    expect((await http.get('/chat/not-a-uuid/messages')).status).toBe(400);
    expect((await http.get(`/chat/${chatId}/messages?limit=0`)).status).toBe(400);
    expect(
      (await http.post(`/chat/${chatId}/message/send`).send({ senderId: eve, text: 'x' })).status,
    ).toBe(403);
    expect(
      (await http.post(`/chat/${chatId}/message/send`).send({ senderId: alice, text: '   ' })).status,
    ).toBe(400);
    expect((await http.post(`/chat/${chatId}/message/nope/read`).send({ userId: bob })).status).toBe(404);
  });
});
