import { ForbiddenError, NotFoundError, ValidationError } from '../common/domain-errors';
import {
  InMemoryChatRepository,
  InMemoryMessageStore,
  InMemoryUserRepository,
} from '../../test/fakes/in-memory';
import { ChatsService } from '../chats/chats.service';
import { UsersService } from '../users/users.service';
import { MessagesService } from './messages.service';

describe('MessagesService', () => {
  const setup = async () => {
    const users = new UsersService(new InMemoryUserRepository());
    const chats = new ChatsService(new InMemoryChatRepository(), users);
    const store = new InMemoryMessageStore();
    const service = new MessagesService(chats, store, store);
    const alice = await users.create('Asha');
    const bob = await users.create('Bo');
    const outsider = await users.create('Cy');
    const { chat } = await chats.createOrGetDirect(alice.id, bob.id);
    return { service, store, chats, users, chatId: chat.id, alice: alice.id, bob: bob.id, outsider: outsider.id };
  };

  it('only members can send', async () => {
    const { service, chatId, outsider } = await setup();
    await expect(service.send(chatId, outsider, 'hi')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('returns the latest N messages in ascending order', async () => {
    const { service, chatId, alice } = await setup();
    for (const text of ['1', '2', '3', '4']) await service.send(chatId, alice, text);
    const page = await service.list(chatId, 3);
    expect(page.messages.map((message) => message.text)).toEqual(['2', '3', '4']);
  });

  it('pages backwards with the before cursor and ends with a null cursor', async () => {
    const { service, chatId, alice } = await setup();
    for (const text of ['1', '2', '3', '4', '5']) await service.send(chatId, alice, text);
    const firstPage = await service.list(chatId, 2);
    expect(firstPage.messages.map((message) => message.text)).toEqual(['4', '5']);
    expect(firstPage.nextBefore).not.toBeNull();
    const secondPage = await service.list(chatId, 2, firstPage.nextBefore ?? undefined);
    expect(secondPage.messages.map((message) => message.text)).toEqual(['2', '3']);
    const lastPage = await service.list(chatId, 2, secondPage.nextBefore ?? undefined);
    expect(lastPage.messages.map((message) => message.text)).toEqual(['1']);
    expect(lastPage.nextBefore).toBeNull();
    await expect(service.list(chatId, 2, 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('moves the chat to the top of the chat list when a message is sent', async () => {
    const { service, chats, users, chatId, alice, bob } = await setup();
    const cy = await users.create('Cy');
    await chats.createOrGetDirect(alice, cy.id); // newer chat, so it starts on top
    expect((await chats.listForUser(alice))[0]?.id).not.toBe(chatId);
    await service.send(chatId, bob, 'ping');
    expect((await chats.listForUser(alice))[0]?.id).toBe(chatId);
  });

  it('marks read idempotently and keeps the first read time', async () => {
    const { service, chatId, alice, bob } = await setup();
    const sentMessage = await service.send(chatId, alice, 'hello');
    const first = await service.markRead(chatId, sentMessage.id, bob);
    const second = await service.markRead(chatId, sentMessage.id, bob);
    expect(second.readAt).toEqual(first.readAt);
    const [stored] = (await service.list(chatId, 10)).messages;
    expect(Object.keys(stored?.readBy ?? {})).toEqual([bob]);
  });

  it('rejects reading own message, unknown message and non-members', async () => {
    const { service, chatId, alice, outsider } = await setup();
    const sentMessage = await service.send(chatId, alice, 'hello');
    await expect(service.markRead(chatId, sentMessage.id, alice)).rejects.toBeInstanceOf(ValidationError);
    await expect(service.markRead(chatId, 'nope', alice)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.markRead(chatId, sentMessage.id, outsider)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('stores last seen per user and requires the message to exist', async () => {
    const { service, store, chatId, alice, bob } = await setup();
    const sentMessage = await service.send(chatId, alice, 'hello');
    await service.updateLastSeen(chatId, bob, sentMessage.id);
    expect(store.getLastSeen(chatId, bob)?.messageId).toBe(sentMessage.id);
    expect(store.getLastSeen(chatId, alice)).toBeUndefined();
    await expect(service.updateLastSeen(chatId, bob, 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('lets only the sender edit or delete; delete is soft and idempotent', async () => {
    const { service, chatId, alice, bob } = await setup();
    const sentMessage = await service.send(chatId, alice, 'typo');
    await expect(service.edit(chatId, sentMessage.id, bob, 'x')).rejects.toBeInstanceOf(ForbiddenError);
    const edited = await service.edit(chatId, sentMessage.id, alice, 'fixed');
    expect(edited.text).toBe('fixed');
    expect(edited.editedAt).not.toBeNull();
    const deleted = await service.delete(chatId, sentMessage.id, alice);
    expect(deleted.text).toBeNull();
    const again = await service.delete(chatId, sentMessage.id, alice);
    expect(again.deletedAt).toEqual(deleted.deletedAt);
    await expect(service.edit(chatId, sentMessage.id, alice, 'z')).rejects.toBeInstanceOf(ValidationError);
  });
});
