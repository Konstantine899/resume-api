import { describe, expect, it } from 'vitest';

import { ContactMessage } from './contact-message';
import { MessageDomainError } from './message-domain-error';

const CREATED_AT = new Date('2026-01-01T09:00:00.000Z');
const READ_AT = new Date('2026-01-02T09:00:00.000Z');
const REPLIED_AT = new Date('2026-01-03T09:00:00.000Z');

const VALID_INPUT = {
  email: 'jane@example.com',
  subject: 'Hello',
  body: 'This is a message body.',
  source: 'contact-form',
  locale: 'en' as const,
};

type SubmitOverrides = Partial<typeof VALID_INPUT>;

function submit(overrides: SubmitOverrides = {}): ContactMessage {
  return ContactMessage.submit({ ...VALID_INPUT, ...overrides }, CREATED_AT);
}

function readMessage(): ContactMessage {
  const message = submit();
  message.transitionTo('READ', READ_AT);
  return message;
}

function repliedMessage(): ContactMessage {
  const message = readMessage();
  message.transitionTo('REPLIED', REPLIED_AT);
  return message;
}

describe('ContactMessage creation invariants', () => {
  it('starts in NEW with server-owned identity and empty timestamps', () => {
    const message = submit();
    expect(message.status).toBe('NEW');
    expect(message.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(message.createdAt).toEqual(CREATED_AT);
    expect(message.readAt).toBeNull();
    expect(message.repliedAt).toBeNull();
    expect(message.isTerminal).toBe(false);
  });

  it('normalises the email and trims the text fields', () => {
    const message = submit({
      email: '  Jane@Example.COM  ',
      subject: '  Hello  ',
      body: '  This is a message body.  ',
      source: '  contact-form  ',
    });
    expect(message.email).toBe('jane@example.com');
    expect(message.subject).toBe('Hello');
    expect(message.body).toBe('This is a message body.');
    expect(message.source).toBe('contact-form');
  });

  it('stores null for omitted optional fields', () => {
    const message = ContactMessage.submit(
      { email: 'jane@example.com', body: 'This is a message body.' },
      CREATED_AT,
    );
    expect(message.subject).toBeNull();
    expect(message.source).toBeNull();
    expect(message.locale).toBeNull();
  });

  const INVALID_INPUTS: Array<[string, SubmitOverrides]> = [
    ['short email', { email: 'a@' }],
    ['malformed email', { email: 'not-an-email' }],
    ['too short body', { body: 'too short' }],
    ['body over 5000 chars', { body: 'a'.repeat(5001) }],
    ['subject over 150 chars', { subject: 'a'.repeat(151) }],
    ['blank subject', { subject: '   ' }],
    ['source over 64 chars', { source: 'a'.repeat(65) }],
    ['unsupported locale', { locale: 'de' as unknown as SubmitOverrides['locale'] }],
  ];

  it.each(INVALID_INPUTS)('rejects %s with a MessageDomainError', (_label, overrides) => {
    expect(() => submit(overrides)).toThrow(MessageDomainError);
  });

  it('accepts body and subject at their exact bounds', () => {
    const ten = submit({ body: 'a'.repeat(10) });
    expect(ten.body).toHaveLength(10);
    const max = submit({ body: 'a'.repeat(5000), subject: 's'.repeat(150) });
    expect(max.body).toHaveLength(5000);
    expect(max.subject).toHaveLength(150);
  });

  it('rejects a domain with a trailing dot but accepts a normal address', () => {
    expect(() => submit({ email: 'a@b.' })).toThrow(MessageDomainError);
    expect(submit({ email: 'jane@example.com' }).email).toBe('jane@example.com');
  });
});

describe('ContactMessage lifecycle', () => {
  it('moves NEW -> READ and stamps readAt only', () => {
    const message = submit();
    expect(message.canTransitionTo('READ')).toBe(true);
    message.transitionTo('READ', READ_AT);
    expect(message.status).toBe('READ');
    expect(message.readAt).toEqual(READ_AT);
    expect(message.repliedAt).toBeNull();
  });

  it('moves READ -> REPLIED and stamps repliedAt, keeping readAt', () => {
    const message = readMessage();
    expect(message.canTransitionTo('REPLIED')).toBe(true);
    message.transitionTo('REPLIED', REPLIED_AT);
    expect(message.status).toBe('REPLIED');
    expect(message.readAt).toEqual(READ_AT);
    expect(message.repliedAt).toEqual(REPLIED_AT);
    expect(message.isTerminal).toBe(true);
  });

  it('treats a same-status transition as an idempotent no-op', () => {
    const fresh = submit();
    const afterNew = fresh.transitionTo('NEW', READ_AT);
    expect(afterNew.status).toBe('NEW');
    expect(afterNew.readAt).toBeNull();
    expect(afterNew.repliedAt).toBeNull();

    const read = readMessage();
    const afterRead = read.transitionTo('READ', REPLIED_AT);
    expect(afterRead.status).toBe('READ');
    expect(afterRead.readAt).toEqual(READ_AT);
    expect(afterRead.repliedAt).toBeNull();

    const replied = repliedMessage();
    const afterReplied = replied.transitionTo('REPLIED', READ_AT);
    expect(afterReplied.status).toBe('REPLIED');
    expect(afterReplied.readAt).toEqual(READ_AT);
    expect(afterReplied.repliedAt).toEqual(REPLIED_AT);
  });

  it('reports a same-status target as not a transition', () => {
    const message = readMessage();
    expect(message.isSameStatus('READ')).toBe(true);
    expect(message.canTransitionTo('READ')).toBe(false);
    expect(message.isSameStatus('REPLIED')).toBe(false);
  });

  it.each([
    ['NEW', 'REPLIED'],
    ['READ', 'NEW'],
    ['REPLIED', 'NEW'],
    ['REPLIED', 'READ'],
  ] as const)('rejects the illegal transition %s -> %s', (from, to) => {
    const message = from === 'NEW' ? submit() : from === 'READ' ? readMessage() : repliedMessage();
    expect(message.canTransitionTo(to)).toBe(false);
    expect(() => message.transitionTo(to)).toThrow(MessageDomainError);
    expect(message.status).toBe(from);
  });

  it('refuses an unknown status value', () => {
    const message = submit();
    expect(() => message.canTransitionTo('DONE' as never)).toThrow(MessageDomainError);
    expect(() => message.transitionTo('DONE' as never)).toThrow(MessageDomainError);
  });
});

describe('ContactMessage.toReceipt', () => {
  it('exposes only id, status and createdAt', () => {
    const message = submit();
    const receipt = message.toReceipt();
    expect(Object.keys(receipt).sort()).toEqual(['createdAt', 'id', 'status']);
    expect(receipt).toEqual({ id: message.id, status: 'NEW', createdAt: CREATED_AT });
  });

  it('never echoes the email or the body', () => {
    const receipt = submit().toReceipt();
    expect(JSON.stringify(receipt)).not.toContain('jane@example.com');
    expect(JSON.stringify(receipt)).not.toContain('This is a message body.');
  });
});
