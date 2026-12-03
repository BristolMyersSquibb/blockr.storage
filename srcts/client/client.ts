// The client of the storage API, which the plugin makes from R's reply to its
// request `backend`, and which its controls and dialogs call alone, so that
// they know no backend
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1#the-interface).
// Each method sends its operation to the backend: to a service with fetch()
// (./service.ts), or to R through core.request() (./r.ts). The method takes a
// board apart from the other args, since each sender sends it apart.
// Each method names its operation by the URL that the type of the operation's
// data gives, which Hey API writes from the description, as "/list_records" for
// ListRecordsData. So tsc fails where a method names no operation of the
// description, or takes other args than its operation does.

import type { CoreApi } from "@blockr/core";
import type {
  AccessArgs,
  AccessData,
  AccessReply,
  AccessResponse,
  AddVersionArgs,
  AddVersionData,
  AddVersionReply,
  AddVersionResponse,
  CapabilitiesData,
  CapabilitiesReply,
  CapabilitiesResponse,
  CreateRecordArgs,
  CreateRecordData,
  CreateRecordReply,
  CreateRecordResponse,
  DeleteRecordArgs,
  DeleteRecordData,
  DeleteRecordResponse,
  DeleteVersionArgs,
  DeleteVersionData,
  DeleteVersionResponse,
  Empty,
  FindGroupsArgs,
  FindGroupsData,
  FindGroupsReply,
  FindGroupsResponse,
  FindUsersArgs,
  FindUsersData,
  FindUsersReply,
  FindUsersResponse,
  ListRecordsData,
  ListRecordsReply,
  ListRecordsResponse,
  ReadVersionArgs,
  ReadVersionData,
  ReadVersionReply,
  ReadVersionResponse,
  RecordVersionsArgs,
  RecordVersionsData,
  RecordVersionsReply,
  RecordVersionsResponse,
  SetAccessArgs,
  SetAccessData,
  SetAccessResponse,
  ShareArgs,
  ShareData,
  ShareResponse,
  SuggestKeyArgs,
  SuggestKeyData,
  SuggestKeyReply,
  SuggestKeyResponse,
  UnshareArgs,
  UnshareData,
  UnshareResponse,
  UserData,
  UserReply,
  UserResponse,
} from "../api/index.ts";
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
 * The client of the storage API, with a method for each operation of its
 * description, `inst/storage-api.json`, named in camelCase, as `listRecords()`
 * for `list_records`.
 * A method takes the operation's args as one object, and resolves with its
 * reply.
 *
 * A method rejects with a `StorageError`, which carries the code of the
 * failure.
 * Every operation fails with `invalid` where its args do not fit it, and with
 * `unauthorized` where it needs a user and nobody is signed in.
 * An operation that a capability gives fails with `unsupported` where the
 * backend's capabilities do not give it.
 * Each method below names the failures of its own.
 */
export interface StorageClient {
  /**
   * Sends `capabilities`, which every backend gives: the version of the
   * storage API that the backend speaks, and the flags of its capabilities.
   */
  capabilities(): Promise<CapabilitiesReply>;
  /**
   * Sends `user`, which every backend gives: the user whom the backend knows.
   * A service fails with `unauthorized` while nobody is signed in.
   */
  user(): Promise<UserReply>;
  /**
   * Sends `list_records`, which every backend gives: every record that the
   * user may open, the latest save first.
   */
  listRecords(): Promise<ListRecordsReply>;
  /**
   * Sends `record_versions`, which every backend gives: every version of the
   * record, the latest first. It fails with `not_found`.
   */
  recordVersions(args: RecordVersionsArgs): Promise<RecordVersionsReply>;
  /**
   * Sends `read_version`, which every backend gives: the version, or the
   * record's latest where the args name none, with its board as the text of
   * its JSON. It fails with `not_found`.
   */
  readVersion(args: ReadVersionArgs): Promise<ReadVersionReply>;
  /**
   * Sends `suggest_key`, which the capability `saving` gives: a key that the
   * backend makes from the name, which it takes and which is free for the
   * user.
   */
  suggestKey(args: SuggestKeyArgs): Promise<SuggestKeyReply>;
  /**
   * Sends `create_record`, which the capability `saving` gives: it creates a
   * record under the key, with the board, the text that `core.store.save()`
   * wrote, as its first version. It fails with `key_taken` where a record of
   * the user holds the key already, and with `invalid_key` where the backend
   * does not take the key.
   */
  createRecord(args: CreateRecordArgs): Promise<CreateRecordReply>;
  /**
   * Sends `add_version`, which the capability `saving` gives: it adds the
   * board, the text that `core.store.save()` wrote, to the record as its
   * latest version. It fails with `not_found`, and with `forbidden` where the
   * user may not add versions to the record.
   */
  addVersion(args: AddVersionArgs): Promise<AddVersionReply>;
  /**
   * Sends `delete_version`, which the capability `saving` gives: it deletes
   * one version of the record. It fails with `not_found` and `forbidden`, and
   * with `invalid` for the record's latest version.
   */
  deleteVersion(args: DeleteVersionArgs): Promise<Empty>;
  /**
   * Sends `delete_record`, which the capability `saving` gives: it deletes the
   * record with every version. It fails with `not_found` and `forbidden`.
   */
  deleteRecord(args: DeleteRecordArgs): Promise<Empty>;
  /**
   * Sends `access`, which the capability `visibility` gives: the record's
   * access, and the users and groups that it is shared with. It fails with
   * `not_found`.
   */
  access(args: AccessArgs): Promise<AccessReply>;
  /**
   * Sends `set_access`, which the capability `visibility` gives: it sets the
   * record's access, and leaves its shares as they are. It fails with
   * `not_found` and `forbidden`.
   */
  setAccess(args: SetAccessArgs): Promise<Empty>;
  /**
   * Sends `share`, which the capability `sharing` gives: it lets a user or a
   * group open the record, and also add versions to it where `writable` holds.
   * It fails with `not_found` and `forbidden`.
   */
  share(args: ShareArgs): Promise<Empty>;
  /**
   * Sends `unshare`, which the capability `sharing` gives: it removes the share
   * of a user or a group. It fails with `not_found` and `forbidden`.
   */
  unshare(args: UnshareArgs): Promise<Empty>;
  /**
   * Sends `find_users`, which the capability `user_discovery` gives: the users
   * whose name starts with the query.
   */
  findUsers(args: FindUsersArgs): Promise<FindUsersReply>;
  /**
   * Sends `find_groups`, which the capability `group_discovery` gives: the
   * groups whose name starts with the query.
   */
  findGroups(args: FindGroupsArgs): Promise<FindGroupsReply>;
}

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

  // Sends the operation that the type of its data names by its URL, as
  // "/list_records", with the args that the data holds in its body.
  async function call<D extends { readonly url: `/${string}`; readonly body: unknown }, R>(url: D["url"], args: D["body"]): Promise<R> {
    const operation = url.slice(1);
    if (!isJsonObject(args)) {
      throw new TypeError(`The args of ${operation} are an object.`);
    }
    const { board, ...rest } = args as Readonly<Record<string, unknown>>;
    if (board !== undefined && typeof board !== "string") {
      throw new TypeError(`The board of ${operation} is the text of a JSON board, as core.store.save() writes it.`);
    }
    const given = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined)) as JsonObject;
    return boardText(operation, await send(operation, given, board)) as R;
  }

  return {
    capabilities: () => call<CapabilitiesData, CapabilitiesResponse>("/capabilities", {}),
    user: () => call<UserData, UserResponse>("/user", {}),
    listRecords: () => call<ListRecordsData, ListRecordsResponse>("/list_records", {}),
    recordVersions: (args) => call<RecordVersionsData, RecordVersionsResponse>("/record_versions", args),
    readVersion: (args) => call<ReadVersionData, ReadVersionResponse>("/read_version", args),
    suggestKey: (args) => call<SuggestKeyData, SuggestKeyResponse>("/suggest_key", args),
    createRecord: (args) => call<CreateRecordData, CreateRecordResponse>("/create_record", args),
    addVersion: (args) => call<AddVersionData, AddVersionResponse>("/add_version", args),
    deleteVersion: (args) => call<DeleteVersionData, DeleteVersionResponse>("/delete_version", args),
    deleteRecord: (args) => call<DeleteRecordData, DeleteRecordResponse>("/delete_record", args),
    access: (args) => call<AccessData, AccessResponse>("/access", args),
    setAccess: (args) => call<SetAccessData, SetAccessResponse>("/set_access", args),
    share: (args) => call<ShareData, ShareResponse>("/share", args),
    unshare: (args) => call<UnshareData, UnshareResponse>("/unshare", args),
    findUsers: (args) => call<FindUsersData, FindUsersResponse>("/find_users", args),
    findGroups: (args) => call<FindGroupsData, FindGroupsResponse>("/find_groups", args),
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
