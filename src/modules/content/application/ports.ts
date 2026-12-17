/**
 * Application-level port: runs a unit of work inside one database transaction.
 * Declared here so use cases never import a persistence client; the adapter in
 * `infrastructure/` opens the transaction and makes its client available to the
 * repositories called from `work`, so a failure rolls back every write of the batch.
 */
export interface ContentTransactionRunner {
  runInTransaction<T>(work: () => Promise<T>): Promise<T>;
}

/**
 * Application-level port: drops the cached anonymous read models after a
 * content write has committed. The local content module never imports the
 * cache adapter; the composition root binds this token to `CACHE_STORE`.
 */
export interface ContentCacheInvalidator {
  invalidateContent(): void;
}
