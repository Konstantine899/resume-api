import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '../../auth/presentation/jwt-auth.guard';
import { RolesGuard } from '../../content/presentation/roles.guard';
import {
  ListContactMessagesUseCase,
  UpdateContactMessageStatusUseCase,
} from '../application/use-cases';
import { MessageDto, MessageListDto, toMessageDto, toMessageListDto } from './message.dto';
import {
  listContactMessagesQuerySchema,
  messageIdSchema,
  parseOrThrow,
  updateMessageStatusSchema,
} from './message.schemas';

/** Mirrors `content.controller.ts`: explicit admin guards on every admin route. */
const GUARDS = [JwtAuthGuard, RolesGuard];

/**
 * Admin read/update surface for contact-form submissions. There is no create
 * (that is the public form) and no delete: a submission is a record, not a
 * content document.
 */
@ApiTags('messages')
@Controller('contact/messages')
export class MessagesController {
  constructor(
    private readonly listMessages: ListContactMessagesUseCase,
    private readonly updateStatus: UpdateContactMessageStatusUseCase,
  ) {}

  @Get()
  @UseGuards(...GUARDS)
  @ApiOperation({ summary: 'List contact messages, newest first (admin)' })
  @ApiQuery({ name: 'status', required: false, enum: ['NEW', 'READ', 'REPLIED'] })
  @ApiQuery({ name: 'skip', required: false, type: Number, description: 'Default 0, max 10000' })
  @ApiQuery({ name: 'take', required: false, type: Number, description: 'Default 20, max 100' })
  @ApiResponse({ status: 200, type: MessageListDto })
  @ApiResponse({ status: 400, description: 'Invalid query (RFC 7807)' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 403, description: 'Not an admin' })
  async list(@Query() query: unknown): Promise<MessageListDto> {
    const parsedQuery = parseOrThrow(listContactMessagesQuerySchema, query, 'messages.validation');
    const page = await this.listMessages.execute(parsedQuery);
    return toMessageListDto(page.items, page.total);
  }

  @Patch(':id')
  @UseGuards(...GUARDS)
  @ApiOperation({
    summary: 'Advance a contact message NEW -> READ -> REPLIED (admin, idempotent)',
    description: 'Re-applying the current status is a 200 no-op; REPLIED is terminal.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: MessageDto })
  @ApiResponse({ status: 400, description: 'Invalid id or body (RFC 7807)' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 403, description: 'Not an admin' })
  @ApiResponse({ status: 404, description: 'Message not found' })
  @ApiResponse({ status: 409, description: 'Illegal status transition (RFC 7807)' })
  async update(@Param('id') id: string, @Body() body: unknown): Promise<MessageDto> {
    const parsedId = parseOrThrow(messageIdSchema, id, 'messages.validation');
    const parsedBody = parseOrThrow(updateMessageStatusSchema, body, 'messages.validation');
    const message = await this.updateStatus.execute({
      id: parsedId,
      status: parsedBody.status,
    });
    return toMessageDto(message);
  }
}
