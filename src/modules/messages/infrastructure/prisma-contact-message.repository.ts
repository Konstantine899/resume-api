import { Inject, Injectable } from '@nestjs/common';

import { PrismaService } from '../../../prisma/prisma.service';
import type { ContactMessage as ContactMessageRow, Prisma } from '../../../generated/prisma/client';
import { ContactMessage } from '../domain/contact-message';
import type { MessageStatus } from '../domain/contact-message';
import type {
  ContactMessageListQuery,
  ContactMessagePage,
  ContactMessageRepository,
} from '../domain/ports';
import { MessageConflictError, MessageNotFoundError } from '../application/errors';

function toDomain(row: ContactMessageRow): ContactMessage {
  return ContactMessage.reconstitute({
    id: row.id,
    email: row.email,
    subject: row.subject,
    body: row.body,
    source: row.source,
    locale: row.locale === 'en' || row.locale === 'ru' ? row.locale : null,
    status: row.status,
    createdAt: row.createdAt,
    readAt: row.readAt,
    repliedAt: row.repliedAt,
  });
}

@Injectable()
export class PrismaContactMessageRepository implements ContactMessageRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<ContactMessage | null> {
    const row = await this.prisma.contactMessage.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async list(query: ContactMessageListQuery): Promise<ContactMessagePage> {
    const where: Prisma.ContactMessageWhereInput = query.status ? { status: query.status } : {};
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.contactMessage.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: query.skip,
        take: query.take,
      }),
      this.prisma.contactMessage.count({ where }),
    ]);
    return { items: rows.map(toDomain), total };
  }

  async insert(entity: ContactMessage): Promise<void> {
    const p = entity.toProps();
    await this.prisma.contactMessage.create({
      data: {
        id: p.id,
        email: p.email,
        subject: p.subject,
        body: p.body,
        source: p.source,
        locale: p.locale,
        status: p.status,
        createdAt: p.createdAt,
        readAt: p.readAt,
        repliedAt: p.repliedAt,
      },
    });
  }

  async save(entity: ContactMessage, previousStatus: MessageStatus): Promise<void> {
    const p = entity.toProps();
    // Compare-and-set: only the aggregate-owned lifecycle fields move, and the
    // update is guarded by the status the caller read. A stale snapshot
    // therefore cannot drag an advanced row backwards (`REPLIED` -> `READ`), and
    // a row deleted concurrently is not resurrected by an upsert.
    const { count } = await this.prisma.contactMessage.updateMany({
      where: { id: p.id, status: previousStatus },
      data: {
        status: p.status,
        readAt: p.readAt,
        repliedAt: p.repliedAt,
      },
    });
    if (count === 1) {
      return;
    }
    // Distinguish "gone" (404) from "moved on" (409) with a single extra read.
    const row = await this.prisma.contactMessage.findUnique({
      where: { id: p.id },
      select: { id: true },
    });
    if (!row) {
      throw new MessageNotFoundError('contact message not found');
    }
    throw new MessageConflictError(
      `contact message ${p.id} is no longer in status ${previousStatus}`,
    );
  }
}
