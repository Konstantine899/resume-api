import { describe, expect, it } from 'vitest';

import { REFRESH_TOKEN_TTL_SECONDS } from '../domain/constants';
import { EmailAlreadyRegisteredError } from './errors';
import { RegisterUseCase } from './register.use-case';
import {
  FakeAccounts,
  FakeClock,
  FakeCodec,
  FakeHasher,
  FakeIssuer,
  FakeSessionRepository,
} from './test-fakes';

const PASSWORD = 'correct-password';

function makeUseCase() {
  const accounts = new FakeAccounts();
  const hasher = new FakeHasher();
  const codec = new FakeCodec();
  const sessions = new FakeSessionRepository();
  const clock = new FakeClock();
  const useCase = new RegisterUseCase(accounts, hasher, codec, sessions, new FakeIssuer(), clock);
  return { useCase, accounts, hasher, codec, sessions, clock };
}

describe('RegisterUseCase (SPEC C12)', () => {
  it('creates a user-role account and issues a user access token + hashed session', async () => {
    const { useCase, accounts, sessions, clock } = makeUseCase();

    const pair = await useCase.execute({
      email: ' New.User@Test.Local ',
      password: PASSWORD,
      deviceId: 'device-1',
    });

    expect(pair.accessToken).toBe('access:registered-1:user');
    expect(pair.expiresIn).toBe(900);
    expect(pair.refreshToken).toBe('raw-refresh-1');

    const account = accounts.accounts.get('new.user@test.local');
    expect(account?.role).toBe('user');
    expect(account?.passwordHash).toBe(`pw:${PASSWORD}`);

    // The raw refresh token never reaches storage — only its hash (C14).
    const stored = sessions.rows[0];
    expect(stored.tokenHash).toBe('sha256:raw-refresh-1');
    expect(stored.tokenHash).not.toBe(pair.refreshToken);
    expect(stored.status).toBe('active');
    expect(stored.userId).toBe('registered-1');
    expect(stored.deviceId.value).toBe('device-1');
    expect(stored.expiresAt.getTime() - clock.now().getTime()).toBe(
      REFRESH_TOKEN_TTL_SECONDS * 1000,
    );
  });

  it('maps a duplicate email to EmailAlreadyRegisteredError', async () => {
    const { useCase, accounts } = makeUseCase();
    accounts.add({
      userId: 'u-existing',
      email: 'owner@test.local',
      passwordHash: 'pw:whatever',
      role: 'admin',
    });

    await expect(
      useCase.execute({ email: 'Owner@Test.Local', password: PASSWORD }),
    ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);
  });

  it('maps the translated P2002 conflict to the same error', async () => {
    const { useCase, accounts } = makeUseCase();
    accounts.failNextCreateWithConflict = true;

    await expect(
      useCase.execute({ email: 'race@test.local', password: PASSWORD }),
    ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);
  });

  it('generates a server-side deviceId when the client sends none', async () => {
    const { useCase, sessions } = makeUseCase();

    await useCase.execute({ email: 'new@test.local', password: PASSWORD });

    expect(sessions.rows[0].deviceId.value).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });
});
