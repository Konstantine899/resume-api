import { Inject, Injectable } from '@nestjs/common';

import { ContactMessage } from '../domain/contact-message';
import type { ContactMessagePage, ContactMessageRepository } from '../domain/ports';
import { MessageConflictError, MessageNotFoundError } from './errors';
import { CONTACT_MESSAGE_REPOSITORY } from '../messages.tokens';
import type {
  ListContactMessagesQuery,
  SubmitContactMessageCommand,
  UpdateContactMessageStatusCommand,
} from './commands';

/** Public submission: the aggregate assigns the id, status and timestamps. */
@Injectable()
export class SubmitContactMessageUseCase {
  constructor(
    @Inject(CONTACT_MESSAGE_REPOSITORY) private readonly repo: ContactMessageRepository,
  ) {}

  async execute(cmd: SubmitContactMessageCommand): Promise<ContactMessage> {
    const message = ContactMessage.submit(cmd);
    await this.repo.insert(message);
    return message;
  }
}

/** Admin read model: newest first, optional status filter, offset pagination. */
@Injectable()
export class ListContactMessagesUseCase {
  constructor(
    @Inject(CONTACT_MESSAGE_REPOSITORY) private readonly repo: ContactMessageRepository,
  ) {}

  async execute(query: ListContactMessagesQuery): Promise<ContactMessagePage> {
    return this.repo.list({
      status: query.status,
      skip: query.skip,
      take: query.take,
    });
  }
}

/**
 * Admin lifecycle update: `NEW -> READ -> REPLIED`, `REPLIED` is terminal.
 * Re-applying the current status is an accepted no-op that answers 200 with
 * the unchanged aggregate, so a double-clicked admin button does not error.
 */
@Injectable()
export class UpdateContactMessageStatusUseCase {
  constructor(
    @Inject(CONTACT_MESSAGE_REPOSITORY) private readonly repo: ContactMessageRepository,
  ) {}

  async execute(cmd: UpdateContactMessageStatusCommand): Promise<ContactMessage> {
    const message = await this.repo.findById(cmd.id);
    if (!message) {
      throw new MessageNotFoundError('contact message not found');
    }
    if (message.isSameStatus(cmd.status)) {
      // Idempotent: no state change, so no write is issued.
      return message;
    }
    if (!message.canTransitionTo(cmd.status)) {
      throw new MessageConflictError(
        `contact message cannot move from ${message.status} to ${cmd.status}`,
      );
    }
    // The status read here is the compare-and-set guard of the write: if another
    // request advanced the row in between, `save` answers 409 instead of
    // rewriting a lifecycle state that is already gone.
    const previousStatus = message.status;
    message.transitionTo(cmd.status);
    await this.repo.save(message, previousStatus);
    return message;
  }
}
