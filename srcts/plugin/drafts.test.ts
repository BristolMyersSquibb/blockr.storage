// Drafts of unsaved work through Record storage, on blockr.core's CoreApi for
// tests, with an IndexedDB in memory and a stand-in for the Web Locks API
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.4).
// The plugin reads its blockr options through core.blockrOption().
// It records the number of the undo list's last step as the board opens and
// as a save lands.
// It writes the board's draft as it checks the board: after a change, as the
// page hides, and before it opens another board.
// It deletes the draft once the board holds no unsaved work.
// The drafts button counts the drafts that wait, and the drafts dialog
// restores and discards them.
// The dialog is a stand-in that the test drives.
// The page's URL is that of the app at /app/, whose user is jane. The backend
// keeps jane's sales-review, saved 5 minutes ago, and john's q3-cohorts, saved
// an hour ago, which jane may open but not save to.

import { afterEach, describe, expect, test, vi } from "vitest";
import type { CoreApi, Json, Notification, Raised } from "@blockr/core";
import { expectedErrors, expectedWarnings } from "@blockr/ui/stubs";
import { IDBFactory, IDBIndex, IDBObjectStore } from "fake-indexeddb";
import type { AddVersionReply } from "../client/index.ts";
import { draftStore } from "../drafts/index.ts";
import type { Draft } from "../drafts/index.ts";
import { before, boardText, deferred, NOW, ownNotifications, seededRandom, standInLocks, started, stopAll } from "../testing/index.ts";
import type { DraftsDialog, Started, StoredRecord } from "../testing/index.ts";
import { drafting, readSettings } from "./drafting.ts";

afterEach(() => {
  stopAll();
  Reflect.deleteProperty(document, "visibilityState");
  vi.restoreAllMocks();
});

// The path of the app's page, which a draft holds as its app.
const APP = "/app/";

// The records that the backend keeps as each test starts.
function seeded(): StoredRecord[] {
  return [
    { owner: "jane", key: "sales-review", writable: true, versions: [{ version: "7", saved: before(300), name: "Sales review", board: boardText("Sales review") }] },
    { owner: "john", key: "q3-cohorts", writable: false, versions: [{ version: "3", saved: before(3600), name: "Q3 cohorts", board: boardText("Q3 cohorts") }] },
  ];
}

// A draft of another page, of the app, written as NOW, unless given otherwise.
function draft(given: Partial<Draft> & Pick<Draft, "id">): Draft {
  return { app: APP, record: null, name: "Iris review", board: boardText("Iris review, drafted"), written: NOW.toISOString(), ...given };
}

// Writes the drafts into the IndexedDB, as other pages wrote them.
async function seed(db: IDBFactory, ...drafts: Draft[]): Promise<void> {
  const store = draftStore(db);
  for (const each of drafts) await store.put(each);
}

// The drafts of the app that the page's IndexedDB holds, the latest first.
function stored(s: Started, app = APP): Promise<Draft[]> {
  return draftStore(s.indexedDB).list(app);
}

// Hides the page, or shows it, as the browser says through
// visibilitychange, and waits for the check that it starts.
async function visibility(s: Started, state: "hidden" | "visible"): Promise<void> {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
  await s.settle();
}

// Hides the page and shows it again, so that the plugin checks the board.
async function checked(s: Started): Promise<void> {
  await visibility(s, "hidden");
  await visibility(s, "visible");
}

// The id of the warning that the drafts button may be out of date, if it
// holds.
function readWarning(of: Started): string | undefined {
  return of.stub.core.notifications.get().find((n: Notification) => n.source.kind === "module" && n.source.code === "drafts_read_failed")?.id;
}

function status(s: Started): string {
  const shown = s.control("status");
  return shown.kind === "status" ? shown.text : "";
}

// Opens the drafts dialog through the drafts button, and gives the stand-in.
async function dialog(s: Started): Promise<DraftsDialog> {
  const opened = s.draftsDialogs.opened.length;
  void s.run("drafts");
  await vi.waitUntil(() => s.draftsDialogs.opened.length > opened, { interval: 10 });
  return s.draftsDialogs.last();
}

// Has the browser throw the error at each call of the method of the
// prototype while `now` says so, until the test ends.
function failing<T extends object>(prototype: T, method: keyof T & string, error: DOMException, now: () => boolean = () => true): void {
  const works = prototype[method] as (...args: unknown[]) => unknown;
  vi.spyOn(prototype, method as never).mockImplementation(function (this: unknown, ...args: unknown[]) {
    if (now()) throw error;
    return works.apply(this, args);
  } as never);
}

function boardName(s: Started): string {
  return s.stub.core.store.board().name;
}

describe("the blockr options", () => {
  const read = (values: Readonly<Record<string, Json>>) => readSettings({ blockrOption: (name) => Promise.resolve(values[name]) });

  test("read storage_drafts as TRUE, FALSE or seconds, and storage_draft_ttl as days, from values or the strings of environment variables", async () => {
    await expect(read({})).resolves.toEqual({ seconds: 5, ttl: 7 });
    await expect(read({ storage_drafts: true, storage_draft_ttl: 2 })).resolves.toEqual({ seconds: 5, ttl: 2 });
    await expect(read({ storage_drafts: false })).resolves.toEqual({ seconds: false, ttl: 7 });
    await expect(read({ storage_drafts: 0 })).resolves.toEqual({ seconds: 0, ttl: 7 });
    await expect(read({ storage_drafts: 1.5, storage_draft_ttl: 0.5 })).resolves.toEqual({ seconds: 1.5, ttl: 0.5 });
    await expect(read({ storage_drafts: "TRUE", storage_draft_ttl: "30" })).resolves.toEqual({ seconds: 5, ttl: 30 });
    await expect(read({ storage_drafts: "F" })).resolves.toEqual({ seconds: false, ttl: 7 });
    await expect(read({ storage_drafts: " 10 " })).resolves.toEqual({ seconds: 10, ttl: 7 });
  });

  test("refuse a value that they do not take, naming it as R sent it", async () => {
    await expect(read({ storage_drafts: -1 })).rejects.toThrow("The blockr option storage_drafts is -1, but it takes TRUE, FALSE or a finite number of seconds of 0 or more.");
    await expect(read({ storage_drafts: "often" })).rejects.toThrow('storage_drafts is "often"');
    await expect(read({ storage_drafts: null })).rejects.toThrow("The blockr option storage_drafts is NA, NaN or infinite, but it takes TRUE, FALSE or a finite number of seconds of 0 or more.");
    await expect(read({ storage_draft_ttl: 0 })).rejects.toThrow("The blockr option storage_draft_ttl is 0, but it takes a finite number of days above 0.");
    await expect(read({ storage_draft_ttl: null })).rejects.toThrow("The blockr option storage_draft_ttl is NA, NaN or infinite, but it takes a finite number of days above 0.");
    await expect(read({ storage_draft_ttl: "Inf" })).rejects.toThrow('The blockr option storage_draft_ttl is "Inf", but it takes a finite number of days above 0.');
  });

  test("come through core.blockrOption(), so that drafts work if the request backend fails", async () => {
    const warned = expectedWarnings(/The request backend failed/);
    const s = await started({
      records: seeded(),
      backend: () => {
        throw new Error("Connect associates no Visitor API Key integration with the app.");
      },
    });
    expect(warned).toHaveLength(1);

    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);

    expect((await stored(s)).map((each) => each.name)).toEqual(["Iris review, revised"]);
    expect(status(s)).toBe("Saved as draft");
  });

  test("with storage_drafts FALSE, the plugin does not write drafts, leaves out the drafts button and stops following the board", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "waiting" }));
    const s = await started({ records: seeded(), indexedDB: db, blockrOptions: { storage_drafts: false } });
    const saves = vi.spyOn(s.stub.core.store, "save");

    s.stub.core.store.apply({ name: "Laid out" }, "user", { undo: false });
    await s.settle();
    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);

    expect((await stored(s)).map((each) => each.id)).toEqual(["waiting"]);
    expect(s.has("drafts")).toBe(false);
    expect(status(s)).toBe("Not saved");
    expect(saves).not.toHaveBeenCalled();
  });

  test("a value that the plugin does not take raises an error, and the plugin does not write drafts and stops following the board", async () => {
    const s = await started({ records: seeded(), blockrOptions: { storage_drafts: "often" } });
    const saves = vi.spyOn(s.stub.core.store, "save");

    s.stub.core.store.apply({ name: "Laid out" }, "user", { undo: false });
    await s.settle();
    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);

    expect(await stored(s)).toEqual([]);
    expect(saves).not.toHaveBeenCalled();
    expect(ownNotifications(s)).toEqual([
      { kind: "module", code: "blockr_option_invalid", message: 'The blockr option storage_drafts is "often", but it takes TRUE, FALSE or a finite number of seconds of 0 or more.', severity: "error" },
    ]);
    expect(s.stub.logged.filter((line) => line.level === "error" && line.package === "blockr.storage")).toEqual([]);
  });

  test("if R did not send them, the plugin raises the error with why, logs the failure at error, and reads them again as the next board opens", async () => {
    const failure = new Error('R sent no values of the blockr options "storage_drafts", "storage_draft_ttl": The connection closed.');
    let reads = 0;
    const errors: unknown[] = [];
    const core = {
      lock: { load: false },
      blockrOption: () => {
        reads += 1;
        return Promise.reject(failure);
      },
      log: () => ({
        error: (error: unknown) => {
          errors.push(error);
        },
      }),
      store: { lastUndoStep: () => 0, subscribe: () => () => undefined },
    } as unknown as CoreApi;
    const raised: (Raised | undefined)[] = [];
    const drafts = drafting({
      page: () => window,
      now: () => NOW,
      record: () => null,
      emit: () => undefined,
      notify: (why) => {
        raised.push(why);
      },
    });

    drafts.start(core, new AbortController().signal, false);
    await vi.waitUntil(() => raised.length === 1, { interval: 10 });

    expect(raised).toEqual([{ severity: "error", code: "blockr_option_invalid", message: failure.message }]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ message: "The plugin did not read its blockr options, so it does not write drafts.", cause: failure });

    drafts.start(core, new AbortController().signal, false);
    await vi.waitUntil(() => raised.length === 2, { interval: 10 });

    expect(reads).toBe(4);
    expect(errors).toHaveLength(2);
  });
});

describe("writing a draft", () => {
  test("does not write a draft of a board that nobody changed, when the page hides and shows", async () => {
    const s = await started({ records: seeded() });

    await checked(s);

    expect(await stored(s)).toEqual([]);
    expect(status(s)).toBe("Not saved");
  });

  test("writes the board's text with the app, the open record, the board's name and when, and the save status says so", async () => {
    const s = await started({ records: seeded() });
    await s.run("workflows", "open-1");
    await s.settle();

    s.stub.core.store.apply({ name: "Sales review, revised" });
    await checked(s);

    const [written, ...rest] = await stored(s);
    expect(rest).toEqual([]);
    expect(written).toEqual({
      id: expect.any(String) as unknown,
      app: APP,
      record: { owner: "jane", key: "sales-review", version: "7", saved: before(300) },
      name: "Sales review, revised",
      board: s.stub.core.store.save(),
      written: NOW.toISOString(),
    });
    expect(status(s)).toBe("Saved as draft");
  });

  test("gives null as the record of a board that no record holds, and keeps apart the drafts of two apps", async () => {
    const db = new IDBFactory();
    const s = await started({ records: seeded(), indexedDB: db });
    const other = await started({ records: seeded(), indexedDB: db, url: "https://example.com/other/" });

    s.stub.core.store.apply({ name: "Iris review, revised" });
    other.stub.core.store.apply({ name: "Iris review, elsewhere" });
    await checked(s);

    expect((await stored(s)).map((each) => [each.record, each.name])).toEqual([[null, "Iris review, revised"]]);
    expect((await stored(s, "/other/")).map((each) => each.name)).toEqual(["Iris review, elsewhere"]);
  });

  test.each([
    ["uuid", /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/],
    ["letters_12", /^[a-z]{12}$/],
  ])("mints the draft's id through core.mintId(), in the shape that the blockr option rand_id names, as %s", async (shape, pattern) => {
    const s = await started({ records: seeded(), blockrOptions: { rand_id: shape } });

    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);

    expect((await stored(s)).map((each) => each.id)).toEqual([expect.stringMatching(pattern)]);
  });

  test("mints an id that no draft in the browser holds and whose lock no page holds, and holds the lock from the first write", async () => {
    const db = new IDBFactory();
    const locks = standInLocks();
    const s = await started({ records: seeded(), indexedDB: db, locks });
    // Every draw of core.mintId() now gives the same id, so that core.mintId()
    // goes on to that id with a number, as `_2`.
    vi.spyOn(Math, "random").mockReturnValue(0);
    const first = s.stub.core.mintId(() => false);
    await seed(db, draft({ id: first, app: "/other/" }));
    void locks.request(`blockr-storage-draft:${first}_2`, () => new Promise(() => undefined));
    expect(locks.names()).toEqual([`blockr-storage-draft:${first}_2`]);

    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);

    expect((await stored(s)).map((each) => each.id)).toEqual([`${first}_3`]);
    expect((await stored(s, "/other/")).map((each) => each.id)).toEqual([first]);
    expect(locks.names()).toEqual([`blockr-storage-draft:${first}_2`, `blockr-storage-draft:${first}_3`]);
  });

  test("checks the board once the seconds of storage_drafts have run from the first change, which later changes do not restart", async () => {
    const s = await started({ records: seeded(), blockrOptions: { storage_drafts: 1 } });

    s.stub.core.store.apply({ name: "First" });
    await new Promise((resolve) => setTimeout(resolve, 600));
    s.stub.core.store.apply({ name: "Second" });
    expect(await stored(s)).toEqual([]);

    await new Promise((resolve) => setTimeout(resolve, 700));

    expect((await stored(s)).map((each) => each.name)).toEqual(["Second"]);
  });

  test("with storage_drafts 0, checks the board once the task that took the steps has ended", async () => {
    const s = await started({ records: seeded(), blockrOptions: { storage_drafts: 0 } });
    const saves = vi.spyOn(s.stub.core.store, "save");

    s.stub.core.store.apply({ name: "First" });
    s.stub.core.store.apply({ name: "Second" });
    await vi.waitUntil(async () => (await stored(s)).length === 1, { interval: 10 });

    expect((await stored(s)).map((each) => each.name)).toEqual(["Second"]);
    expect(saves).toHaveBeenCalledTimes(1);
  });

  test("does not write the draft again if it holds the board's text, but does if another page deleted it", async () => {
    const s = await started({ records: seeded() });
    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);
    const [written] = await stored(s);
    const puts = vi.spyOn(IDBObjectStore.prototype, "put");

    await checked(s);
    expect(puts).not.toHaveBeenCalled();

    await draftStore(s.indexedDB).remove(written?.id ?? "");
    await visibility(s, "visible");

    expect(await stored(s)).toEqual([written]);
  });

  test("deletes the draft once the board is back where it opened, as after an undo, and the status says so", async () => {
    const s = await started({ records: seeded() });
    await s.run("workflows", "open-1");
    await s.settle();
    s.stub.core.store.apply({ name: "Sales review, revised" });
    await checked(s);
    expect(await stored(s)).toHaveLength(1);

    s.stub.core.store.undo();
    await checked(s);

    expect(await stored(s)).toEqual([]);
    expect(status(s)).toBe("5 mins ago");
  });

  test("deletes the draft if the board holds no block", async () => {
    const s = await started({ records: seeded() });
    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);
    expect(await stored(s)).toHaveLength(1);

    const board = s.stub.core.store.board();
    s.stub.core.store.apply({ stacks: { rm: Object.keys(board.stacks) }, links: { rm: Object.keys(board.links) }, blocks: { rm: Object.keys(board.blocks) } });
    await checked(s);

    expect(await stored(s)).toEqual([]);
    expect(status(s)).toBe("Not saved");
  });

  test("deletes the draft once a save lands, and the status says again how long ago the version was saved", async () => {
    const s = await started({ records: seeded() });
    await s.run("workflows", "open-1");
    await s.settle();
    s.stub.core.store.apply({ name: "Sales review, revised" });
    await checked(s);
    expect(await stored(s)).toHaveLength(1);

    await s.run("save-menu", "save");
    await s.settle();

    expect(await stored(s)).toEqual([]);
    expect(status(s)).toBe("Just now");
  });

  test("deletes the draft once Save finds no changes, after the user changed the board back by hand", async () => {
    const s = await started({ records: seeded() });
    await s.run("workflows", "open-1");
    await s.settle();
    s.stub.core.store.apply({ name: "Sales review, revised" });
    s.stub.core.store.apply({ name: "Sales review" });
    await checked(s);
    expect(await stored(s)).toHaveLength(1);

    await s.run("save-menu", "save");
    await s.settle();

    expect(ownNotifications(s)).toEqual([{ kind: "module", code: "no_changes", message: "No changes to save", severity: "message" }]);
    expect(await stored(s)).toEqual([]);
    expect(status(s)).toBe("5 mins ago");
  });

  test("keeps in a draft what changed while the save ran", async () => {
    const adding = deferred<AddVersionReply>();
    const s = await started({ records: seeded(), client: (backend) => ({ ...backend.client, addVersion: () => adding.promise }) });
    await s.run("workflows", "open-1");
    await s.settle();
    s.stub.core.store.apply({ name: "Saved" });

    const saving = s.run("save-menu", "save");
    s.stub.core.store.apply({ name: "Changed while saving" });
    adding.resolve({ version: "8", saved: NOW.toISOString() });
    await saving;
    await vi.waitUntil(async () => (await stored(s)).length === 1, { interval: 10 });

    expect((await stored(s)).map((each) => each.name)).toEqual(["Changed while saving"]);
    expect(status(s)).toBe("Saved as draft");
  });

  test("checks the board before it opens another, and leaves that draft in place for the drafts button", async () => {
    const s = await started({ records: seeded() });
    s.stub.core.store.apply({ name: "Iris review, revised" });

    await s.run("workflows", "open-1");
    await s.settle();

    expect(boardName(s)).toBe("Sales review");
    expect((await stored(s)).map((each) => each.name)).toEqual(["Iris review, revised"]);
    expect(s.control("drafts")).toMatchObject({ label: "1 draft" });
    expect(status(s)).toBe("5 mins ago");
  });

  test("says Autosave failed if a write fails, with why as its tooltip, as when the page has no IndexedDB", async () => {
    expectedErrors(/The plugin did not/);
    const s = await started({ records: seeded(), indexedDB: null });

    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);

    expect(s.control("status")).toEqual({ kind: "status", id: "status", text: "Autosave failed", tooltip: "The browser does not let this page store drafts." });
    expect(s.has("drafts")).toBe(false);
    expect(ownNotifications(s)).toEqual([{ kind: "module", code: "drafts_read_failed", message: "The browser does not let this page store drafts.", severity: "warning" }]);
    const written = s.stub.logged.find((line) => line.level === "error" && line.message === "The plugin did not write the board's draft.");
    expect(written?.attributes).toEqual({});
    expect(written?.error?.cause).toEqual(new Error("This page has no IndexedDB, where the plugin keeps drafts."));
  });

  test.each([
    ["the browser's storage is full", new DOMException("The quota has been exceeded.", "QuotaExceededError"), "The browser's storage for this site is full."],
    ["the browser fails otherwise", new DOMException("Internal error.", "UnknownError"), "The browser did not write the board's draft."],
  ])("says why a write failed as the tooltip of Autosave failed, as when %s", async (_, error, why) => {
    expectedErrors(/The plugin did not write the board's draft/);
    const s = await started({ records: seeded() });
    failing(IDBObjectStore.prototype, "put", error);

    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);

    expect(s.control("status")).toEqual({ kind: "status", id: "status", text: "Autosave failed", tooltip: why });
  });

  test("deletes the draft when it next checks the board, if the browser did not delete it before", async () => {
    const errors = expectedErrors(/The plugin did not delete the board's draft/);
    const s = await started({ records: seeded() });
    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);
    expect(await stored(s)).toHaveLength(1);

    failing(IDBObjectStore.prototype, "delete", new DOMException("Internal error.", "UnknownError"));
    s.stub.core.store.undo();
    await checked(s);
    expect(await stored(s)).toHaveLength(1);
    expect(errors).toHaveLength(2);

    vi.restoreAllMocks();
    await checked(s);
    expect(await stored(s)).toEqual([]);
  });

  test("opens the next board within 2 seconds if the browser's IndexedDB hangs, and the status says that the write failed", async () => {
    const warned = expectedWarnings(/within 2 seconds/);
    const hangs = { open: () => ({}) } as unknown as IDBFactory;
    const s = await started({ records: seeded(), indexedDB: hangs });
    s.stub.core.store.apply({ name: "Iris review, revised" });

    await s.run("workflows", "open-1");
    await s.settle();

    expect(boardName(s)).toBe("Sales review");
    expect(s.control("status")).toEqual({
      kind: "status",
      id: "status",
      text: "Autosave failed",
      tooltip: "The browser did not write the draft of the previous board within 2 seconds.",
    });
    expect(warned).toHaveLength(1);
  }, 10_000);

  test("if the store refuses the next board after the wait, the board that stays says that the browser did not write its draft within 2 seconds", async () => {
    const warned = expectedWarnings(/within 2 seconds/);
    const hangs = { open: () => ({}) } as unknown as IDBFactory;
    const records = seeded();
    records.push({ owner: "jane", key: "broken", writable: true, versions: [{ version: "1", saved: before(60), board: "{}" }] });
    const s = await started({ records, indexedDB: hangs });
    s.stub.core.store.apply({ name: "Iris review, revised" });

    await s.run("workflows", "open-1");
    await s.settle();

    expect(boardName(s)).toBe("Iris review, revised");
    expect(s.control("status")).toEqual({ kind: "status", id: "status", text: "Autosave failed", tooltip: "The browser did not write the board's draft within 2 seconds." });
    expect(warned).toHaveLength(1);
  }, 10_000);

  test("if the write before an opening fails, the next board says that the browser did not write the draft of the previous board, until the plugin checks that board", async () => {
    expectedErrors(/The plugin did not write the board's draft/);
    const s = await started({ records: seeded() });
    failing(IDBObjectStore.prototype, "put", new DOMException("Internal error.", "UnknownError"));
    s.stub.core.store.apply({ name: "Iris review, revised" });

    await s.run("workflows", "open-1");
    await s.settle();

    expect(boardName(s)).toBe("Sales review");
    expect(s.control("status")).toEqual({ kind: "status", id: "status", text: "Autosave failed", tooltip: "The browser did not write the draft of the previous board." });

    await checked(s);
    expect(status(s)).toBe("5 mins ago");
  });

  test("writes the draft again, and logs why, if the browser does not say whether it still holds the draft", async () => {
    expectedErrors(/did not read whether the browser still holds/);
    const s = await started({ records: seeded() });
    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);
    const [{ id }] = (await stored(s)) as [Draft];
    const puts = vi.spyOn(IDBObjectStore.prototype, "put");
    failing(IDBObjectStore.prototype, "getKey", new DOMException("Internal error.", "UnknownError"));

    await visibility(s, "hidden");

    expect(puts).toHaveBeenCalledTimes(1);
    expect(status(s)).toBe("Saved as draft");
    const logged = s.stub.logged.filter((line) => line.level === "error" && line.package === "blockr.storage");
    expect(logged).toMatchObject([{ message: "The plugin did not read whether the browser still holds the board's draft, so it writes the draft again.", attributes: { "blockr.draft.id": id } }]);
    expect(logged[0]?.error?.cause).toMatchObject({ name: "UnknownError", message: "Internal error." });
  });

  test("under the load lock, does not write drafts, and leaves out the drafts button", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "waiting" }));
    const s = await started({ records: seeded(), indexedDB: db, load: true });

    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);

    expect((await stored(s)).map((each) => each.id)).toEqual(["waiting"]);
    expect(s.has("drafts")).toBe(false);
  });
});

describe("a step that undo does not take back", () => {
  test("does not leave a draft of a board that held no unsaved work, as when the DAG lays out the board after its start", async () => {
    const s = await started({ records: seeded() });

    s.stub.core.store.apply({ name: "Laid out" }, "user", { undo: false });
    await checked(s);

    expect(await stored(s)).toEqual([]);
    expect(status(s)).toBe("Not saved");
  });

  test("leaves the number of the undo list's last step as it is, so that an undo of the edit after it deletes the draft", async () => {
    const s = await started({ records: seeded() });
    s.stub.core.store.apply({ name: "Laid out" }, "user", { undo: false });
    await s.settle();
    s.stub.core.store.apply({ name: "Edited" });
    await checked(s);
    expect((await stored(s)).map((each) => each.name)).toEqual(["Edited"]);

    s.stub.core.store.undo();
    await checked(s);

    expect(boardName(s)).toBe("Laid out");
    expect(await stored(s)).toEqual([]);
  });

  test("is part of the draft if the board holds unsaved work", async () => {
    const s = await started({ records: seeded() });
    s.stub.core.store.apply({ name: "Edited" });
    s.stub.core.store.apply({ name: "Edited, then laid out" }, "user", { undo: false });
    await checked(s);

    expect((await stored(s)).map((each) => each.name)).toEqual(["Edited, then laid out"]);
  });

  test("does not have the plugin write the board's text out, however many come, as the messages of a long conversation with the assistant do", async () => {
    const s = await started({ records: seeded(), blockrOptions: { storage_drafts: 0 } });
    const saves = vi.spyOn(s.stub.core.store, "save");

    for (let i = 1; i <= 20; i++) {
      s.stub.core.store.apply({ name: `Message ${String(i)}` }, "user", { undo: false });
      await new Promise((resolve) => setTimeout(resolve, 0));
      await s.settle();
    }
    await checked(s);
    expect(saves).not.toHaveBeenCalled();

    s.stub.core.store.apply({ name: "Edited" });
    s.stub.core.store.undo();
    await checked(s);

    expect(boardName(s)).toBe("Message 20");
    expect(await stored(s)).toEqual([]);
    expect(saves).not.toHaveBeenCalled();
  });

  test("leaves no draft once the user undoes the edit before it, as when the user undoes the assistant's edit after its reply", async () => {
    const s = await started({ records: seeded() });
    s.stub.core.store.apply({ stacks: { add: { mine: { name: "Mine", blocks: [], color: null } } } }, "assistant");
    s.stub.core.store.apply({ name: "Replied" }, "assistant", { undo: false });
    await checked(s);
    expect((await stored(s)).map((each) => each.name)).toEqual(["Replied"]);

    s.stub.core.store.undo();
    await checked(s);

    expect(Object.hasOwn(s.stub.core.store.board().stacks, "mine")).toBe(false);
    expect(boardName(s)).toBe("Replied");
    expect(await stored(s)).toEqual([]);
  });
});

describe("the drafts button", () => {
  test("counts the drafts of the app whose lock no page holds, between the workflows menu and the save status", async () => {
    const db = new IDBFactory();
    const locks = standInLocks();
    await seed(db, draft({ id: "closed" }), draft({ id: "open-elsewhere" }), draft({ id: "other-app", app: "/other/" }));
    void locks.request("blockr-storage-draft:open-elsewhere", () => new Promise(() => undefined));
    const s = await started({ records: seeded(), indexedDB: db, locks });

    expect(s.controls().map((control) => control.id)).toEqual(["workflows", "drafts", "status", "save-menu"]);
    expect(s.control("drafts")).toEqual({ kind: "button", id: "drafts", label: "1 draft", tooltip: "Unsaved work from an earlier session", run: expect.any(Function) as unknown });
  });

  test("leaves out the page's own draft, and says how many drafts wait", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "first" }), draft({ id: "second" }));
    const s = await started({ records: seeded(), indexedDB: db });

    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);

    expect(await stored(s)).toHaveLength(3);
    expect(s.control("drafts")).toMatchObject({ label: "2 drafts" });
  });

  test("reads the drafts and the locks again as the page shows", async () => {
    const db = new IDBFactory();
    const locks = standInLocks();
    await seed(db, draft({ id: "open-elsewhere" }));
    const closing = deferred<undefined>();
    void locks.request("blockr-storage-draft:open-elsewhere", () => closing.promise);
    const s = await started({ records: seeded(), indexedDB: db, locks });
    expect(s.has("drafts")).toBe(false);

    closing.resolve(undefined);
    await vi.waitUntil(() => locks.names().length === 0, { interval: 10 });
    await visibility(s, "visible");

    expect(s.control("drafts")).toMatchObject({ label: "1 draft" });
  });

  test("without the Web Locks API, counts every draft of the app but the page's own", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "maybe-open-elsewhere" }));
    const s = await started({ records: seeded(), indexedDB: db, locks: null });

    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);

    expect(await stored(s)).toHaveLength(2);
    expect(s.control("drafts")).toMatchObject({ label: "1 draft" });
  });

  test("keeps the drafts that it read last if the browser does not read them, and warns once, until a read works", async () => {
    const errors = expectedErrors(/The plugin did not read the drafts/);
    const db = new IDBFactory();
    await seed(db, draft({ id: "waiting" }));
    const s = await started({ records: seeded(), indexedDB: db });
    expect(s.control("drafts")).toMatchObject({ label: "1 draft" });

    failing(IDBIndex.prototype, "openCursor", new DOMException("Internal error.", "UnknownError"));
    await visibility(s, "visible");

    expect(s.control("drafts")).toMatchObject({ label: "1 draft" });
    expect(ownNotifications(s)).toEqual([{ kind: "module", code: "drafts_read_failed", message: "The browser did not read the drafts, so the drafts button may be out of date.", severity: "warning" }]);
    const raised = readWarning(s);

    await visibility(s, "visible");
    expect(readWarning(s)).toBe(raised);
    expect(errors).toHaveLength(2);

    vi.restoreAllMocks();
    await visibility(s, "visible");
    expect(ownNotifications(s)).toEqual([]);
    expect((await dialog(s)).choice.rows().map((row) => row.id)).toEqual(["waiting"]);
  });

  test("does not open the dialog if the browser does not read the drafts, and raises the warning again", async () => {
    expectedErrors(/The plugin did not read the drafts/);
    const db = new IDBFactory();
    await seed(db, draft({ id: "waiting" }));
    const s = await started({ records: seeded(), indexedDB: db });
    failing(IDBIndex.prototype, "openCursor", new DOMException("Internal error.", "UnknownError"));
    await visibility(s, "visible");
    const raised = readWarning(s);

    await s.run("drafts");

    expect(s.draftsDialogs.opened).toEqual([]);
    expect(ownNotifications(s)).toEqual([{ kind: "module", code: "drafts_read_failed", message: "The browser did not read the drafts, so the drafts button may be out of date.", severity: "warning" }]);
    expect(readWarning(s)).not.toBe(raised);
  });

  test("warns again when the next board opens, if the browser still does not read the drafts", async () => {
    expectedErrors(/The plugin did not read the drafts/);
    const db = new IDBFactory();
    await seed(db, draft({ id: "waiting" }));
    const s = await started({ records: seeded(), indexedDB: db });
    failing(IDBIndex.prototype, "openCursor", new DOMException("Internal error.", "UnknownError"));
    await visibility(s, "visible");

    await s.run("workflows", "new");
    await s.settle();

    expect(s.control("drafts")).toMatchObject({ label: "1 draft" });
    expect(ownNotifications(s)).toEqual([{ kind: "module", code: "drafts_read_failed", message: "The browser did not read the drafts, so the drafts button may be out of date.", severity: "warning" }]);
  });

  test("counts the draft of a page that closed", async () => {
    const db = new IDBFactory();
    const locks = standInLocks();
    const first = await started({ records: seeded(), indexedDB: db, locks });
    first.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(first);
    const second = await started({ records: seeded(), indexedDB: db, locks });
    expect(second.has("drafts")).toBe(false);

    expect(locks.names()).toHaveLength(1);
    first.stub.stop();
    await vi.waitUntil(() => locks.names().length === 0, { interval: 10 });
    await visibility(second, "visible");

    expect(second.control("drafts")).toMatchObject({ label: "1 draft" });
  });
});

describe("the drafts dialog", () => {
  test("lists the drafts, the latest first, by the record's key, with its owner if another user owns it, or else by the board's name", async () => {
    const db = new IDBFactory();
    await seed(
      db,
      draft({ id: "unsaved", name: "Iris review", written: before(120) }),
      draft({ id: "john", record: { owner: "john", key: "q3-cohorts", version: "3", saved: before(3600) }, written: before(30) }),
      draft({ id: "jane", record: { owner: "jane", key: "sales-review", version: "7", saved: before(300) }, written: before(3 * 86400) }),
    );
    const s = await started({ records: seeded(), indexedDB: db });

    const { choice } = await dialog(s);

    expect(choice.rows()).toEqual([
      { id: "john", label: "john/q3-cohorts", ago: "Just now" },
      { id: "unsaved", label: "Iris review", ago: "2 mins ago" },
      { id: "jane", label: "sales-review", ago: "3 days ago" },
    ]);
    expect(choice.busy()).toBe(false);
  });

  test("does not open if no draft waits by the time the user presses the button", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "gone" }));
    const s = await started({ records: seeded(), indexedDB: db });

    await draftStore(db).remove("gone");
    await s.run("drafts");

    expect(s.draftsDialogs.opened).toEqual([]);
    expect(s.has("drafts")).toBe(false);
  });

  test("Restore opens the draft's board in place, makes its record the open one, and keeps the work in a draft until Save adds a version", async () => {
    const db = new IDBFactory();
    const board = boardText("Sales review, drafted");
    await seed(db, draft({ id: "restored", record: { owner: "jane", key: "sales-review", version: "7", saved: before(300) }, board }));
    const s = await started({ records: seeded(), indexedDB: db });

    const { choice } = await dialog(s);
    choice.restore("restored");
    await vi.waitUntil(async () => (await stored(s)).every((each) => each.id !== "restored"), { interval: 10 });
    await s.settle();

    expect(boardName(s)).toBe("Sales review, drafted");
    expect(s.control("status")).toEqual({ kind: "status", id: "status", text: "Saved as draft", tooltip: "sales-review · Saved at 09:19" });
    expect(s.url()).toBe("https://example.com/app/?view=main&id=sales-review&user=jane");
    const [own, ...rest] = await stored(s);
    expect(rest).toEqual([]);
    expect(own).toMatchObject({ name: "Sales review, drafted", board: s.stub.core.store.save(), record: { owner: "jane", key: "sales-review" } });
    expect(status(s)).toBe("Saved as draft");
    expect(s.has("drafts")).toBe(false);

    await s.run("save-menu", "save");
    await s.settle();

    const versions = s.backend.records.find((record) => record.key === "sales-review")?.versions ?? [];
    expect(versions).toHaveLength(2);
    expect(versions[0]?.board).toBe(s.stub.core.store.save());
    expect(await stored(s)).toEqual([]);
  });

  test("Restore of a draft that no record holds drops the open record", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "restored" }));
    const s = await started({ records: seeded(), indexedDB: db });
    await s.run("workflows", "open-1");
    await s.settle();

    const { choice } = await dialog(s);
    choice.restore("restored");
    await vi.waitUntil(async () => (await stored(s)).every((each) => each.id !== "restored"), { interval: 10 });
    await s.settle();

    expect(boardName(s)).toBe("Iris review, drafted");
    expect(s.control("status")).toEqual({ kind: "status", id: "status", text: "Saved as draft" });
    expect(s.url()).toBe("https://example.com/app/?view=main");
  });

  test("Restore greys out while the plugin saves", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "waiting" }));
    const adding = deferred<AddVersionReply>();
    const s = await started({ records: seeded(), indexedDB: db, client: (backend) => ({ ...backend.client, addVersion: () => adding.promise }) });
    await s.run("workflows", "open-1");
    await s.settle();
    s.stub.core.store.apply({ name: "Sales review, revised" });
    const { choice } = await dialog(s);

    const saving = s.run("save-menu", "save");
    expect(choice.busy()).toBe(true);
    choice.restore("waiting");
    adding.resolve({ version: "8", saved: NOW.toISOString() });
    await saving;
    await s.settle();

    expect(choice.busy()).toBe(false);
    expect(boardName(s)).toBe("Sales review, revised");
  });

  test("a draft that another page restored meanwhile does not open, and the plugin tells the user why", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "gone" }));
    const s = await started({ records: seeded(), indexedDB: db });
    const board = s.stub.core.store.board();
    const { choice } = await dialog(s);

    await draftStore(db).remove("gone");
    choice.restore("gone");
    await s.settle();

    expect(s.stub.core.store.board()).toBe(board);
    expect(ownNotifications(s)).toEqual([{ kind: "module", code: "board_open_failed", message: "The draft no longer exists, since another page restored or discarded it.", severity: "error" }]);
    expect(s.has("drafts")).toBe(false);
  });

  test("a draft that the browser does not read does not open, and the plugin names it as the dialog does", async () => {
    expectedErrors(/did not read the draft/);
    const db = new IDBFactory();
    await seed(db, draft({ id: "unread", record: { owner: "john", key: "q3-cohorts", version: "3", saved: before(3600) } }));
    const s = await started({ records: seeded(), indexedDB: db });
    const board = s.stub.core.store.board();
    const { choice } = await dialog(s);

    failing(IDBObjectStore.prototype, "get", new DOMException("Internal error.", "UnknownError"));
    choice.restore("unread");
    await s.settle();

    expect(s.stub.core.store.board()).toBe(board);
    expect(ownNotifications(s)).toEqual([{ kind: "module", code: "board_open_failed", message: "The browser did not read the draft john/q3-cohorts, so the board on the page stays as it was.", severity: "error" }]);
  });

  test("a draft whose board the store refuses leaves the board as it was, and stays", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "broken", board: "{ not a board" }));
    const s = await started({ records: seeded(), indexedDB: db });
    const board = s.stub.core.store.board();
    const { choice } = await dialog(s);

    choice.restore("broken");
    await s.settle();

    expect(s.stub.core.store.board()).toBe(board);
    expect(ownNotifications(s)).toEqual([]);
    expect((await stored(s)).map((each) => each.id)).toEqual(["broken"]);
  });

  test("Discard deletes the draft, and the button counts one less", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "first", written: before(60) }), draft({ id: "second" }));
    const s = await started({ records: seeded(), indexedDB: db });
    const { choice } = await dialog(s);

    choice.discard("second");
    await vi.waitUntil(() => choice.rows().length === 1, { interval: 10 });

    expect(choice.rows().map((row) => row.id)).toEqual(["first"]);
    expect((await stored(s)).map((each) => each.id)).toEqual(["first"]);
    expect(s.control("drafts")).toMatchObject({ label: "1 draft" });
  });

  test("Discard that the browser refuses tells the user, naming the draft as the dialog does, and logs the browser's error", async () => {
    expectedErrors(/did not delete the draft/);
    const db = new IDBFactory();
    await seed(db, draft({ id: "stays" }));
    const s = await started({ records: seeded(), indexedDB: db });
    const { choice } = await dialog(s);

    failing(IDBObjectStore.prototype, "delete", new DOMException("Internal error.", "UnknownError"));
    choice.discard("stays");
    await s.settle();
    vi.restoreAllMocks();

    expect(ownNotifications(s)).toEqual([{ kind: "module", code: "draft_discard_failed", message: "The browser did not delete the draft Iris review, which stays in the list.", severity: "error" }]);
    expect(choice.rows().map((row) => row.id)).toEqual(["stays"]);
    expect((await stored(s)).map((each) => each.id)).toEqual(["stays"]);
    const logged = s.stub.logged.filter((line) => line.level === "error" && line.package === "blockr.storage");
    expect(logged).toMatchObject([{ message: "The browser did not delete the draft Iris review, which stays in the list.", attributes: { "blockr.draft.id": "stays" } }]);
    expect(logged[0]?.error?.cause).toMatchObject({ name: "UnknownError", message: "Internal error." });
  });

  test("a Discard that works does not take back why the browser did not delete another draft", async () => {
    expectedErrors(/did not delete the draft/);
    const db = new IDBFactory();
    await seed(db, draft({ id: "stays", written: before(60) }), draft({ id: "goes", name: "Q4 review" }));
    const s = await started({ records: seeded(), indexedDB: db });
    const { choice } = await dialog(s);
    let refuses = true;
    failing(IDBObjectStore.prototype, "delete", new DOMException("Internal error.", "UnknownError"), () => refuses);

    choice.discard("stays");
    await s.settle();
    refuses = false;
    choice.discard("goes");
    await vi.waitUntil(() => choice.rows().length === 1, { interval: 10 });

    expect(choice.rows().map((row) => row.id)).toEqual(["stays"]);
    expect(ownNotifications(s)).toEqual([{ kind: "module", code: "draft_discard_failed", message: "The browser did not delete the draft Iris review, which stays in the list.", severity: "error" }]);
  });

  test("opens as one of the plugin's dialogs, so that All workflows… does not open the dialog of records over it", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "waiting" }));
    const locks = standInLocks();
    const s = await started({ records: seeded(), indexedDB: db, locks });
    const reading = deferred<LockManagerSnapshot>();
    vi.spyOn(locks, "query").mockReturnValueOnce(reading.promise);

    void s.run("drafts");
    void s.run("workflows", "all");
    await s.settle();
    reading.resolve({ held: [], pending: [] });
    await vi.waitUntil(() => s.draftsDialogs.opened.length === 1, { interval: 10 });
    await s.settle();

    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  test("closes as the next board opens", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "waiting" }));
    const s = await started({ records: seeded(), indexedDB: db });
    const { signal } = await dialog(s);

    await s.run("workflows", "new");
    await s.settle();

    expect(signal.aborted).toBe(true);
  });
});

describe("expiry", () => {
  test("deletes the drafts of the app last written longer ago than storage_draft_ttl, but those whose lock a page holds", async () => {
    const db = new IDBFactory();
    const locks = standInLocks();
    await seed(
      db,
      draft({ id: "expired", written: before(2 * 86400 + 60) }),
      draft({ id: "expired-but-open", written: before(3 * 86400) }),
      draft({ id: "expired-other-app", app: "/other/", written: before(5 * 86400) }),
      draft({ id: "recent", written: before(2 * 86400 - 60) }),
    );
    void locks.request("blockr-storage-draft:expired-but-open", () => new Promise(() => undefined));
    const s = await started({ records: seeded(), indexedDB: db, locks, blockrOptions: { storage_draft_ttl: 2 } });

    expect((await stored(s)).map((each) => each.id)).toEqual(["recent", "expired-but-open"]);
    expect((await stored(s, "/other/")).map((each) => each.id)).toEqual(["expired-other-app"]);
    expect(s.control("drafts")).toMatchObject({ label: "1 draft" });
  });
});

describe("checks after steps in random orders", () => {
  type Step = "edit" | "layout" | "undo" | "redo" | "save" | "task" | "check";
  // Undo comes twice as often as an edit, so that the board often comes back
  // to where the plugin recorded the number.
  const STEPS: readonly Step[] = ["edit", "layout", "undo", "undo", "redo", "save", "task", "check"];

  // Takes the steps that the seed draws on the board of jane's sales-review.
  // A step "check" hides the page, so that the plugin checks the board, and
  // the test then compares the page's draft with what the rule below gives.
  // The test tracks the rule with a model of the undo list and the redo list,
  // which it builds from the steps, not from the store's numbers:
  // - An edit puts a step of its own onto the undo list, and empties the redo
  //   list.
  // - A layout is a step that undo does not take back. It leaves both lists as
  //   they are.
  // - An undo moves the undo list's last step onto the redo list, and a redo
  //   moves it back.
  // - Save, whether it adds a version or finds no changes, leaves the board
  //   with no unsaved work.
  // The board holds unsaved work while the undo list holds other steps than
  // it held as the board opened or as Save read the board last.
  // If the board holds unsaved work and at least one block, the page's draft
  // holds the board's text.
  // Otherwise no draft holds the board.
  test.each(Array.from({ length: 32 }, (_, i) => i + 1))("keep the draft in step with the board, for seed %i", async (seed) => {
    const s = await started({ records: seeded() });
    await s.run("workflows", "open-1");
    await s.settle();
    const { store } = s.stub.core;
    const draw = seededRandom(seed);
    let undo: number[] = [];
    let redo: number[] = [];
    let saved: number[] = [];
    let names = 0;
    const taken: Step[] = [];

    for (let i = 0; i < 30; i++) {
      const step = STEPS[Math.floor(draw() * STEPS.length)] ?? "task";
      taken.push(step);
      if (step === "edit") {
        store.apply({ name: `Edit ${String((names += 1))}` });
        undo = [...undo, names];
        redo = [];
      }
      if (step === "layout") store.apply({ name: `Layout ${String((names += 1))}` }, "user", { undo: false });
      if (step === "undo" && store.canUndo()) {
        store.undo();
        redo = [...redo, ...undo.slice(-1)];
        undo = undo.slice(0, -1);
      }
      if (step === "redo" && store.canRedo()) {
        store.redo();
        undo = [...undo, ...redo.slice(-1)];
        redo = redo.slice(0, -1);
      }
      if (step === "save") {
        await s.run("save-menu", "save");
        saved = undo;
      }
      if (step === "save" || step === "task") await s.settle();
      if (step !== "check") continue;
      await s.settle();
      await visibility(s, "hidden");
      const clean = undo.length === saved.length && undo.every((each, j) => each === saved[j]);
      const text = store.save();
      const expected = clean || Object.keys(store.board().blocks).length === 0 ? [] : [text];
      expect((await stored(s)).map((each) => each.board), `seed ${String(seed)}: ${taken.join(", ")}`).toEqual(expected);
    }
  });
});

describe("reads of the drafts in random orders", () => {
  type Read = "show" | "press" | "open";
  const READS: readonly Read[] = ["show", "press", "open"];

  // Takes the reads that the seed draws: as the page shows, as the user
  // presses the drafts button, and as the next board opens. The seed also
  // draws whether the browser does each read. After each read, the test
  // checks the warning that the drafts button may be out of date:
  // - After a read that works, no warning holds.
  // - After a read that fails, one warning holds.
  //   If the user pressed the drafts button, the plugin raised the warning
  //   again.
  //   If a board opened, core withdrew the warning of the board before, so
  //   the warning that holds is one that the plugin raised for the new board.
  //   Otherwise the plugin kept the warning that held.
  // The drafts button counts the one draft that waits throughout, and opens
  // the dialog if its read works.
  test.each(Array.from({ length: 16 }, (_, i) => i + 1))("keep the warning as the rule gives, for seed %i", async (n) => {
    const errors = expectedErrors(/The plugin did not read the drafts/);
    const db = new IDBFactory();
    await seed(db, draft({ id: "waiting" }));
    const s = await started({ records: seeded(), indexedDB: db });
    const draw = seededRandom(n);
    let fails = false;
    failing(IDBIndex.prototype, "openCursor", new DOMException("Internal error.", "UnknownError"), () => fails);
    let failed = 0;
    const taken: string[] = [];

    for (let i = 0; i < 20; i++) {
      const read = READS[Math.floor(draw() * READS.length)] ?? "show";
      fails = draw() < 0.5;
      if (fails) failed += 1;
      taken.push(fails ? `${read} (fails)` : read);
      const why = `seed ${String(n)}: ${taken.join(", ")}`;
      const before = readWarning(s);
      const dialogs = s.draftsDialogs.opened.length;
      if (read === "show") await visibility(s, "visible");
      if (read === "press" && fails) await s.run("drafts");
      if (read === "press" && !fails) (await dialog(s)).close();
      if (read === "open") await s.run("workflows", "new");
      await s.settle();

      expect(ownNotifications(s), why).toHaveLength(fails ? 1 : 0);
      if (fails && read === "show" && before !== undefined) expect(readWarning(s), why).toBe(before);
      if (fails && read === "press") expect(readWarning(s), why).not.toBe(before);
      expect(s.control("drafts"), why).toMatchObject({ label: "1 draft" });
      expect(s.draftsDialogs.opened, why).toHaveLength(read === "press" && !fails ? dialogs + 1 : dialogs);
    }
    expect(errors).toHaveLength(failed);
  });
});
