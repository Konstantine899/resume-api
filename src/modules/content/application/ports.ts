/**
 * Application-level port for running work inside a transaction envelope.
 * Implemented in the infrastructure layer; application use cases must never
 * import Prisma. The runner only provides the envelope: repositories currently
 * execute on the root client, so this does not add atomicity on its own.
 */
export interface ContentTransactionRunner {
  runInTransaction<T>(work: () => Promise<T>): Promise<T>;
}
