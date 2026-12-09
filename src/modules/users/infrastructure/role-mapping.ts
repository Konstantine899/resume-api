import { UserDomainError, type UserRole } from '../domain/user';

/** Database representation of `UserRole` (Prisma enum `Role`). */
export type DbRole = 'ADMIN' | 'USER';

/** Maps the stored role to the domain role; unknown values are an error. */
export function toDomainRole(role: string): UserRole {
  if (role === 'ADMIN') {
    return 'admin';
  }
  if (role === 'USER') {
    return 'user';
  }
  throw new UserDomainError(`Unknown role from storage: ${role}`);
}

/** Maps the domain role to the stored role; unknown values are an error. */
export function toDbRole(role: UserRole): DbRole {
  if (role === 'admin') {
    return 'ADMIN';
  }
  if (role === 'user') {
    return 'USER';
  }
  throw new UserDomainError(`Unknown role: ${String(role)}`);
}
