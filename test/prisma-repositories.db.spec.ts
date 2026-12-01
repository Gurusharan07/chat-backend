import { randomUUID } from 'crypto';
import { PrismaChatRepository } from '../src/chats/prisma-chat.repository';
import { PrismaService } from '../src/prisma/prisma.service';
import { PrismaUserRepository } from '../src/users/prisma-user.repository';
import { startTestDatabase, TestDatabase } from './support/test-database';

/** Real PostgreSQL + the real Prisma migrations + the real repositories. */
describe('Prisma repositories (real PostgreSQL)', () => {
  let database: TestDatabase;
  let prisma: PrismaService;
  let users: PrismaUserRepository;
  let chats: PrismaChatRepository;

  beforeAll(async () => {
    database = await startTestDatabase();
    process.env['DATABASE_URL'] = database.url;
    prisma = new PrismaService();
    await prisma.onModuleInit();
    users = new PrismaUserRepository(prisma);
    chats = new PrismaChatRepository(prisma);
  }, 120_000);

  afterAll(async () => {
    await prisma.onModuleDestroy();
    await database.stop();
  });

  it('creates users and finds which ids exist', async () => {
    const alice = await users.create('Alice');
    expect(await users.findById(alice.id)).toMatchObject({ displayName: 'Alice' });
    expect(await users.findById(randomUUID())).toBeNull();
    expect(await users.findExistingIds([alice.id, randomUUID()])).toEqual([alice.id]);
  });

  it('creates a 1:1 chat once, in either user order', async () => {
    const alice = await users.create('Alice');
    const bob = await users.create('Bob');
    const first = await chats.findOrCreateDirect(alice.id, bob.id);
    const second = await chats.findOrCreateDirect(bob.id, alice.id);
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.chat.id).toBe(first.chat.id);
    expect(first.chat.memberIds).toEqual([alice.id, bob.id].sort());
    expect(first.chat.type).toBe('direct');
  });

  it('creates exactly one chat when many requests race for the same pair', async () => {
    const alice = await users.create('Alice');
    const bob = await users.create('Bob');
    const results = await Promise.all(
      Array.from({ length: 8 }, () => chats.findOrCreateDirect(alice.id, bob.id)),
    );
    expect(new Set(results.map((result) => result.chat.id)).size).toBe(1);
    expect(results.filter((result) => result.created)).toHaveLength(1);
  });

  it('handles groups, member changes and activity ordering', async () => {
    const alice = await users.create('Alice');
    const bob = await users.create('Bob');
    const cy = await users.create('Cy');
    const group = await chats.createGroup({ name: 'Team', createdBy: alice.id, memberIds: [alice.id, bob.id] });
    const direct = await chats.findOrCreateDirect(alice.id, cy.id);
    expect(group).toMatchObject({ type: 'group', name: 'Team', createdBy: alice.id });

    await chats.addMember(group.id, cy.id);
    expect((await chats.findById(group.id))?.memberIds).toContain(cy.id);
    await chats.removeMember(group.id, cy.id);
    expect((await chats.findById(group.id))?.memberIds).not.toContain(cy.id);

    await chats.touchActivity(group.id, new Date('2030-01-01T00:00:00Z'));
    expect((await chats.findByMember(alice.id)).map((chat) => chat.id)).toEqual([group.id, direct.chat.id]);
    expect(await chats.findByMember(randomUUID())).toEqual([]);
  });
});
