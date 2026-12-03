// Sends an operation to R, which serves the storage API on Connect and on a
// pins folder, as one of the plugin's requests
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1#serving-the-api-from-r):
// 1. The client sends the request named after the operation through
//    core.request(), with the operation's args as the request's args. A board
//    goes in the request's body instead, as the text that core.store.save()
//    wrote, so that no message on the websocket carries a board.
// 2. R replies with the JSON that a service replies with, a failure included.
//    R gives it as JSON text, which core writes as the one element of an
//    array, since core writes the answer of every request as an array
//    (blockr.core's inst/protocol/README.md, Requests). R gives the reply of
//    read_version, which holds a board, in the reply's body instead, as the
//    JSON itself.
// 3. The client resolves with the reply, or rejects with the failure. It
//    rejects with the code `failed` where R failed to answer the request or
//    dropped it, or replied with no such JSON.
// The client takes the notifications of R's replies, so that core raises none
// of them, and the plugin alone tells the user why a call failed
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.1.14#taking-a-calls-notifications).
// The messages of an error that R replies go into the message of the
// StorageError, and the client logs the messages and warnings of each reply.

import type { CoreApi, Json, Notification } from "@blockr/core";
import { StorageError } from "./errors.ts";
import { errorMessage, failure, isJsonObject, parsed } from "./reply.ts";
import type { Send } from "./reply.ts";

// The package of the plugin, and the id of the plugin's class in it, whose
// requests R answers.
const PACKAGE = "blockr.storage";
const PLUGIN = "record_storage_plugin";

// What sends each operation to R, through the core of the page.
export function rSender(core: CoreApi): Send {
  const plugin = core.id(PACKAGE, PLUGIN);
  const log = core.log(PACKAGE);

  return async (operation, args, board) => {
    const notified: Notification[] = [];
    let reply: Json | Blob;
    try {
      reply = await core.request(plugin, operation, args, {
        notifier: (notifications) => {
          notified.push(...notifications);
        },
        ...(board === undefined ? {} : { file: new File([board], "board.json", { type: "application/json" }) }),
      });
    } catch (error) {
      const said = notified.filter((notification) => notification.severity === "error").map((notification) => notification.message);
      throw new StorageError("failed", `R failed to answer the request ${operation}: ${said.length > 0 ? said.join(" ") : errorMessage(error)}`);
    } finally {
      // The messages and warnings of a reply, which an error of R's may
      // follow. An error goes into the StorageError instead.
      for (const { severity, message } of notified) {
        const attributes = { "blockr.storage.operation": operation };
        if (severity === "warning") log.warn(message, attributes);
        else if (severity === "message") log.info(message, attributes);
      }
    }

    const json = reply instanceof Blob ? parsed(await reply.text()) : answered(reply);
    if (!isJsonObject(json)) {
      throw new StorageError("failed", `R replied to the request ${operation} with no JSON object.`);
    }
    if (!Object.hasOwn(json, "error")) return json;
    throw failure(json) ?? new StorageError("failed", `R replied to the request ${operation} with no failure of the storage API.`);
  };
}

// The JSON that R gave as its answer, which core writes as the one element of
// an array, or undefined for an answer of another shape.
function answered(answer: Json): Json | undefined {
  if (!Array.isArray(answer)) return undefined;
  const elements: readonly Json[] = answer;
  return elements.length === 1 ? elements[0] : undefined;
}
