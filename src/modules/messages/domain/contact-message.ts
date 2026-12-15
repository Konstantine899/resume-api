import { randomUUID } from 'node:crypto';

import { MessageDomainError } from './message-domain-error';

/** Contact-form lifecycle: `NEW -> READ -> REPLIED`; `REPLIED` is terminal. */
export const MESSAGE_STATUSES = ['NEW', 'READ', 'REPLIED'] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

/** Locales the public form is rendered in; anything else is client input error. */
export const MESSAGE_LOCALES = ['en', 'ru'] as const;
export type MessageLocale = (typeof MESSAGE_LOCALES)[number];

export interface ContactMessageProps {
  id: string;
  email: string;
  subject: string | null;
  body: string;
  source: string | null;
  locale: MessageLocale | null;
  status: MessageStatus;
  createdAt: Date;
  readAt: Date | null;
  repliedAt: Date | null;
}

/** Input of a public submission; server-owned fields are not caller-supplied. */
export interface ContactMessageSubmitInput {
  email: string;
  subject?: string | null;
  body: string;
  source?: string | null;
  locale?: MessageLocale | null;
}

const EMAIL_MIN = 3;
const EMAIL_MAX = 254;
const SUBJECT_MIN = 1;
const SUBJECT_MAX = 150;
const BODY_MIN = 10;
const BODY_MAX = 5000;
const SOURCE_MIN = 1;
const SOURCE_MAX = 64;

/**
 * The only legal transitions. `REPLIED` accepts no target at all; re-applying
 * the current status is not listed because it is not a transition — it is an
 * idempotent no-op (see `transitionTo`), so a double-clicked admin button does
 * not answer 409. This is the boundary contract approved for epic E4.
 */
const TRANSITIONS: Record<MessageStatus, readonly MessageStatus[]> = {
  NEW: ['READ'],
  READ: ['REPLIED'],
  REPLIED: [],
};

const assert = (condition: boolean, message: string): void => {
  if (!condition) {
    throw new MessageDomainError(message);
  }
};

const isMessageStatus = (value: unknown): value is MessageStatus =>
  typeof value === 'string' && (MESSAGE_STATUSES as readonly string[]).includes(value);

const isMessageLocale = (value: unknown): value is MessageLocale =>
  typeof value === 'string' && (MESSAGE_LOCALES as readonly string[]).includes(value);

/** Deliberately permissive: zod is the format authority, this only guards storage. */
const EMAIL_SHAPE = /^[^@\s]+@[^@\s]+\.[^@\s.]+$/;

function optionalText(value: string | null | undefined, min: number, max: number, field: string) {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = value.trim();
  assert(trimmed.length >= min, `${field} is too short`);
  assert(trimmed.length <= max, `${field} is too long`);
  return trimmed;
}

/**
 * A single contact-form submission. The aggregate owns the lifecycle and the
 * server-set timestamps; the client never supplies `status`, `createdAt`,
 * `readAt` or `repliedAt`.
 *
 * The aggregate intentionally holds the message body: it is never logged, and
 * only the admin read model exposes it.
 */
export class ContactMessage {
  private props: ContactMessageProps;

  private constructor(props: ContactMessageProps) {
    this.props = props;
  }

  /** Creates a brand-new submission in `NEW`. */
  static submit(input: ContactMessageSubmitInput, now: Date = new Date()): ContactMessage {
    const email = (input.email ?? '').trim().toLowerCase();
    assert(email.length >= EMAIL_MIN, 'email is too short');
    assert(email.length <= EMAIL_MAX, 'email is too long');
    assert(EMAIL_SHAPE.test(email), 'email is malformed');

    const body = (input.body ?? '').trim();
    assert(body.length >= BODY_MIN, 'body is too short');
    assert(body.length <= BODY_MAX, 'body is too long');

    const subject = optionalText(input.subject, SUBJECT_MIN, SUBJECT_MAX, 'subject');
    const source = optionalText(input.source, SOURCE_MIN, SOURCE_MAX, 'source');
    const locale = input.locale ?? null;
    assert(locale === null || isMessageLocale(locale), 'locale is not supported');

    return new ContactMessage({
      id: randomUUID(),
      email,
      subject,
      body,
      source,
      locale,
      status: 'NEW',
      createdAt: now,
      readAt: null,
      repliedAt: null,
    });
  }

  /** Rehydrates a stored row. Stored state is trusted; it was written by us. */
  static reconstitute(props: ContactMessageProps): ContactMessage {
    return new ContactMessage({ ...props });
  }

  get id(): string {
    return this.props.id;
  }

  get email(): string {
    return this.props.email;
  }

  get subject(): string | null {
    return this.props.subject;
  }

  get body(): string {
    return this.props.body;
  }

  get source(): string | null {
    return this.props.source;
  }

  get locale(): MessageLocale | null {
    return this.props.locale;
  }

  get status(): MessageStatus {
    return this.props.status;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get readAt(): Date | null {
    return this.props.readAt;
  }

  get repliedAt(): Date | null {
    return this.props.repliedAt;
  }

  get isTerminal(): boolean {
    return TRANSITIONS[this.props.status].length === 0;
  }

  /** True when the target equals the current status (an accepted no-op). */
  isSameStatus(next: MessageStatus): boolean {
    assert(isMessageStatus(next), `unknown message status: ${String(next)}`);
    return this.props.status === next;
  }

  /** Strictly legal moves only; a same-status request is not a transition. */
  canTransitionTo(next: MessageStatus): boolean {
    assert(isMessageStatus(next), `unknown message status: ${String(next)}`);
    return TRANSITIONS[this.props.status].includes(next);
  }

  /**
   * Applies a lifecycle transition and the timestamp that mirrors it
   * (`READ` -> `readAt`, `REPLIED` -> `repliedAt`).
   *
   * Re-applying the current status is an idempotent no-op: nothing changes,
   * no timestamp moves, and the method answers the unchanged props. Callers
   * check `canTransitionTo` first to answer 409 for an illegal move; the throw
   * here is a defence in depth.
   */
  transitionTo(next: MessageStatus, now: Date = new Date()): ContactMessageProps {
    if (this.isSameStatus(next)) {
      return this.toProps();
    }
    assert(
      this.canTransitionTo(next),
      `illegal message status transition ${this.props.status} -> ${String(next)}`,
    );
    this.props.status = next;
    if (next === 'READ') {
      this.props.readAt = now;
    }
    if (next === 'REPLIED') {
      this.props.repliedAt = now;
    }
    return this.toProps();
  }

  toProps(): ContactMessageProps {
    return { ...this.props };
  }

  /** Minimal acknowledgement of a submission; never echoes email or body. */
  toReceipt(): { id: string; status: MessageStatus; createdAt: Date } {
    return { id: this.props.id, status: this.props.status, createdAt: this.props.createdAt };
  }
}
