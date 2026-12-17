// What logs a fault of code that a caller of the client caught, on a log that
// holds the lines written to it.

import type { Log } from "@blockr/core";
import { describe, expect, test } from "vitest";
import { StorageError } from "../client/index.ts";
import { logFault } from "./index.ts";

// A log that holds what it is given at error, and throws at any other level,
// since logFault() logs at error alone.
function heldLog(): { readonly errors: (string | Error)[]; readonly log: Log } {
  const errors: (string | Error)[] = [];
  const other = (): void => {
    throw new Error("logFault() logged at a level other than error.");
  };
  const log: Log = {
    error: (message) => {
      errors.push(message);
    },
    warn: other,
    info: other,
    debug: other,
    trace: other,
  };
  return { errors, log };
}

describe("logFault()", () => {
  test("logs an error other than a StorageError at error, as the cause of an Error that says what failed", () => {
    const { errors, log } = heldLog();
    const fault = new TypeError("Cannot read properties of undefined (reading 'records')");

    logFault(log, fault, "Record storage could not list the records");

    expect(errors).toEqual([
      expect.objectContaining({ message: "Record storage could not list the records: Cannot read properties of undefined (reading 'records')", cause: fault }),
    ]);
    expect(errors[0]).toBeInstanceOf(Error);
  });

  test("logs nothing for a StorageError, with which the client rejects for each failure of a call", () => {
    const { errors, log } = heldLog();

    logFault(log, new StorageError("failed", "The storage service could not be reached."), "Record storage could not list the records");

    expect(errors).toEqual([]);
  });

  test("logs a thrown value that is no Error by its text, with the value as the cause", () => {
    const { errors, log } = heldLog();

    logFault(log, "The reply is no object.", "Record storage could not list the records");

    expect(errors).toEqual([expect.objectContaining({ message: "Record storage could not list the records: The reply is no object.", cause: "The reply is no object." })]);
  });
});
