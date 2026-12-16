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

describe('User preferences (U-I4)', () => {
  const baseProps = {
    id: 'u-1',
    email: 'owner@test.local',
    role: 'admin' as const,
    passwordHash: 'pw:secret',
    createdAt: new Date('2026-01-01T00:00:00Z'),
  };

  it('factories default to light/en', () => {
    expect(User.createRegistered({ email: 'new@test.local', passwordHash: 'pw:x' })).toMatchObject({
      theme: 'light',
      language: 'en',
    });
    expect(User.createAdmin({ email: 'admin@test.local', passwordHash: 'pw:x' })).toMatchObject({
      theme: 'light',
      language: 'en',
    });
  });

  it('reconstitutes stored preferences', () => {
    const user = User.reconstitute({ ...baseProps, theme: 'dark', language: 'ru' });

    expect(user.theme).toBe('dark');
    expect(user.language).toBe('ru');
  });

  it('rejects an invalid stored theme', () => {
    expect(() =>
      User.reconstitute({ ...baseProps, theme: 'system' as never, language: 'en' }),
    ).toThrow(/U-I4: invalid theme/);
    expect(() =>
      User.reconstitute({ ...baseProps, theme: 'system' as never, language: 'en' }),
    ).toThrow(UserDomainError);
  });

  it('rejects an invalid stored language', () => {
    expect(() =>
      User.reconstitute({ ...baseProps, theme: 'light', language: 'de' as never }),
    ).toThrow(/U-I4: invalid language/);
    expect(() =>
      User.reconstitute({ ...baseProps, theme: 'light', language: 'de' as never }),
    ).toThrow(UserDomainError);
  });

  it('changePreferences updates one field and keeps the sibling', () => {
    const user = User.reconstitute({ ...baseProps, theme: 'light', language: 'en' });

    user.changePreferences({ theme: 'dark' });
    expect(user.theme).toBe('dark');
    expect(user.language).toBe('en');

    user.changePreferences({ language: 'ru' });
    expect(user.theme).toBe('dark');
    expect(user.language).toBe('ru');
  });

  it('changePreferences rejects invalid values without mutating', () => {
    const user = User.reconstitute({ ...baseProps, theme: 'light', language: 'en' });

    expect(() => user.changePreferences({ theme: 'system' as never })).toThrow(UserDomainError);
    expect(user.theme).toBe('light');

    expect(() => user.changePreferences({ language: 'de' as never })).toThrow(UserDomainError);
    expect(user.language).toBe('en');
  });

  it('changePreferences is atomic: a mixed patch mutates nothing', () => {
    const user = User.reconstitute({ ...baseProps, theme: 'light', language: 'en' });

    expect(() => user.changePreferences({ theme: 'dark', language: 'de' as never })).toThrow(
      /U-I4: invalid language/,
    );
    expect(user.theme).toBe('light');
    expect(user.language).toBe('en');
  });
});
