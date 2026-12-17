// What logs a fault of code that a caller of the client of the storage API
// caught. The client rejects with a StorageError whenever a call fails, so any
// other error that a call rejects with is a fault of code.

import type { Log } from "@blockr/core";
import { errorMessage } from "@blockr/core/util";
import { StorageError } from "../client/index.ts";

/**
 * Logs at error what a caller of the client caught, unless it is a
 * StorageError, with which the client rejects whenever a call fails.
 * Anything else is a fault of code, which someone has to fix. The line's Error
 * says what failed, and carries the fault as its cause, with the fault's stack.
 */
export function logFault(log: Log, error: unknown, failed: string): void {
  if (error instanceof StorageError) return;
  log.error(new Error(`${failed}: ${errorMessage(error)}`, { cause: error }));
}
