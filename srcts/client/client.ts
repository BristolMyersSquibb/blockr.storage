// The client of the storage API, which the plugin makes from R's reply to its
// request `backend`, and which its controls and dialogs call alone, so that
// they know no backend
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1#the-interface).
// Each method sends its operation to the backend: to a service with fetch()
// (./service.ts), or to R through core.request() (./r.ts). The method takes a
// board apart from the other args, since each sender sends it apart.

import type { CoreApi } from "@blockr/core";
import type { Operations, StorageClient } from "./api.ts";
import { StorageError } from "./errors.ts";
import { rSender } from "./r.ts";
import { isJsonObject } from "./reply.ts";
import type { JsonObject, Send } from "./reply.ts";
import { serviceSender } from "./service.ts";

/**
 * The backend that R's reply to the plugin's request `backend` names, to
 * which the client sends each operation: a service of the deployment's own,
 * by its URL, or R, which serves the storage API on Connect or on a pins
 * folder.
 * A reply that names no backend, `none`, makes no client.
 */
export type Backend =
  | {
      /** A service that speaks the storage API over HTTP. */
      readonly backend: "service";
      /** The service's URL, which the blockr option `storage_backend` gives. */
      readonly url: string;
    }
  | {
      /**
       * R, which serves the storage API on Connect with the visitor's key, or
       * on a pins folder, the folder backend.
       */
      readonly backend: "connect" | "folder";
    };

/**
 * The client of the storage API for the backend that R's reply to the
 * plugin's request `backend` names.
 *
 * To a service, the client sends each operation with `fetch()`, as a POST of
 * the args as JSON to the service's URL with the operation's name appended to
 * its path, with the browser's own credentials and none of its own.
 * To R, it sends each operation as the plugin's request of the operation's
 * name, through `core.request()`.
 *
 * Within the client, a board is the text of its JSON, as `core.store.save()`
 * writes it and `core.store.open()` opens it.
 * The client sends it to a service as the JSON object that the text holds,
 * and to R in the request's body, as the text.
 * A reply that holds a board, that of `readVersion()`, gives it as the text of
 * its JSON.
 *
 * It throws a TypeError for a backend of another kind, and for a service whose
 * URL is no URL.
 */
export function createStorageClient(backend: Backend, core: CoreApi): StorageClient {
  const send = sender(backend, core);

  async function call<O extends keyof Operations>(operation: O, args: Operations[O]["args"]): Promise<Operations[O]["reply"]> {
    if (!isJsonObject(args)) {
      throw new TypeError(`The args of ${operation} are an object.`);
    }
    const { board, ...rest } = args as Readonly<Record<string, unknown>>;
    if (board !== undefined && typeof board !== "string") {
      throw new TypeError(`The board of ${operation} is the text of a JSON board, as core.store.save() writes it.`);
    }
    const given = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined)) as JsonObject;
    return boardText(operation, await send(operation, given, board)) as Operations[O]["reply"];
  }

  return {
    capabilities: () => call("capabilities", {}),
    user: () => call("user", {}),
    listRecords: () => call("list_records", {}),
    recordVersions: (args) => call("record_versions", args),
    readVersion: (args) => call("read_version", args),
    suggestKey: (args) => call("suggest_key", args),
    createRecord: (args) => call("create_record", args),
    addVersion: (args) => call("add_version", args),
    deleteVersion: (args) => call("delete_version", args),
    deleteRecord: (args) => call("delete_record", args),
    access: (args) => call("access", args),
    setAccess: (args) => call("set_access", args),
    share: (args) => call("share", args),
    unshare: (args) => call("unshare", args),
    findUsers: (args) => call("find_users", args),
    findGroups: (args) => call("find_groups", args),
  };
}

// What sends each operation to the backend that R's reply names.
function sender(backend: Backend, core: CoreApi): Send {
  if (backend.backend === "service") return serviceSender(backend.url);
  const kind: string = backend.backend;
  if (kind === "connect" || kind === "folder") return rSender(core);
  throw new TypeError(`R's reply to the request backend names the backend ${JSON.stringify(kind)}, for which the plugin makes no client.`);
}

// The reply, with its board, where it holds one, as the text of its JSON. A
// board that is no JSON object is no reply of the storage API.
function boardText(operation: string, reply: JsonObject): JsonObject {
  if (!Object.hasOwn(reply, "board")) return reply;
  if (!isJsonObject(reply.board)) {
    throw new StorageError("failed", `The backend replied to ${operation} with a board that is no JSON object.`);
  }
  return { ...reply, board: JSON.stringify(reply.board) };
}
