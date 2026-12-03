// How the client reads what a backend replies: the JSON of a reply, which is
// an object, and the JSON of a failure, `{ error: { code, message, sign_in } }`,
// which becomes a StorageError
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1#failures).
// A service and R reply with the same JSON, but a service gives the failure's
// status as well, which must be that of the failure's code.

import type { Json } from "@blockr/core";
import type { Code } from "../api/index.ts";
import { StorageError } from "./errors.ts";

// The status of each failure's code, with which a service replies over HTTP,
// as the description gives each failure under the status of its code. The
// test of the description checks each failure of each operation against it.
export const STATUS: Readonly<Record<Code, number>> = {
  not_found: 404,
  key_taken: 409,
  invalid_key: 422,
  forbidden: 403,
  unauthorized: 401,
  unsupported: 501,
  invalid: 400,
};

/** A JSON object, as the args and the reply of an operation are. */
export type JsonObject = Readonly<Record<string, Json>>;

// What sends an operation to a backend, a service or R: given the operation's
// name, its args without the board, and the text of the board where the args
// hold one, it resolves with the reply, a JSON object, or rejects with a
// StorageError.
export type Send = (operation: string, args: JsonObject, board: string | undefined) => Promise<JsonObject>;

// Whether the value is a JSON object, rather than an array, null or a value
// of another type.
export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The JSON that `text` holds, or undefined where it holds no JSON.
export function parsed(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

// The code whose status is `status`, or undefined for a status of no code.
export function codeOf(status: number): Code | undefined {
  return (Object.keys(STATUS) as Code[]).find((code) => STATUS[code] === status);
}

// The StorageError of the failure that `json` holds, or undefined where `json`
// is no failure: an object whose `error` holds the code of a failure, a
// message, and the URL of a sign-in where its code is `unauthorized`.
export function failure(json: unknown): StorageError | undefined {
  if (!isJsonObject(json) || !isJsonObject(json.error)) return undefined;
  const { code, message, sign_in: signIn } = json.error;
  if (typeof code !== "string" || !Object.hasOwn(STATUS, code) || typeof message !== "string") return undefined;
  if (signIn !== undefined && (code !== "unauthorized" || typeof signIn !== "string")) return undefined;
  return new StorageError(code as Code, message, signIn);
}

// The message of what a call threw.
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
