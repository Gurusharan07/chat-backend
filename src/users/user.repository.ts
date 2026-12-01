import { User } from './user.model';

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');

export interface UserRepository {
  create(displayName: string): Promise<User>;
  findById(id: string): Promise<User | null>;
  /** Returns the ids (subset of the input) that exist. */
  findExistingIds(ids: readonly string[]): Promise<string[]>;
}
