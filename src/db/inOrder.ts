import type { Db } from './types';

let queue: Promise<unknown> = Promise.resolve();

/**
 * Runs writes one at a time and in order. Everything shares one connection, so a second transaction
 * started by a quick tap would fail while the first is still open, and its change would be lost.
 */
export function inOrder(db: Db, change: () => Promise<void>): Promise<void> {
  const run = () => db.withTransactionAsync(change);
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}
