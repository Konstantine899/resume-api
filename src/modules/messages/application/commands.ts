import type { MessageLocale, MessageStatus } from '../domain/contact-message';

/** Public submission; no caller-supplied status or timestamps. */
export interface SubmitContactMessageCommand {
  email: string;
  subject?: string;
  body: string;
  source?: string;
  locale?: MessageLocale;
}

export interface ListContactMessagesQuery {
  status?: MessageStatus;
  skip: number;
  take: number;
}

/** `NEW` is not a legal target: it is the lifecycle's starting state. */
export interface UpdateContactMessageStatusCommand {
  id: string;
  status: Extract<MessageStatus, 'READ' | 'REPLIED'>;
}
