import { Inject, Injectable } from '@nestjs/common';
import { NotFoundError } from '../common/domain-errors';
import { User } from './user.model';
import { USER_REPOSITORY, UserRepository } from './user.repository';

@Injectable()
export class UsersService {
  constructor(@Inject(USER_REPOSITORY) private readonly users: UserRepository) {}

  create(displayName: string): Promise<User> {
    return this.users.create(displayName);
  }

  async getOrThrow(id: string): Promise<User> {
    const user = await this.users.findById(id);
    if (!user) throw new NotFoundError(`User ${id} not found`);
    return user;
  }

  /** Throws NotFoundError naming the first missing user. */
  async assertAllExist(ids: readonly string[]): Promise<void> {
    const existing = new Set(await this.users.findExistingIds(ids));
    const missing = ids.find((id) => !existing.has(id));
    if (missing) throw new NotFoundError(`User ${missing} not found`);
  }
}
