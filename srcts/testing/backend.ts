// A backend in memory, which speaks the storage API as the client of the
// storage API gives it, for the tests of the plugin. It keeps its records and
// versions in plain arrays, which a test reads and changes, and makes a key
// from a name as R does
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1#serving-the-api-from-r).
// A test replaces one of its methods to make an operation fail.

import { StorageError } from "../client/index.ts";
import type { Owner, StorageClient, Time, UserReply } from "../client/index.ts";

/** A version that the backend keeps, with the text of its board. */
export interface StoredVersion {
  /** The version, as the backend names it. */
  readonly version: string;
  /** When it was saved. */
  readonly saved: Time;
  /** The board's name, as the client sent it beside the board, or none for a pin that another tool wrote. */
  readonly name?: string;
  /** The text of its board, as the client sent it. */
  readonly board: string;
}

/** A record that the backend keeps. */
export interface StoredRecord {
  /** Its owner. */
  readonly owner: Owner;
  /** Its key. */
  readonly key: string;
  /** Whether the user may add versions to it. */
  writable: boolean;
  /** Its versions, the latest first. */
  readonly versions: StoredVersion[];
}

/** What `memoryBackend()` makes. */
export interface MemoryBackend {
  /** The client of the storage API, which reaches the backend alone. */
  readonly client: StorageClient;
  /** The records that the backend keeps, which a test reads and changes. */
  readonly records: StoredRecord[];
}

/**
 * A backend in memory for the user given, whose capabilities give saving and
 * versioning, and which stamps each version that it adds with the time given.
 * The operations that delete and share fail with `unsupported`, since the
 * plugin's controls call none of them yet.
 */
export function memoryBackend(user: UserReply, saved: Time, records: StoredRecord[] = []): MemoryBackend {
  let count = 100;

  const find = (owner: Owner, key: string): StoredRecord | undefined => records.find((record) => record.owner === owner && record.key === key);
  const fail = <T>(code: StorageError["code"], message: string): Promise<T> => Promise.reject(new StorageError(code, message));
  const missing = <T>(owner: Owner, key: string): Promise<T> => fail("not_found", `No workflow ${owner}/${key} exists.`);
  const unsupported = <T>(): Promise<T> => fail("unsupported", "The tests of the plugin delete and share nothing.");
  const added = (name: string, board: string): StoredVersion => ({ version: String(++count), saved, name, board });

  const client: StorageClient = {
    capabilities: () =>
      Promise.resolve({ api: 1, saving: true, versioning: true, sharing: false, visibility: false, user_discovery: false, group_discovery: false }),
    user: () => Promise.resolve(user),
    listRecords: () =>
      Promise.resolve({
        records: records
          .map(({ owner, key, writable, versions: [latest] }) => ({
            owner,
            key,
            ...(latest?.name === undefined ? {} : { name: latest.name }),
            saved: latest?.saved ?? saved,
            writable,
          }))
          .sort((a, b) => Date.parse(b.saved) - Date.parse(a.saved)),
      }),
    recordVersions: ({ owner, key }) => {
      const record = find(owner, key);
      if (record === undefined) return missing(owner, key);
      return Promise.resolve({ versions: record.versions.map(({ version, saved: at }) => ({ version, saved: at })) });
    },
    readVersion: ({ owner, key, version }) => {
      const record = find(owner, key);
      const found = version === undefined ? record?.versions[0] : record?.versions.find((stored) => stored.version === version);
      if (found === undefined) return missing(owner, key);
      return Promise.resolve({ version: found.version, saved: found.saved, board: found.board });
    },
    suggestKey: ({ name }) => {
      const key = name.toLowerCase().replace(/[^a-z0-9_]+/g, "-").replace(/^-+|-+$/g, "") || "workflow";
      let free = key;
      for (let n = 2; find(user.owner, free) !== undefined; n++) free = `${key}-${String(n)}`;
      return Promise.resolve({ key: free });
    },
    createRecord: ({ key, name, board }) => {
      if (find(user.owner, key) !== undefined) return fail("key_taken", `You hold a workflow ${key} already.`);
      const version = added(name, board);
      records.push({ owner: user.owner, key, writable: true, versions: [version] });
      return Promise.resolve({ owner: user.owner, key, version: version.version, saved: version.saved });
    },
    addVersion: ({ owner, key, name, board }) => {
      const record = find(owner, key);
      if (record === undefined) return missing(owner, key);
      if (!record.writable) return fail("forbidden", `You may not save to ${owner}/${key}.`);
      const version = added(name, board);
      record.versions.unshift(version);
      return Promise.resolve({ version: version.version, saved: version.saved });
    },
    deleteVersion: unsupported,
    deleteRecord: unsupported,
    access: unsupported,
    setAccess: unsupported,
    share: unsupported,
    unshare: unsupported,
    findUsers: unsupported,
    findGroups: unsupported,
  };

  return { client, records };
}
