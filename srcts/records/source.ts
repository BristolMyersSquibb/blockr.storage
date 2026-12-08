// What the dialogs of Record storage ask of the plugin: what they show, and
// what they do to records, which the plugin does through the client of the
// storage API. So the dialogs do not know which backend holds the records.

import type { Key, ListRecordsReply, Owner, RecordVersionsReply, Version } from "../client/index.ts";

/** A record, by its owner and its key. */
export interface RecordName {
  /** The record's owner. */
  readonly owner: Owner;
  /** The record's key. */
  readonly key: Key;
}

/** A record of the listing, as `list_records` gives it. */
export type Listed = ListRecordsReply["records"][number];

/** A version of a record, as `record_versions` gives it. */
export type ListedVersion = RecordVersionsReply["versions"][number];

/** What the dialogs show, as the plugin holds it now. */
export interface RecordsState {
  /**
   * The listing, the latest save first, or undefined until it comes, and if
   * it failed.
   */
  readonly records: readonly Listed[] | undefined;
  /**
   * Whether the plugin waits for a listing, or for the backend to answer as
   * the plugin starts.
   */
  readonly listing: boolean;
  /**
   * Why the plugin holds no listing: the message of the listing's failure, or
   * of why the plugin reaches no backend.
   */
  readonly failed: string | undefined;
  /** The user as an owner of records, once the backend's `user` has come. */
  readonly user: Owner | undefined;
  /** The open record, with the version that is open, or undefined. */
  readonly open: (RecordName & { readonly version: Version }) | undefined;
  /**
   * The versions of the open record, the latest first, or undefined until
   * they come, and if they did not come.
   */
  readonly versions: readonly ListedVersion[] | undefined;
  /** Whether the plugin waits for the versions of the open record. */
  readonly listingVersions: boolean;
  /** Whether the plugin saves or opens a board, while Load greys out. */
  readonly busy: boolean;
  /**
   * Whether the backend saves, which Upload and Delete need: it has answered
   * as the plugin starts, and its capabilities do not say otherwise.
   */
  readonly saving: boolean;
  /** Whether the backend keeps versions, which a row needs to expand. */
  readonly versioning: boolean;
  /** The time now. */
  readonly now: Date;
}

/** What the dialogs ask of the plugin, which reaches the backend. */
export interface RecordsSource {
  /**
   * What the dialogs show now, which is the same object until the plugin
   * calls back through `subscribe()`.
   */
  readonly state: () => RecordsState;
  /** Calls the listener back when what `state()` gives changes. */
  readonly subscribe: (listener: () => void) => () => void;
  /**
   * The versions of the record, the latest first, which the dialog of records
   * shows when the record's row expands. It rejects if the backend fails,
   * once the plugin has told the user why.
   */
  readonly recordVersions: (record: RecordName) => Promise<readonly ListedVersion[]>;
  /** Opens the version of the record, or its latest, in place. */
  readonly load: (record: RecordName, version?: Version) => void;
  /** The URL that opens the version of the record, or its latest, in a new tab. */
  readonly link: (record: RecordName, version?: Version) => string;
  /** Downloads the latest version of each record, one record as a JSON file and several as a zip file. */
  readonly downloadRecords: (records: readonly RecordName[]) => Promise<void>;
  /** Downloads the version of the record. */
  readonly downloadVersion: (record: RecordName, version: Version) => Promise<void>;
  /** Deletes the records, each with every version. */
  readonly deleteRecords: (records: readonly RecordName[]) => Promise<void>;
  /** Deletes the version of the record, and resolves with whether it did. */
  readonly deleteVersion: (record: RecordName, version: Version) => Promise<boolean>;
  /** Stores each file in turn as a new record. */
  readonly upload: (files: readonly File[]) => Promise<void>;
}

/** Whether two names name the same record. A name that is undefined names none. */
export function sameRecord(a: RecordName | undefined, b: RecordName): boolean {
  return a?.owner === b.owner && a.key === b.key;
}
