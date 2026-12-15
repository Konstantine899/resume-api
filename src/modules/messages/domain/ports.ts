import type { ContactMessage, MessageStatus } from './contact-message';

export interface ContactMessageListQuery {
  status?: MessageStatus;
  skip: number;
  take: number;
}

export interface ContactMessagePage {
  items: ContactMessage[];
  total: number;
}

/**
 * Persistence port of the messages context. Ordering is part of the contract
 * (`createdAt DESC`), so the adapter — not the caller — applies it.
 */
export interface ContactMessageRepository {
  findById(id: string): Promise<ContactMessage | null>;
  list(query: ContactMessageListQuery): Promise<ContactMessagePage>;
  /**
   * Inserts a brand-new submission (the write path of the public form).
   * Never overwrites: a duplicate id is rejected by the adapter.
   */
  insert(entity: ContactMessage): Promise<void>;
  /**
   * Persists the aggregate-owned lifecycle fields of an already stored row as a
   * compare-and-set on `previousStatus` — the status the caller read before the
   * transition. It throws `MessageNotFoundError` when the row is gone and
   * `MessageConflictError` when the row no longer holds `previousStatus`
   * (another request advanced it first), so a stale snapshot can never move the
   * row backwards.
   */
  save(entity: ContactMessage, previousStatus: MessageStatus): Promise<void>;
}
