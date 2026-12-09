import { describe, expect, it } from 'vitest';

import { User, UserDomainError } from './user';

describe('User.createRegistered', () => {
  it('creates a user-role account', () => {
    const user = User.createRegistered({
      email: 'new@test.local',
      passwordHash: 'pw:secret',
    });

    expect(user.role).toBe('user');
    expect(user.email).toBe('new@test.local');
    expect(user.passwordHash).toBe('pw:secret');
    expect(user.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('normalizes the email (trim + lowercase)', () => {
    const user = User.createRegistered({
      email: '  New.User@TEST.Local ',
      passwordHash: 'pw:secret',
    });

    expect(user.email).toBe('new.user@test.local');
  });

  it('rejects an invalid email', () => {
    expect(() =>
      User.createRegistered({ email: 'not-an-email', passwordHash: 'pw:secret' }),
    ).toThrow(UserDomainError);
  });
});
