// The error with which a method of the client rejects.

import type { Code } from "../api/index.ts";

/**
 * Why a method of the client of the storage API rejected.
 *
 * Where the backend reported a failure, the error carries the failure's code,
 * such as `not_found`, and its message, which is for the user to read.
 * The code `failed` stands for a failure that the backend did not report: a
 * service that could not be reached, or that replied with another status or
 * with no JSON of the API, and a request that R failed to answer, dropped, or
 * answered with no JSON of the API.
 */
export class StorageError extends Error {
  /** The name of the error's class, `StorageError`. */
  override readonly name = "StorageError";
  /** The code of the backend's failure, or `failed`. */
  readonly code: Code | "failed";
  /**
   * The URL of the service's sign-in, which a failure of the code
   * `unauthorized` may carry, and the plugin links in place of the records.
   */
  readonly signIn: string | undefined;

  /**
   * An error of the code, with the message, and the URL of the service's
   * sign-in where a failure of the code `unauthorized` carries one.
   */
  constructor(code: Code | "failed", message: string, signIn?: string) {
    super(message);
    this.code = code;
    this.signIn = signIn;
  }
}
