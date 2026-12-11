/**
 * Application-boundary signal: the unique email constraint was hit.
 *
 * The repository raises the domain-level error; `UserAccountsService`
 * translates it here so other contexts (auth) can react without importing
 * the users domain (users SPEC U4, auth SPEC §1.4).
 */
export class UserEmailConflictError extends Error {
  constructor(email: string) {
    super(`Email already registered: ${email}`);
    this.name = 'UserEmailConflictError';
  }
}
