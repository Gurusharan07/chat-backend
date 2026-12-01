import { randomUUID } from 'crypto';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { FirestoreMessageStore } from '../src/messages/firestore-message.store';

/** Runs only against the Firestore emulator: FIRESTORE_EMULATOR_HOST=localhost:8080 npm test */
const describeIfEmulator = process.env['FIRESTORE_EMULATOR_HOST'] ? describe : describe.skip;

describeIfEmulator('FirestoreMessageStore (emulator)', () => {
  const store = new FirestoreMessageStore(
    getFirestore(getApps()[0] ?? initializeApp({ projectId: 'demo-chat' })),
  );
  const chatId = randomUUID();
  const alice = randomUUID();
  const bob = randomUUID();

  it('stores, orders, limits, reads, edits, deletes and tracks last seen', async () => {
    const firstMessage = await store.add(chatId, { senderId: alice, text: 'one' });
    const secondMessage = await store.add(chatId, { senderId: bob, text: 'two' });
    const thirdMessage = await store.add(chatId, { senderId: alice, text: 'three' });
    expect(firstMessage.createdAt.getTime()).toBeLessThanOrEqual(secondMessage.createdAt.getTime());

    expect((await store.listLatest(chatId, 50)).map((message) => message.text)).toEqual(['one', 'two', 'three']);
    expect((await store.listLatest(chatId, 2)).map((message) => message.id)).toEqual([secondMessage.id, thirdMessage.id]);

    // Paging backwards: messages older than the third one.
    expect((await store.listLatest(chatId, 50, thirdMessage)).map((message) => message.text)).toEqual(['one', 'two']);
    expect((await store.listLatest(chatId, 1, thirdMessage)).map((message) => message.text)).toEqual(['two']);

    const first = await store.markRead(chatId, firstMessage.id, bob);
    const second = await store.markRead(chatId, firstMessage.id, bob);
    expect(second).toEqual(first);
    const afterRead = await store.get(chatId, firstMessage.id);
    expect(Object.keys(afterRead?.readBy ?? {})).toEqual([bob]);

    expect((await store.updateText(chatId, firstMessage.id, 'edited')).editedAt).not.toBeNull();
    const deleted = await store.softDelete(chatId, firstMessage.id);
    expect(deleted.text).toBeNull();
    expect(deleted.deletedAt).not.toBeNull();

    const seen = await store.setLastSeen(chatId, bob, thirdMessage.id);
    expect(seen.messageId).toBe(thirdMessage.id);
    expect(await store.get(chatId, 'missing')).toBeNull();
  });
});
