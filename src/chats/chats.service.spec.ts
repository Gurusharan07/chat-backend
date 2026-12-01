import { ForbiddenError, NotFoundError, ValidationError } from '../common/domain-errors';
import { InMemoryChatRepository, InMemoryUserRepository } from '../../test/fakes/in-memory';
import { UsersService } from '../users/users.service';
import { ChatsService } from './chats.service';

describe('ChatsService', () => {
  const setup = async () => {
    const users = new UsersService(new InMemoryUserRepository());
    const service = new ChatsService(new InMemoryChatRepository(), users);
    const alice = await users.create('Asha');
    const bob = await users.create('Bo');
    const cy = await users.create('Cy');
    return { service, users, alice, bob, cy };
  };

  it('creates a chat once and returns the same chat for either user order', async () => {
    const { service, alice, bob } = await setup();
    const first = await service.createOrGetDirect(alice.id, bob.id);
    const second = await service.createOrGetDirect(bob.id, alice.id);
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.chat.id).toBe(first.chat.id);
  });

  it('rejects a chat with yourself', async () => {
    const { service, alice } = await setup();
    await expect(service.createOrGetDirect(alice.id, alice.id)).rejects.toBeInstanceOf(ValidationError);
  });

  it('rejects unknown users', async () => {
    const { service, alice } = await setup();
    await expect(
      service.createOrGetDirect(alice.id, '11111111-1111-4111-8111-111111111111'),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('lists only the chats a user belongs to, with member ids', async () => {
    const { service, alice, bob, cy } = await setup();
    const aliceBobChat = await service.createOrGetDirect(alice.id, bob.id);
    await service.createOrGetDirect(bob.id, cy.id);
    const chats = await service.listForUser(alice.id);
    expect(chats).toHaveLength(1);
    expect(chats[0]?.id).toBe(aliceBobChat.chat.id);
    expect(chats[0]?.memberIds).toEqual([alice.id, bob.id].sort());
  });

  it('assertMember forbids non-members and 404s unknown chats', async () => {
    const { service, alice, bob, cy } = await setup();
    const { chat } = await service.createOrGetDirect(alice.id, bob.id);
    await expect(service.assertMember(chat.id, cy.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.assertMember('11111111-1111-4111-8111-111111111111', alice.id),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  describe('group chats', () => {
    const setupGroup = async () => {
      const base = await setup();
      const group = await base.service.createGroup(base.alice.id, 'Team', [base.bob.id]);
      return { ...base, group };
    };

    it('creates a group with the creator included, and de-duplicates members', async () => {
      const { service, alice, bob } = await setup();
      const group = await service.createGroup(alice.id, 'Team', [bob.id, bob.id, alice.id]);
      expect(group.type).toBe('group');
      expect(group.name).toBe('Team');
      expect(group.createdBy).toBe(alice.id);
      expect(group.memberIds).toEqual([alice.id, bob.id].sort());
    });

    it('rejects a group with nobody else in it', async () => {
      const { service, alice } = await setup();
      await expect(service.createGroup(alice.id, 'Solo', [alice.id])).rejects.toBeInstanceOf(
        ValidationError,
      );
    });

    it('lets a member add a user, but not twice, and not an outsider adding', async () => {
      const { service, users, group, alice, bob, cy } = await setupGroup();
      const updated = await service.addMember(group.id, bob.id, cy.id);
      expect(updated.memberIds).toContain(cy.id);
      await expect(service.addMember(group.id, alice.id, cy.id)).rejects.toBeInstanceOf(ValidationError);
      const stranger = await users.create('Stranger');
      await expect(service.addMember(group.id, stranger.id, cy.id)).rejects.toBeInstanceOf(ForbiddenError);
    });

    it('lets anyone leave, but only the creator remove others', async () => {
      const { service, group, alice, bob, cy } = await setupGroup();
      await service.addMember(group.id, alice.id, cy.id);
      await expect(service.removeMember(group.id, bob.id, cy.id)).rejects.toBeInstanceOf(ForbiddenError);
      const afterRemoval = await service.removeMember(group.id, alice.id, cy.id);
      expect(afterRemoval.memberIds).not.toContain(cy.id);
      const afterLeaving = await service.removeMember(group.id, bob.id, bob.id);
      expect(afterLeaving.memberIds).toEqual([alice.id]);
    });

    it('does not allow member changes on a 1:1 chat', async () => {
      const { service, alice, bob, cy } = await setup();
      const { chat } = await service.createOrGetDirect(alice.id, bob.id);
      await expect(service.addMember(chat.id, alice.id, cy.id)).rejects.toBeInstanceOf(ValidationError);
    });
  });
});
