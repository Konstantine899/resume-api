/**
 * Domain-level failure of the messages context (a broken aggregate invariant).
 *
 * The vertical is self-contained: it does not borrow the error base of a
 * sibling vertical. `Rfc7807ExceptionFilter` maps by class name, and the
 * `*DomainError` suffix means 400 — a broken invariant is never a valid
 * request.
 */
export class MessageDomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MessageDomainError';
  }
}
