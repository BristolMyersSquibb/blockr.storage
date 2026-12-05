// The drafts of unsaved work, which Record storage keeps in the browser's own
// storage, as Drafts in the browser has them
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.4#where-drafts-live).
// They live in IndexedDB, in the database blockr-storage, whose object store
// drafts holds each draft under its id, with an index on when it was written.
// The browser keeps one such database for each origin, so the drafts of every
// app on a server share it, and each draft names its app.

import type { Key, Owner, Time, Version } from "../client/index.ts";

/**
 * The record that was open as the plugin wrote a draft: its owner, its key,
 * the version that was open and when that version was saved.
 */
export interface DraftRecord {
  readonly owner: Owner;
  readonly key: Key;
  readonly version: Version;
  readonly saved: Time;
}

/** A draft of unsaved work, as the database holds it. */
export interface Draft {
  /** The id that the page minted as the board opened, which is the draft's only key. */
  readonly id: string;
  /** The path of the page's URL, so that two apps on one server keep their drafts apart. */
  readonly app: string;
  /** The record that was open, or null for a board that no record holds. */
  readonly record: DraftRecord | null;
  /** The board's name. */
  readonly name: string;
  /** The board's text, as `core.store.save()` wrote it. */
  readonly board: string;
  /** When the plugin wrote the draft, in ISO 8601. */
  readonly written: string;
}

/**
 * A new id for a draft: a version 4 UUID, which core draws in the same way
 * from 16 random bytes, of which the seventh holds the version and the ninth
 * the variant, in hex, grouped as 8-4-4-4-12. The bytes come from
 * `crypto.getRandomValues()`, since `crypto.randomUUID()` exists only in a
 * secure context.
 */
export function mintDraftId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const text = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [text.slice(0, 8), text.slice(8, 12), text.slice(12, 16), text.slice(16, 20), text.slice(20)].join("-");
}

/** The drafts in the browser's database. */
export interface DraftStore {
  /** Writes the draft, in the place of the one of its id. */
  put(draft: Draft): Promise<void>;
  /** Whether the database holds a draft of the id. */
  has(id: string): Promise<boolean>;
  /** The draft of the id, or undefined where the database holds none. */
  get(id: string): Promise<Draft | undefined>;
  /** Deletes the draft of the id, if the database holds one. */
  remove(id: string): Promise<void>;
  /** The drafts of the app, the latest first. */
  list(app: string): Promise<Draft[]>;
  /**
   * Deletes the drafts of the app that were written before the time given, in
   * ISO 8601, but for those whose id `keep` holds.
   */
  expire(app: string, before: string, keep: (id: string) => boolean): Promise<void>;
}

const DATABASE = "blockr-storage";
const DRAFTS = "drafts";
const WRITTEN = "written";

/**
 * The drafts in the database of the IndexedDB given, which the store opens as
 * it first needs it. Without IndexedDB, as in a browser that offers a page
 * none, every call rejects.
 */
export function draftStore(factory: IDBFactory | undefined): DraftStore {
  let opened: Promise<IDBDatabase> | undefined;
  const database = (): Promise<IDBDatabase> => {
    opened ??= openDatabase(factory).then(
      (db) => {
        // Another page that opens a later version of the database waits until
        // this one closes it, so the store closes it, and opens it again as it
        // next needs it.
        db.onversionchange = () => {
          db.close();
          opened = undefined;
        };
        // The browser closes the connection itself when the user clears the
        // site's data, or when it evicts the site's storage. The store then
        // opens the database again as it next needs it, since every call on
        // the closed connection would throw.
        db.onclose = () => {
          opened = undefined;
        };
        return db;
      },
      (error: unknown) => {
        opened = undefined;
        throw error;
      },
    );
    return opened;
  };

  return {
    async put(draft) {
      const db = await database();
      await done(db, "readwrite", (drafts) => drafts.put(draft));
    },
    async has(id) {
      const db = await database();
      return (await done(db, "readonly", (drafts) => drafts.getKey(id))) !== undefined;
    },
    async get(id) {
      const db = await database();
      return draftOf(await done(db, "readonly", (drafts) => drafts.get(id)));
    },
    async remove(id) {
      const db = await database();
      await done(db, "readwrite", (drafts) => drafts.delete(id));
    },
    async list(app) {
      const db = await database();
      const found: Draft[] = [];
      await each(db, "readonly", "prev", (cursor) => {
        const draft = draftOf(cursor.value);
        if (draft?.app === app) found.push(draft);
        return true;
      });
      return found;
    },
    async expire(app, before, keep) {
      const db = await database();
      await each(db, "readwrite", "next", (cursor) => {
        const draft = draftOf(cursor.value);
        if (draft === undefined) return true;
        if (draft.written >= before) return false;
        if (draft.app === app && !keep(draft.id)) cursor.delete();
        return true;
      });
    },
  };
}

// Opens the database, and creates its object store of drafts with the index on
// `written` where the database is new.
function openDatabase(factory: IDBFactory | undefined): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (factory === undefined) {
      reject(new Error("The browser gives this page no IndexedDB, where the plugin keeps drafts."));
      return;
    }
    const request = factory.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(DRAFTS, { keyPath: "id" }).createIndex(WRITTEN, WRITTEN);
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("The browser did not open the database of drafts."));
    };
  });
}

// Makes the request on the object store of drafts in a transaction of its own,
// and resolves with its result once the transaction has completed, so that a
// write has landed.
function done<T>(db: IDBDatabase, mode: IDBTransactionMode, make: (drafts: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(DRAFTS, mode);
    const request = make(transaction.objectStore(DRAFTS));
    transaction.oncomplete = () => {
      resolve(request.result);
    };
    transaction.onerror = () => {
      reject(transaction.error ?? request.error ?? new Error("The browser refused the call to the database of drafts."));
    };
    transaction.onabort = () => {
      reject(transaction.error ?? new Error("The browser aborted the call to the database of drafts."));
    };
  });
}

// Walks the drafts in the order of `written`, the latest first for "prev", and
// calls `visit` with each, until it returns false. It resolves once the
// transaction has completed.
function each(db: IDBDatabase, mode: IDBTransactionMode, direction: IDBCursorDirection, visit: (cursor: IDBCursorWithValue) => boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(DRAFTS, mode);
    const request = transaction.objectStore(DRAFTS).index(WRITTEN).openCursor(null, direction);
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor !== null && visit(cursor)) cursor.continue();
    };
    transaction.oncomplete = () => {
      resolve();
    };
    transaction.onerror = () => {
      reject(transaction.error ?? request.error ?? new Error("The browser refused the call to the database of drafts."));
    };
    transaction.onabort = () => {
      reject(transaction.error ?? new Error("The browser aborted the call to the database of drafts."));
    };
  });
}

// The draft that a value of the database holds, or undefined where it holds
// none, as where a later version of the plugin wrote another shape.
function draftOf(value: unknown): Draft | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { id, app, record, name, board, written } = value as Record<string, unknown>;
  if (typeof id !== "string" || typeof app !== "string" || typeof name !== "string" || typeof board !== "string" || typeof written !== "string") {
    return undefined;
  }
  if (record !== null && !isRecord(record)) return undefined;
  return { id, app, record, name, board, written };
}

function isRecord(value: unknown): value is DraftRecord {
  if (typeof value !== "object" || value === null) return false;
  const { owner, key, version, saved } = value as Record<string, unknown>;
  return typeof owner === "string" && typeof key === "string" && typeof version === "string" && typeof saved === "string";
}
