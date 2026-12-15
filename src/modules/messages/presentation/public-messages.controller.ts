import { randomUUID } from 'node:crypto';

import { Body, Controller, HttpCode, Logger, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { Public } from '../../auth/presentation/public.decorator';
import { SubmitContactMessageUseCase } from '../application/use-cases';
import { MessageReceiptDto, toMessageReceipt } from './message.dto';
import { parseOrThrow, submitContactMessageSchema } from './message.schemas';

/** Public form: 5 submissions per minute per IP (global default is 100/60s). */
const SUBMIT_THROTTLE = { default: { limit: 5, ttl: 60_000 } };

/**
 * Anonymous entry point of the contact form.
 *
 * The handler is individually `@Public()`; the controller class deliberately is
 * not, so a future handler cannot become anonymous by accident. The `website`
 * honeypot answers a decoy 201 and stores nothing: a bot learns nothing, while
 * the response stays indistinguishable from a real submission.
 */
@ApiTags('messages')
@Controller('public/contact')
export class PublicMessagesController {
  private readonly logger = new Logger(PublicMessagesController.name);

  constructor(private readonly submitContactMessage: SubmitContactMessageUseCase) {}

  @Public()
  @Post('messages')
  @HttpCode(201)
  @Throttle(SUBMIT_THROTTLE)
  @ApiOperation({ summary: 'Submit a contact message (anonymous, honeypot-protected)' })
  @ApiResponse({
    status: 201,
    type: MessageReceiptDto,
    description: 'Submission accepted (id, status and createdAt only)',
  })
  @ApiResponse({ status: 400, description: 'Invalid body (RFC 7807)' })
  @ApiResponse({ status: 429, description: 'Too many submissions from this IP' })
  async create(@Body() body: unknown): Promise<MessageReceiptDto> {
    const parsed = parseOrThrow(submitContactMessageSchema, body, 'messages.validation');
    const { website, ...command } = parsed;

    if (website !== undefined && website.trim().length > 0) {
      // Honeypot: never log the payload, never touch the database.
      this.logger.debug('contact form honeypot triggered; decoy response returned');
      return toMessageReceipt({ id: randomUUID(), status: 'NEW', createdAt: new Date() });
    }

    const message = await this.submitContactMessage.execute(command);
    // Only ids may appear in logs: the body and the email are personal data.
    this.logger.debug(`contact message ${message.id} accepted`);
    return toMessageReceipt(message.toReceipt());
  }
}
