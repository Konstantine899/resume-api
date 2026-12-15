import { describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../../prisma/prisma.service';
import { MessageConflictError, MessageNotFoundError } from '../application/errors';
import { ContactMessage } from '../domain/contact-message';
import type { MessageStatus } from '../domain/contact-message';
import { PrismaContactMessageRepository } from './prisma-contact-message.repository';

const CREATED_AT = new Date('2026-01-01T09:00:00.000Z');
const READ_AT = new Date('2026-01-02T09:00:00.000Z');
const ID = '2f1c9a7e-4b3d-4c8f-9a1b-7d6e5f4a3b2c';

type CreateArgs = { data: Record<string, unknown> };
type UpdateManyArgs = { where: Record<string, unknown>; data: Record<string, unknown> };
type FindUniqueArgs = { where: { id: string }; select: { id: true } };

function fakePrisma() {
  const create = vi.fn<(args: CreateArgs) => Promise<unknown>>();
  create.mockResolvedValue({});
  const updateMany = vi.fn<(args: UpdateManyArgs) => Promise<{ count: number }>>();
  updateMany.mockResolvedValue({ count: 1 });
  const findUnique = vi.fn<(args: FindUniqueArgs) => Promise<{ id: string } | null>>();
  findUnique.mockResolvedValue(null);
  return { contactMessage: { create, updateMany, findUnique } };
}

type FakePrisma = ReturnType<typeof fakePrisma>;

function adapter(prisma: FakePrisma = fakePrisma()): {
  repository: PrismaContactMessageRepository;
  prisma: FakePrisma;
} {
  return {
    repository: new PrismaContactMessageRepository(prisma as unknown as PrismaService),
    prisma,
  };
}

/** A stored aggregate in the requested lifecycle state. */
function messageIn(status: MessageStatus = 'NEW'): ContactMessage {
  const message = ContactMessage.submit(
    { email: 'jane@example.com', body: 'This is a message body.' },
    CREATED_AT,
  );
  if (status !== 'NEW') {
    message.transitionTo('READ', READ_AT);
  }
  return message;
}

describe('PrismaContactMessageRepository.insert', () => {
  it('maps every stored column from the aggregate, not from the caller', async () => {
    const { repository, prisma } = adapter();
    const stored = ContactMessage.reconstitute({
      id: ID,
      email: 'jane@example.com',
      subject: 'Hello',
      body: 'This is a message body.',
      source: 'website',
      locale: 'ru',
      status: 'READ',
      createdAt: CREATED_AT,
      readAt: READ_AT,
      repliedAt: null,
    });

    await repository.insert(stored);

    expect(prisma.contactMessage.create).toHaveBeenCalledOnce();
    const [{ data }] = prisma.contactMessage.create.mock.calls[0];
    expect(Object.keys(data).sort()).toEqual([
      'body',
      'createdAt',
      'email',
      'id',
      'locale',
      'readAt',
      'repliedAt',
      'source',
      'status',
      'subject',
    ]);
    expect(data).toEqual({
      id: ID,
      email: 'jane@example.com',
      subject: 'Hello',
      body: 'This is a message body.',
      source: 'website',
      locale: 'ru',
      status: 'READ',
      createdAt: CREATED_AT,
      readAt: READ_AT,
      repliedAt: null,
    });
  });

  it('never lets a client-supplied status or timestamp reach a fresh row', async () => {
    const { repository, prisma } = adapter();
    const hostile = {
      email: 'jane@example.com',
      subject: 'Hello',
      body: 'This is a message body.',
      status: 'REPLIED',
      createdAt: READ_AT,
      readAt: READ_AT,
      repliedAt: READ_AT,
    };
    const message = ContactMessage.submit(hostile, CREATED_AT);

    await repository.insert(message);

    const [{ data }] = prisma.contactMessage.create.mock.calls[0];
    expect(data['id']).toBe(message.id);
    expect(data['email']).toBe('jane@example.com');
    expect(data['status']).toBe('NEW');
    expect(data['createdAt']).toEqual(CREATED_AT);
    expect(data['readAt']).toBeNull();
    expect(data['repliedAt']).toBeNull();
  });
});

describe('PrismaContactMessageRepository.save', () => {
  it('writes only the lifecycle fields, guarded by the previous status', async () => {
    const { repository, prisma } = adapter();
    const message = messageIn('NEW');
    message.transitionTo('READ', READ_AT);

    await repository.save(message, 'NEW');

    expect(prisma.contactMessage.updateMany).toHaveBeenCalledOnce();
    expect(prisma.contactMessage.updateMany).toHaveBeenCalledWith({
      where: { id: message.id, status: 'NEW' },
      data: { status: 'READ', readAt: READ_AT, repliedAt: null },
    });
  });

  it('resolves when the guarded update changed exactly one row', async () => {
    const { repository, prisma } = adapter();
    prisma.contactMessage.updateMany.mockResolvedValue({ count: 1 });
    const message = messageIn('NEW');

    await expect(repository.save(message, 'NEW')).resolves.toBeUndefined();

    expect(prisma.contactMessage.findUnique).not.toHaveBeenCalled();
  });

  it('answers a conflict when another request already advanced the row', async () => {
    const { repository, prisma } = adapter();
    prisma.contactMessage.updateMany.mockResolvedValue({ count: 0 });
    prisma.contactMessage.findUnique.mockResolvedValue({ id: ID });
    const message = messageIn('NEW');

    await expect(repository.save(message, 'NEW')).rejects.toBeInstanceOf(MessageConflictError);

    expect(prisma.contactMessage.findUnique).toHaveBeenCalledWith({
      where: { id: message.id },
      select: { id: true },
    });
  });

  it('answers not-found when the row is gone', async () => {
    const { repository, prisma } = adapter();
    prisma.contactMessage.updateMany.mockResolvedValue({ count: 0 });
    prisma.contactMessage.findUnique.mockResolvedValue(null);
    const message = messageIn('NEW');

    await expect(repository.save(message, 'NEW')).rejects.toBeInstanceOf(MessageNotFoundError);

    expect(prisma.contactMessage.findUnique).toHaveBeenCalledWith({
      where: { id: message.id },
      select: { id: true },
    });
  });
});
