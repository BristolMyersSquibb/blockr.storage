// The error with which a method of the client rejects.

import type { Code } from "../api/index.ts";

/**
 * Why a method of the client of the storage API rejected.
 *
 * If the backend reported a failure, the error carries the failure's code,
 * such as `not_found`, and its message, which is for the user to read.
 * The backend reports the code `failed` if no other code names why the
 * operation failed.
 * The client gives the code `failed`, with a message of its own, to a failure
 * that the backend did not report: a backend that could not be reached, or
 * that replied with another status or with no JSON of the API, as R does with
 * the status 500 for a fault of its own.
 * If the backend replied with the status 401 but with no failure of the API,
 * the error carries `unauthorized` instead, with a message of the client's
 * own and no sign-in, since a 401 says that nobody is signed in.
 */
export class StorageError extends Error {
  /** The name of the error's class, `StorageError`. */
  override readonly name = "StorageError";
  /** The code of the backend's failure, or `failed`. */
  readonly code: Code;
  /**
   * The URL of the service's sign-in, which a failure of the code
   * `unauthorized` may carry, and the plugin links in place of the records.
   */
  readonly signIn: string | undefined;

  /**
   * An error of the code, with the message, and the URL of the service's
   * sign-in where a failure of the code `unauthorized` carries one.
   */
  constructor(code: Code, message: string, signIn?: string) {
    super(message);
    this.code = code;
    this.signIn = signIn;
  }
}
