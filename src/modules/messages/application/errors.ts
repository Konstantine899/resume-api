/**
 * Errors of the messages application layer, self-contained in this vertical
 * (no import from a sibling context).
 *
 * `Rfc7807ExceptionFilter` maps by class name: `*NotFoundError` -> 404,
 * `*ConflictError` -> 409.
 */
class MessageApplicationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** The requested contact message does not exist. */
export class MessageNotFoundError extends MessageApplicationError {}

/** The requested status transition is not allowed from the current status. */
export class MessageConflictError extends MessageApplicationError {}
