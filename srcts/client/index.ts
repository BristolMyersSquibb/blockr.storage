/**
 * The client of the storage API, through which Record storage reaches every
 * backend, so that its controls and dialogs know no backend.
 * The plugin makes the client from R's reply to its request `backend`, with
 * {@link createStorageClient}.
 * The client sends each operation over HTTP, to a service of the deployment's
 * own or to R, which serves the API at an endpoint of the page's Shiny
 * session, on Connect or on a pins folder.
 *
 * Hey API writes the types of the operations' args and replies from the API's
 * description, `inst/storage-api.json`, which a service is written against in
 * any language. The args and the replies keep the API's snake_case.
 *
 * @module
 */

export { API_VERSION, createStorageClient } from "./client.ts";
export type { AddVersionArgs, Backend, CreateRecordArgs, StorageClient } from "./client.ts";
export { StorageError } from "./errors.ts";
export type {
  Access,
  AccessArgs,
  AccessReply,
  AddVersionReply,
  Board,
  CapabilitiesReply,
  Code,
  CreateRecordReply,
  DeleteRecordArgs,
  DeleteVersionArgs,
  Empty,
  FindGroupsArgs,
  FindGroupsReply,
  FindUsersArgs,
  FindUsersReply,
  Key,
  ListRecordsReply,
  Owner,
  Principal,
  ReadVersionArgs,
  ReadVersionReply,
  RecordVersionsArgs,
  RecordVersionsReply,
  SetAccessArgs,
  ShareArgs,
  SuggestKeyArgs,
  SuggestKeyReply,
  Time,
  UnshareArgs,
  UserReply,
  Version,
} from "../api/index.ts";
