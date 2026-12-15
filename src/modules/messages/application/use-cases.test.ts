import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { ContactMessage } from '../domain/contact-message';
import type { MessageStatus } from '../domain/contact-message';
import { MessageDomainError } from '../domain/message-domain-error';
import type { ContactMessageRepository } from '../domain/ports';
import { PublicMessagesController } from '../presentation/public-messages.controller';
import { MessageConflictError, MessageNotFoundError } from './errors';
import {
  ListContactMessagesUseCase,
  SubmitContactMessageUseCase,
  UpdateContactMessageStatusUseCase,
} from './use-cases';

const CREATED_AT = new Date('2026-01-01T09:00:00.000Z');
const READ_AT = new Date('2026-01-02T09:00:00.000Z');
const REPLIED_AT = new Date('2026-01-03T09:00:00.000Z');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const VALID_SUBMISSION = {
  email: 'jane@example.com',
  subject: 'Hello',
  body: 'This is a message body.',
  locale: 'en' as const,
};

function fakeRepository(
  overrides: Partial<ContactMessageRepository> = {},
): ContactMessageRepository {
  return {
    findById: vi.fn().mockResolvedValue(null),
    list: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    insert: vi.fn().mockResolvedValue(undefined),
    save: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

/** A stored aggregate in the requested lifecycle state. */
function messageIn(status: MessageStatus = 'NEW'): ContactMessage {
  const message = ContactMessage.submit(
    { email: VALID_SUBMISSION.email, body: VALID_SUBMISSION.body },
    CREATED_AT,
  );
  if (status !== 'NEW') {
    message.transitionTo('READ', READ_AT);
  }
  if (status === 'REPLIED') {
    message.transitionTo('REPLIED', REPLIED_AT);
  }
  return message;
}

function publicController(repository: ContactMessageRepository): PublicMessagesController {
  return new PublicMessagesController(new SubmitContactMessageUseCase(repository));
}

describe('SubmitContactMessageUseCase', () => {
  it('persists a new message in NEW and returns the aggregate', async () => {
    const repository = fakeRepository();
    const useCase = new SubmitContactMessageUseCase(repository);

    const message = await useCase.execute(VALID_SUBMISSION);

    expect(message.status).toBe('NEW');
    expect(message.id).toMatch(UUID);
    expect(message.createdAt).toBeInstanceOf(Date);
    expect(message.readAt).toBeNull();
    expect(repository.insert).toHaveBeenCalledOnce();
    expect(repository.insert).toHaveBeenCalledWith(message);
  });

  it('rejects invalid input without touching the repository', async () => {
    const repository = fakeRepository();
    const useCase = new SubmitContactMessageUseCase(repository);

    await expect(
      useCase.execute({ email: 'not-an-email', body: 'This is a message body.' }),
    ).rejects.toBeInstanceOf(MessageDomainError);
    await expect(
      useCase.execute({ email: 'jane@example.com', body: 'too short' }),
    ).rejects.toBeInstanceOf(MessageDomainError);
    expect(repository.insert).not.toHaveBeenCalled();
  });
});

describe('PublicMessagesController honeypot', () => {
  it('answers a decoy receipt without touching the repository', async () => {
    const repository = fakeRepository();
    const controller = publicController(repository);

    const receipt = await controller.create({
      ...VALID_SUBMISSION,
      website: 'https://spam.example',
    });

    expect(repository.insert).not.toHaveBeenCalled();
    expect(receipt.id).toMatch(UUID);
    expect(receipt.status).toBe('NEW');
    expect(receipt).not.toHaveProperty('email');
    expect(receipt).not.toHaveProperty('body');
  });

  it('stores a submission that leaves the honeypot empty', async () => {
    const repository = fakeRepository();
    const controller = publicController(repository);

    const receipt = await controller.create({ ...VALID_SUBMISSION, website: '' });

    expect(repository.insert).toHaveBeenCalledOnce();
    expect(receipt.id).toMatch(UUID);
    expect(receipt.status).toBe('NEW');
  });

  it('ignores a whitespace-only honeypot, which a real browser may send', async () => {
    const repository = fakeRepository();
    const controller = publicController(repository);

    await controller.create({ ...VALID_SUBMISSION, website: '   ' });

    expect(repository.insert).toHaveBeenCalledOnce();
  });

  it('rejects an unknown field with the 400 transport branch', async () => {
    const controller = publicController(fakeRepository());

    await expect(
      controller.create({ ...VALID_SUBMISSION, status: 'REPLIED' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('ListContactMessagesUseCase', () => {
  it('forwards the filter and pagination to the repository', async () => {
    const page = { items: [messageIn('READ')], total: 1 };
    const repository = fakeRepository({ list: vi.fn().mockResolvedValue(page) });
    const useCase = new ListContactMessagesUseCase(repository);

    const result = await useCase.execute({ status: 'READ', skip: 20, take: 10 });

    expect(repository.list).toHaveBeenCalledWith({ status: 'READ', skip: 20, take: 10 });
    expect(result).toBe(page);
    expect(result.items).toHaveLength(1);
    expect(result.total).toBe(1);
  });

  it('answers an empty page for an empty repository', async () => {
    const useCase = new ListContactMessagesUseCase(fakeRepository());

    const result = await useCase.execute({ skip: 0, take: 20 });

    expect(result).toEqual({ items: [], total: 0 });
  });
});

describe('UpdateContactMessageStatusUseCase', () => {
  it('answers 404 for an unknown id', async () => {
    const repository = fakeRepository();
    const useCase = new UpdateContactMessageStatusUseCase(repository);

    await expect(useCase.execute({ id: 'missing', status: 'READ' })).rejects.toBeInstanceOf(
      MessageNotFoundError,
    );
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('stamps readAt on NEW -> READ', async () => {
    const message = messageIn('NEW');
    const repository = fakeRepository({ findById: vi.fn().mockResolvedValue(message) });
    const useCase = new UpdateContactMessageStatusUseCase(repository);

    const updated = await useCase.execute({ id: message.id, status: 'READ' });

    expect(updated.status).toBe('READ');
    expect(updated.readAt).toBeInstanceOf(Date);
    expect(updated.repliedAt).toBeNull();
    expect(repository.save).toHaveBeenCalledOnce();
    expect(repository.save).toHaveBeenCalledWith(message, 'NEW');
  });

  it('stamps repliedAt on READ -> REPLIED and keeps readAt', async () => {
    const message = messageIn('READ');
    const repository = fakeRepository({ findById: vi.fn().mockResolvedValue(message) });
    const useCase = new UpdateContactMessageStatusUseCase(repository);

    const updated = await useCase.execute({ id: message.id, status: 'REPLIED' });

    expect(updated.status).toBe('REPLIED');
    expect(updated.readAt).toEqual(READ_AT);
    expect(updated.repliedAt).toBeInstanceOf(Date);
    expect(repository.save).toHaveBeenCalledOnce();
    expect(repository.save).toHaveBeenCalledWith(message, 'READ');
  });

  it('accepts a same-status patch as an idempotent no-op without writing', async () => {
    const message = messageIn('READ');
    const repository = fakeRepository({ findById: vi.fn().mockResolvedValue(message) });
    const useCase = new UpdateContactMessageStatusUseCase(repository);

    const updated = await useCase.execute({ id: message.id, status: 'READ' });

    expect(updated).toBe(message);
    expect(updated.status).toBe('READ');
    expect(updated.readAt).toEqual(READ_AT);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('accepts a same-status patch on the terminal REPLIED state', async () => {
    const message = messageIn('REPLIED');
    const repository = fakeRepository({ findById: vi.fn().mockResolvedValue(message) });
    const useCase = new UpdateContactMessageStatusUseCase(repository);

    const updated = await useCase.execute({ id: message.id, status: 'REPLIED' });

    expect(updated.status).toBe('REPLIED');
    expect(updated.repliedAt).toEqual(REPLIED_AT);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it.each([
    ['NEW', 'REPLIED'],
    ['REPLIED', 'READ'],
  ] as const)('answers 409 for the illegal transition %s -> %s', async (from, to) => {
    const message = messageIn(from);
    const repository = fakeRepository({ findById: vi.fn().mockResolvedValue(message) });
    const useCase = new UpdateContactMessageStatusUseCase(repository);

    await expect(useCase.execute({ id: message.id, status: to })).rejects.toBeInstanceOf(
      MessageConflictError,
    );
    expect(message.status).toBe(from);
    expect(repository.save).not.toHaveBeenCalled();
  });
});
