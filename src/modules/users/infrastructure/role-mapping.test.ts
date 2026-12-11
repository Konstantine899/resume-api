import { describe, expect, it } from 'vitest';

import { UserDomainError } from '../domain/user';
import { toDbRole, toDomainRole } from './role-mapping';

describe('role mapping', () => {
  it('maps the stored ADMIN role to the domain admin role', () => {
    expect(toDomainRole('ADMIN')).toBe('admin');
    expect(toDbRole('admin')).toBe('ADMIN');
  });

  it('maps the stored USER role to the domain user role', () => {
    expect(toDomainRole('USER')).toBe('user');
    expect(toDbRole('user')).toBe('USER');
  });

  it('throws for an unknown stored role', () => {
    expect(() => toDomainRole('SUPERUSER')).toThrow(UserDomainError);
  });
});
