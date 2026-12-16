// The client of the storage API, which the plugin makes from R's reply to its
// request `backend`, and which its controls and dialogs call alone, so that
// they know no backend
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1#the-interface).
// Each method sends its operation with fetch() to the backend's URL
// (./service.ts), where a service or R serves the storage API alike. The
// method takes a board apart from the other args, since the sender sends it
// alone as the body, and the other args in the query.
// Each method names its operation by the URL that the type of the operation's
// data gives, which Hey API writes from the description, as "/list_records" for
// ListRecordsData. So tsc fails where a method names no operation of the
// description, or takes other args than its operation does.

import type {
  AccessArgs,
  AccessData,
  AccessReply,
  AccessResponse,
  AddVersionData,
  Board,
  AddVersionReply,
  AddVersionResponse,
  CapabilitiesData,
  CapabilitiesReply,
  CapabilitiesResponse,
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
  Key,
  ListRecordsData,
  ListRecordsReply,
  ListRecordsResponse,
  Owner,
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
import { isJsonObject } from "./reply.ts";
import type { JsonObject, Send } from "./reply.ts";
import { serviceSender } from "./service.ts";

/**
 * The version of the storage API that the client speaks, which its
 * description, `inst/storage-api.json`, gives as its version.
 * The plugin uses a backend only if the `api` of the backend's capabilities
 * is this version.
 */
export const API_VERSION = 1;

/**
 * The backend that R's reply to the plugin's request `backend` names, with
 * the URL to which the client sends each operation.
 * A service of the deployment's own serves the storage API there, or R, at an
 * endpoint of the page's Shiny session, on Connect or on a pins folder.
 */
export interface Backend {
  /**
   * Who serves the storage API: `service` for a service of the deployment's
   * own, `connect` for R on Connect with the visitor's key, and `folder` for R
   * on a pins folder, the folder backend.
   */
  readonly backend: "service" | "connect" | "folder";
  /**
   * The URL to which the client sends each operation: the service's, which the
   * blockr option `storage_backend` gives, or that of R's endpoint, relative to
   * the page.
   */
  readonly url: string;
}

/**
 * The args of `createRecord()`.
 * The client sends the board alone as the body of the request, and the key
 * and the board's name in the URL's query.
 */
export interface CreateRecordArgs {
  /** The key to create the record under. */
  readonly key: Key;
  /**
   * The board's name, which the backend keeps with the record, so that
   * `listRecords()` gives it without reading the board.
   */
  readonly name: string;
  /**
   * The board of the record's first version, as the text of its JSON, as
   * `core.store.save()` writes it.
   */
  readonly board: Board;
}

/**
 * The args of `addVersion()`.
 * The client sends the board alone as the body of the request, and the owner,
 * the key and the board's name in the URL's query.
 */
export interface AddVersionArgs {
  /** The record's owner. */
  readonly owner: Owner;
  /** The record's key. */
  readonly key: Key;
  /**
   * The board's name, which the backend keeps with the record in place of the
   * one before, so that `listRecords()` gives it without reading the board.
   */
  readonly name: string;
  /**
   * The board of the new version, as the text of its JSON, as
   * `core.store.save()` writes it.
   */
  readonly board: Board;
}

// The args that a method takes for the operation whose data is `D`: those of
// its body, or, for an operation whose body is a board, those of its query
// with the board in `board`.
type ArgsOf<D> = D extends { readonly query: infer Q; readonly body: infer B } ? Q & { readonly board: B } : D extends { readonly body: infer B } ? B : never;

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
   * user may open, the latest save first, each with the name that the backend
   * holds for it, which each save sets to the name of the board.
   * A record that another tool made may come without a name.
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
   * wrote, as its first version, and keeps the board's name with the record.
   * It fails with `key_taken` if a record of the user holds the key already,
   * with `invalid_key` if the backend does not take the key, and with
   * `forbidden` if the user may not create records.
   */
  createRecord(args: CreateRecordArgs): Promise<CreateRecordReply>;
  /**
   * Sends `add_version`, which the capability `saving` gives: it adds the
   * board, the text that `core.store.save()` wrote, to the record as its
   * latest version, and keeps the board's name with the record. It fails with
   * `not_found`, and with `forbidden` if the user may not add versions to the
   * record.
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
 * The client sends each operation with `fetch()`, as a POST of the args as
 * JSON to the backend's URL with the operation's name appended to its path,
 * with the browser's own credentials and none of its own.
 * An operation that carries a board sends the board alone as the body
 * instead, and its other args in the URL's query.
 * A service and R take the operations alike, and reply alike.
 *
 * Within the client, a board is the text of its JSON, as `core.store.save()`
 * writes it and `core.store.open()` opens it.
 * The client sends that text as it is, so that a backend can store it as it
 * came.
 * A reply that holds a board, that of `readVersion()`, gives it as the text of
 * its JSON.
 *
 * It throws a TypeError for a backend of another kind, and for a URL that is
 * no URL.
 */
export function createStorageClient(backend: Backend): StorageClient {
  const send = sender(backend);

  // Sends the operation that the type of its data names by its URL, as
  // "/list_records", with the args that the data holds.
  async function call<D extends { readonly url: `/${string}`; readonly body: unknown }, R>(url: D["url"], args: ArgsOf<D>): Promise<R> {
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

// What sends each operation to the URL of the backend that R's reply names.
function sender(backend: Backend): Send {
  const kind: string = backend.backend;
  if (kind === "service" || kind === "connect" || kind === "folder") return serviceSender(backend.url);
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
