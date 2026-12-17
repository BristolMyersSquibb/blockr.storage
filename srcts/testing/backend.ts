// A backend in memory, which speaks the storage API as the client of the
// storage API gives it, for the tests of the plugin. It keeps its records and
// versions in plain arrays, which a test reads and changes, and makes a key
// from a name as R does
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1#serving-the-api-from-r).
// A test replaces one of its methods to make an operation fail.

import { StorageError } from "../client/index.ts";
import type { Access, AccessReply, CapabilitiesReply, Empty, FindGroupsReply, FindUsersReply, Owner, StorageClient, Time, UserReply } from "../client/index.ts";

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

/**
 * A user or a group that a record is shared with, as `access` gives it, which
 * the backend keeps as it is.
 */
export type StoredShare = AccessReply["shares"][number];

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
  /** Who may open it, `acl` unless given. */
  access?: Access;
  /** The users and groups that it is shared with, none unless given. */
  shares?: StoredShare[];
}

/** What `memoryBackend()` makes. */
export interface MemoryBackend {
  /** The client of the storage API, which reaches the backend alone. */
  readonly client: StorageClient;
  /** The records that the backend keeps, which a test reads and changes. */
  readonly records: StoredRecord[];
}

/**
 * The users that the backend knows, which `find_users` searches: two whose
 * names start alike, one without a username, and one whose name is their
 * username, as Connect names a user who has no first or last name.
 */
export const KNOWN_USERS: FindUsersReply["users"] = [
  { principal: "user-john", name: "John Smith", username: "john" },
  { principal: "user-johanna", name: "Johanna Berg", username: "jberg" },
  { principal: "user-mary", name: "Mary Major" },
  { principal: "user-mmajor", name: "mmajor", username: "mmajor" },
];

/** The groups that the backend knows, which `find_groups` searches. */
export const KNOWN_GROUPS: FindGroupsReply["groups"] = [
  { principal: "group-journal", name: "Journal club" },
  { principal: "group-analysts", name: "Analysts" },
];

/**
 * A backend in memory for the user given, whose capabilities give saving and
 * versioning unless `capabilities` says otherwise, and which stamps each
 * version that it adds with the time given.
 * It deletes only the user's own records and their versions, and no record's
 * latest version, as the storage API has it.
 * It shares only the user's own records, with the users and the groups that
 * it knows, `KNOWN_USERS` and `KNOWN_GROUPS`, and gives each share of a user
 * with the user's username.
 * An operation of sharing that its capabilities do not give fails with
 * `unsupported`.
 */
export function memoryBackend(
  user: UserReply,
  saved: Time,
  records: StoredRecord[] = [],
  capabilities: Partial<CapabilitiesReply> = {},
): MemoryBackend {
  let count = 100;
  const given: CapabilitiesReply = {
    api: 1,
    saving: true,
    versioning: true,
    sharing: false,
    visibility: false,
    user_discovery: false,
    group_discovery: false,
    ...capabilities,
  };

  const find = (owner: Owner, key: string): StoredRecord | undefined => records.find((record) => record.owner === owner && record.key === key);
  const fail = <T>(code: StorageError["code"], message: string): Promise<T> => Promise.reject(new StorageError(code, message));
  const missing = <T>(owner: Owner, key: string): Promise<T> => fail("not_found", `No workflow ${owner}/${key} exists.`);
  const unsupported = <T>(operation: string): Promise<T> => fail("unsupported", `The backend in memory does not give ${operation}.`);
  const added = (name: string, board: string): StoredVersion => ({ version: String(++count), saved, name, board });
  // Whether the name starts with the query, ignoring the case of letters.
  const startsWith = (name: string, query: string): boolean => name.toLowerCase().startsWith(query.toLowerCase());

  // Changes who may open the user's own record, through `apply`, or refuses
  // as the storage API has it.
  const changeOwn = (owner: Owner, key: string, apply: (record: StoredRecord) => Promise<Empty>): Promise<Empty> => {
    const record = find(owner, key);
    if (record === undefined) return missing(owner, key);
    if (owner !== user.owner) return fail("forbidden", `You may not share ${owner}/${key}.`);
    return apply(record);
  };

  const client: StorageClient = {
    capabilities: () => Promise.resolve(given),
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
    deleteVersion: ({ owner, key, version }) => {
      const record = find(owner, key);
      if (record === undefined) return missing(owner, key);
      if (owner !== user.owner) return fail("forbidden", `You may not delete ${owner}/${key}.`);
      const at = record.versions.findIndex((stored) => stored.version === version);
      if (at === -1) return fail("not_found", `No version ${version} of ${owner}/${key} exists.`);
      if (at === 0) return fail("invalid", `The latest version of ${owner}/${key} cannot be deleted.`);
      record.versions.splice(at, 1);
      return Promise.resolve({});
    },
    deleteRecord: ({ owner, key }) => {
      const record = find(owner, key);
      if (record === undefined) return missing(owner, key);
      if (owner !== user.owner) return fail("forbidden", `You may not delete ${owner}/${key}.`);
      records.splice(records.indexOf(record), 1);
      return Promise.resolve({});
    },
    access: ({ owner, key }) => {
      if (!given.visibility) return unsupported("access");
      const record = find(owner, key);
      if (record === undefined) return missing(owner, key);
      return Promise.resolve({ access: record.access ?? "acl", shares: (record.shares ?? []).map((share) => ({ ...share })) });
    },
    setAccess: ({ owner, key, access }) => {
      if (!given.visibility) return unsupported("set_access");
      return changeOwn(owner, key, (record) => {
        record.access = access;
        return Promise.resolve({});
      });
    },
    share: ({ owner, key, principal, group, writable }) => {
      if (!given.sharing) return unsupported("share");
      return changeOwn(owner, key, (record) => {
        const known: { readonly name: string; readonly username?: string } | undefined = (group ? KNOWN_GROUPS : KNOWN_USERS).find((found) => found.principal === principal);
        if (known === undefined) return fail("not_found", `No ${group ? "group" : "user"} ${principal} exists.`);
        const shares = (record.shares ??= []);
        const held = shares.find((share) => share.principal === principal);
        if (held === undefined) shares.push({ principal, name: known.name, ...(known.username === undefined ? {} : { username: known.username }), group, writable });
        else held.writable = writable;
        return Promise.resolve({});
      });
    },
    unshare: ({ owner, key, principal }) => {
      if (!given.sharing) return unsupported("unshare");
      return changeOwn(owner, key, (record) => {
        const shares = record.shares ?? [];
        const at = shares.findIndex((share) => share.principal === principal);
        if (at === -1) return fail("not_found", `The workflow ${owner}/${key} is not shared with ${principal}.`);
        shares.splice(at, 1);
        return Promise.resolve({});
      });
    },
    findUsers: ({ query }) => {
      if (!given.user_discovery) return unsupported("find_users");
      return Promise.resolve({ users: KNOWN_USERS.filter((found) => startsWith(found.name, query)) });
    },
    findGroups: ({ query }) => {
      if (!given.group_discovery) return unsupported("find_groups");
      return Promise.resolve({ groups: KNOWN_GROUPS.filter((found) => startsWith(found.name, query)) });
    },
  };

  return { client, records };
}
