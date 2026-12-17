// What logs a fault of code that a caller of the client of the storage API
// caught. The client rejects with a StorageError for each failure of a call,
// so any other error that a caller catches is a fault of code.

import type { Log } from "@blockr/core";
import { errorMessage } from "@blockr/core/util";
import { StorageError } from "../client/index.ts";

/**
 * Logs what a caller of the client caught at error, unless it is a
 * StorageError, which is how the client reports each failure of a call.
 * Anything else is a fault of code, which someone has to fix. The line's Error
 * says what failed, and carries the fault as its cause, with the fault's stack.
 */
export function logFault(log: Log, error: unknown, failed: string): void {
  if (error instanceof StorageError) return;
  log.error(new Error(`${failed}: ${errorMessage(error)}`, { cause: error }));
}
