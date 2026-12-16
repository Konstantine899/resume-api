import { describe, expect, it } from 'vitest';

import { User, UserDomainError } from '../domain/user';
import type { UserRepository } from '../domain/user.repository';
import { UserAccountsService } from './user-accounts.service';

class InMemoryUserRepository implements UserRepository {
  private readonly byId = new Map<string, User>();
  /** Number of `save` calls; lets tests prove a no-op writes nothing. */
  saveCount = 0;

  seed(user: User): void {
    this.byId.set(user.id, user);
  }

  async findByEmail(email: string): Promise<User | null> {
    for (const user of this.byId.values()) {
      if (user.email === email) {
        return user;
      }
    }
    return null;
  }

  async findById(id: string): Promise<User | null> {
    return this.byId.get(id) ?? null;
  }

  async create(user: User): Promise<void> {
    this.byId.set(user.id, user);
  }

  async save(user: User): Promise<void> {
    this.saveCount += 1;
    this.byId.set(user.id, user);
  }
}

function setup() {
  const repo = new InMemoryUserRepository();
  const admin = User.createAdmin({ id: 'u-1', email: 'owner@test.local', passwordHash: 'pw:x' });
  repo.seed(admin);
  return { repo, service: new UserAccountsService(repo) };
}

describe('UserAccountsService profile', () => {
  it('includes the preferences in the profile', async () => {
    const { service } = setup();

    await expect(service.findProfileById('u-1')).resolves.toEqual({
      id: 'u-1',
      email: 'owner@test.local',
      role: 'admin',
      theme: 'light',
      language: 'en',
    });
  });

  it('returns null for an unknown id', async () => {
    const { service } = setup();

    await expect(service.findProfileById('ghost')).resolves.toBeNull();
  });
});

describe('UserAccountsService.updatePreferences', () => {
  it('persists the merge and returns the full profile', async () => {
    const { repo, service } = setup();

    await expect(service.updatePreferences('u-1', { theme: 'dark' })).resolves.toEqual({
      id: 'u-1',
      email: 'owner@test.local',
      role: 'admin',
      theme: 'dark',
      language: 'en',
    });

    const stored = await repo.findById('u-1');
    expect(stored?.theme).toBe('dark');
  });

  it('keeps the sibling field untouched', async () => {
    const { service } = setup();

    await service.updatePreferences('u-1', { language: 'ru' });

    await expect(service.updatePreferences('u-1', { theme: 'dark' })).resolves.toEqual({
      id: 'u-1',
      email: 'owner@test.local',
      role: 'admin',
      theme: 'dark',
      language: 'ru',
    });
  });

  it('returns the stored profile unchanged for an empty patch', async () => {
    const { repo, service } = setup();

    await expect(service.updatePreferences('u-1', {})).resolves.toEqual({
      id: 'u-1',
      email: 'owner@test.local',
      role: 'admin',
      theme: 'light',
      language: 'en',
    });
    // A true no-op: the empty patch never writes, so it cannot re-create a
    // row that was deleted between the read and the save.
    expect(repo.saveCount).toBe(0);
  });

  it('writes exactly once for a non-empty patch', async () => {
    const { repo, service } = setup();

    await service.updatePreferences('u-1', { theme: 'dark' });

    expect(repo.saveCount).toBe(1);
  });

  it('returns null for an unknown id (mapped to 401 by the controller)', async () => {
    const { service } = setup();

    await expect(service.updatePreferences('ghost', { theme: 'dark' })).resolves.toBeNull();
  });

  it('rejects an invalid value with a UserDomainError', async () => {
    const { repo, service } = setup();

    await expect(
      service.updatePreferences('u-1', { theme: 'system' as never }),
    ).rejects.toBeInstanceOf(UserDomainError);

    const stored = await repo.findById('u-1');
    expect(stored?.theme).toBe('light');
  });
});
