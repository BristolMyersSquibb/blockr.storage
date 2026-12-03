// Sends an operation to a backend that speaks the storage API over HTTP: a
// service of the deployment's own, or R at an endpoint of the page's Shiny
// session, which takes the operations as a service does
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1#the-interface):
// 1. The client POSTs the args as JSON to the service's URL with the
//    operation's name appended to its path, with the browser's own
//    credentials and none of its own, so that the cookie of a sign-in that
//    guards both the app and the service goes with it
//    (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1#who-the-user-is).
//    A board goes in the body as the JSON object that its text holds.
// 2. The service replies with the status 200 and the reply, or with the
//    status of a failure's code and the failure.
// 3. The client resolves with the reply, or rejects with the failure. It
//    rejects with the code `failed` where the service could not be reached,
//    or replied with another status or with no such JSON.

import { StorageError } from "./errors.ts";
import { codeOf, errorMessage, failure, isJsonObject, parsed } from "./reply.ts";
import type { JsonObject, Send } from "./reply.ts";

// What sends each operation to the service at `url`, which this resolves
// against the page's URL. It throws a TypeError where `url` is no URL.
export function serviceSender(url: string): Send {
  let base: URL;
  try {
    base = new URL(url, document.baseURI);
  } catch {
    throw new TypeError(`The URL of the storage service, ${JSON.stringify(url)}, is no URL.`);
  }

  return async (operation, args, board) => {
    const endpoint = new URL(base);
    endpoint.pathname = `${base.pathname.replace(/\/$/, "")}/${operation}`;

    // The reply's body is read inside the same try, since the connection can
    // drop while the body comes.
    let response: Response;
    let text: string;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: body(args, board),
      });
      text = await response.text();
    } catch (error) {
      throw new StorageError("failed", `The storage service at ${base.href} could not be reached: ${errorMessage(error)}`);
    }

    const json = parsed(text);
    if (response.status === 200) {
      if (isJsonObject(json)) return json;
      throw new StorageError("failed", `The storage service replied to ${operation} with no JSON object.`);
    }
    const code = codeOf(response.status);
    const failed = failure(json);
    if (code !== undefined && failed?.code === code) throw failed;
    throw new StorageError(
      "failed",
      code === undefined
        ? `The storage service replied to ${operation} with the status ${String(response.status)}.`
        : `The storage service replied to ${operation} with the status ${String(response.status)}, but with no failure of the code ${code}.`,
    );
  };
}

// The JSON body of the args, with the board, where there is one, as the JSON
// object that its text holds, which the body takes as it is.
function body(args: JsonObject, board: string | undefined): string {
  const json = JSON.stringify(args);
  if (board === undefined) return json;
  return `${json.slice(0, -1)}${json === "{}" ? "" : ","}"board":${board}}`;
}
