// The drafts in the browser's database, on an IndexedDB in memory: the store
// writes, reads and deletes each draft by its id, gives the ids of every app's
// drafts, lists the drafts of an app, the latest first, and deletes those that
// expired. It skips values of another
// shape, as a later version of the plugin may write them. It closes the
// database as another page deletes it, and opens it anew once the browser has
// closed the connection.

import { describe, expect, test } from "vitest";
import { forceCloseDatabase, IDBFactory } from "fake-indexeddb";
import { draftStore } from "./index.ts";
import type { Draft } from "./index.ts";

const APP = "/app/";

// When the plugin wrote a draft: on 1 December 2026, at the hour given.
function at(hour: number): string {
  return new Date(Date.UTC(2026, 11, 1, hour)).toISOString();
}

// A draft of the app, written at the hour given.
function draft(id: string, hour: number, given: Partial<Draft> = {}): Draft {
  return { id, app: APP, record: null, name: "Iris review", board: '{"name":"Iris review"}', written: at(hour), ...given };
}

function ids(drafts: readonly Draft[]): string[] {
  return drafts.map((each) => each.id);
}

// The result of the request, once it succeeds.
function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("The request failed."));
    };
  });
}

// Writes the values into the database as they are, as another version of the
// plugin may have written them, once the store has created the database.
async function writeRaw(factory: IDBFactory, ...values: object[]): Promise<void> {
  await draftStore(factory).list(APP);
  const db = await result(factory.open("blockr-storage", 1));
  const transaction = db.transaction("drafts", "readwrite");
  for (const value of values) transaction.objectStore("drafts").put(value);
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => {
      resolve();
    };
    transaction.onerror = () => {
      reject(transaction.error ?? new Error("The write failed."));
    };
  });
  db.close();
}

// The ids of every value in the database, whatever its shape.
async function keys(factory: IDBFactory): Promise<IDBValidKey[]> {
  const db = await result(factory.open("blockr-storage", 1));
  const found = await result(db.transaction("drafts").objectStore("drafts").getAllKeys());
  db.close();
  return found;
}

describe("the database of drafts", () => {
  test("writes, reads and deletes a draft by its id", async () => {
    const store = draftStore(new IDBFactory());
    const open = draft("open", 9, { record: { owner: "jane", key: "sales-review", version: "7", saved: at(8) } });

    await store.put(open);
    expect(await store.has("open")).toBe(true);
    expect(await store.get("open")).toEqual(open);

    await store.put({ ...open, board: '{"name":"Iris review, revised"}', written: at(10) });
    expect(await store.get("open")).toEqual({ ...open, board: '{"name":"Iris review, revised"}', written: at(10) });

    await store.remove("open");
    expect(await store.has("open")).toBe(false);
    expect(await store.get("open")).toBeUndefined();
  });

  test("gives the ids of every value in the database, those of other apps and of another shape included", async () => {
    const factory = new IDBFactory();
    await writeRaw(factory, draft("valid", 8), draft("other-app", 9, { app: "/other/" }), { id: "no-board", app: APP, record: null, name: "Iris review", written: at(9) });

    expect([...(await draftStore(factory).ids())].sort()).toEqual(["no-board", "other-app", "valid"]);
  });

  test("lists the drafts of the app, the latest first", async () => {
    const store = draftStore(new IDBFactory());
    await store.put(draft("early", 8));
    await store.put(draft("late", 10));
    await store.put(draft("other-app", 11, { app: "/other/" }));
    await store.put(draft("middle", 9));

    expect(ids(await store.list(APP))).toEqual(["late", "middle", "early"]);
    expect(ids(await store.list("/other/"))).toEqual(["other-app"]);
  });

  test("deletes the drafts of the app written before the time given, but those that keep holds", async () => {
    const store = draftStore(new IDBFactory());
    await store.put(draft("expired", 8));
    await store.put(draft("expired-but-kept", 7));
    await store.put(draft("expired-other-app", 6, { app: "/other/" }));
    await store.put(draft("on-time", 10));
    await store.put(draft("recent", 11));

    await store.expire(APP, at(10), (id) => id === "expired-but-kept");

    expect(ids(await store.list(APP))).toEqual(["recent", "on-time", "expired-but-kept"]);
    expect(ids(await store.list("/other/"))).toEqual(["expired-other-app"]);
  });

  test("skips values of another shape, as a later version of the plugin may write them, and leaves them in place", async () => {
    const factory = new IDBFactory();
    await writeRaw(
      factory,
      draft("valid", 8),
      { id: "no-board", app: APP, record: null, name: "Iris review", written: at(9) },
      draft("half-record", 7, { record: { owner: "jane", key: "sales-review" } as unknown as Draft["record"] }),
      { ...draft("numbered", 6), written: 6 },
    );
    const store = draftStore(factory);

    expect(ids(await store.list(APP))).toEqual(["valid"]);
    expect(await store.get("no-board")).toBeUndefined();
    expect(await store.has("no-board")).toBe(true);

    await store.expire(APP, at(12), () => false);

    expect((await keys(factory)).sort()).toEqual(["half-record", "no-board", "numbered"]);
  });

  test("closes the database as another page deletes it, and opens it anew as it next needs it", async () => {
    const factory = new IDBFactory();
    const store = draftStore(factory);
    await store.put(draft("before", 8));

    const deleting = factory.deleteDatabase("blockr-storage");
    let blocked = false;
    deleting.onblocked = () => {
      blocked = true;
    };
    await result(deleting);

    expect(blocked).toBe(false);
    expect(await store.list(APP)).toEqual([]);
    await store.put(draft("after", 9));
    expect(ids(await store.list(APP))).toEqual(["after"]);
  });

  test("opens the database anew once the browser has closed the connection, as when the user clears the site's data", async () => {
    const factory = new IDBFactory();
    const connections: IDBDatabase[] = [];
    const open = factory.open.bind(factory);
    factory.open = (name: string, version?: number) => {
      const request = open(name, version);
      request.addEventListener("success", () => {
        connections.push(request.result);
      });
      return request;
    };
    const store = draftStore(factory);
    await store.put(draft("before", 8));

    // The types of fake-indexeddb declare the class of connections, but the
    // function takes a connection.
    for (const connection of connections) forceCloseDatabase(connection as unknown as Parameters<typeof forceCloseDatabase>[0]);
    await store.put(draft("after", 9));

    expect(ids(await store.list(APP))).toEqual(["after", "before"]);
    expect(connections).toHaveLength(2);
  });

  test("rejects every call if the page has no IndexedDB", async () => {
    const store = draftStore(undefined);

    await expect(store.put(draft("any", 8))).rejects.toThrow("This page has no IndexedDB, where the plugin keeps drafts.");
    await expect(store.list(APP)).rejects.toThrow("This page has no IndexedDB, where the plugin keeps drafts.");
  });
});

