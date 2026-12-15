import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import type { ContactMessage, MessageLocale, MessageStatus } from '../domain/contact-message';

/**
 * Swagger-only DTOs. Runtime validation stays in zod (`message.schemas.ts`);
 * these classes exist so `/openapi.json` describes the responses, following
 * the convention of `content/presentation/public-content.dto.ts`.
 */

/** Acknowledgement of a public submission: never echoes email or body. */
export class MessageReceiptDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['NEW', 'READ', 'REPLIED'] })
  status!: MessageStatus;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

/** Admin read model of one submission, including the message itself. */
export class MessageDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'email' })
  email!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  subject!: string | null;

  @ApiProperty()
  body!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  source!: string | null;

  @ApiPropertyOptional({ enum: ['en', 'ru'], nullable: true })
  locale!: MessageLocale | null;

  @ApiProperty({ enum: ['NEW', 'READ', 'REPLIED'] })
  status!: MessageStatus;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  readAt!: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  repliedAt!: string | null;
}

export class MessageListDto {
  @ApiProperty({ type: () => [MessageDto] })
  items!: MessageDto[];

  @ApiProperty({ description: 'Total number of messages matching the filter' })
  total!: number;
}

/** Request body of `PATCH /contact/messages/:id`. */
export class UpdateMessageStatusDto {
  @ApiProperty({ enum: ['READ', 'REPLIED'] })
  status!: Extract<MessageStatus, 'READ' | 'REPLIED'>;
}

export function toMessageDto(message: ContactMessage): MessageDto {
  const props = message.toProps();
  return {
    id: props.id,
    email: props.email,
    subject: props.subject,
    body: props.body,
    source: props.source,
    locale: props.locale,
    status: props.status,
    createdAt: props.createdAt.toISOString(),
    readAt: props.readAt ? props.readAt.toISOString() : null,
    repliedAt: props.repliedAt ? props.repliedAt.toISOString() : null,
  };
}

export function toMessageListDto(messages: ContactMessage[], total: number): MessageListDto {
  return { items: messages.map(toMessageDto), total };
}

export function toMessageReceipt(receipt: {
  id: string;
  status: MessageStatus;
  createdAt: Date;
}): MessageReceiptDto {
  return {
    id: receipt.id,
    status: receipt.status,
    createdAt: receipt.createdAt.toISOString(),
  };
}
