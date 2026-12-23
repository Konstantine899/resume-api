// Shared redaction helpers for log lines and CLI error output. Driver errors
// (Prisma/pg) can echo connection strings with embedded credentials; never
// print those verbatim.

const CONNECTION_STRING_PATTERN = /\b[a-z][a-z0-9+.-]*:\/\/[^\s@]+@[^\s@]+/gi;
const URL_USERINFO_PATTERN = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/?#@]+@/gi;

const REDACTED_CONNECTION_STRING = '[redacted-connection-string]';

/**
 * Formats an error message while replacing any connection string that echoes
 * credentials (`scheme://user:pass@host/...` → `[redacted-connection-string]`).
 */
export function redactErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(CONNECTION_STRING_PATTERN, REDACTED_CONNECTION_STRING);
}

/**
 * Strips URL userinfo (`https://user:pass@host/...` → `https://host/...`)
 * while preserving the rest of the URL for diagnostic log lines.
 */
export function stripUrlUserinfo(value: string): string {
  return value.replace(URL_USERINFO_PATTERN, '$1');
}
