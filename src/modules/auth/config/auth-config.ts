/**
 * Runtime configuration of the auth module, assembled once from the validated
 * environment (composition root). NEVER log this object: it carries the JWT
 * secret.
 */
export interface AuthConfig {
  /** Single CORS origin of the frontend (FRONTEND_ORIGIN). */
  frontendOrigin: string;
  /** Path of the refresh cookie (COOKIE_PATH). */
  cookiePath: string;
  /** JWT_SECRET — in-memory only, never persisted or logged. */
  jwtSecret: string;
  /**
   * ALLOW_REGISTRATION — not a secret. When `false`, POST /auth/register
   * answers a route-miss-shaped 404 (`Cannot <METHOD> <path>`,
   * `application/problem+json`); for a query-less request it matches a genuine
   * route miss (see CONFIG.md).
   */
  registrationEnabled: boolean;
}
