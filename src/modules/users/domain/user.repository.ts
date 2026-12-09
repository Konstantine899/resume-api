import type { User } from './user';

/**
 * Storage port of the users context. The Prisma implementation lives in
 * `infrastructure/`; nothing outside `infrastructure/` may import Prisma.
 */
export interface UserRepository {
  findByEmail(email: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  /** Insert-only; a duplicate email surfaces as `UserEmailConflictError`. */
  create(user: User): Promise<void>;
  /** Upsert keyed by the unique email (seed path). */
  save(user: User): Promise<void>;
}
