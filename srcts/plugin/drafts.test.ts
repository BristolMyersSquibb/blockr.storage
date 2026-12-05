// Drafts of unsaved work through Record storage, on blockr.core's CoreApi for
// tests, with an IndexedDB in memory and a stand-in for the Web Locks API
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.4): the
// plugin reads its blockr options through core.blockrOption(), keeps the
// board's text as the board opened and as a save lands, writes the board's
// draft as it checks the board after a change, as the page hides and before it
// opens another board, and deletes the draft once no work is unsaved. The
// drafts button counts the drafts that wait, and the drafts dialog, a stand-in
// that the test drives, restores and discards them.
// The page's URL is that of the app at /app/, whose user is jane. The backend
// keeps jane's sales-review, saved 5 minutes ago, and john's q3-cohorts, saved
// an hour ago, which jane may open but not save to.

import { afterEach, describe, expect, test, vi } from "vitest";
import type { Json, Notification } from "@blockr/core";
import { expectedWarnings } from "@blockr/ui/stubs";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import type { AddVersionReply } from "../client/index.ts";
import { draftStore } from "../drafts/index.ts";
import type { Draft } from "../drafts/index.ts";
import { before, boardText, deferred, NOW, standInLocks, started, stopAll } from "../testing/index.ts";
import type { Listing, Started, StoredRecord } from "../testing/index.ts";
import { readSettings } from "./drafting.ts";

afterEach(() => {
  stopAll();
  Reflect.deleteProperty(document, "visibilityState");
  vi.restoreAllMocks();
});

// The path of the app's page, which tells the app of a draft.
const APP = "/app/";

// The records that the backend keeps as each test starts.
function seeded(): StoredRecord[] {
  return [
    { owner: "jane", key: "sales-review", writable: true, versions: [{ version: "7", saved: before(300), board: boardText("Sales review") }] },
    { owner: "john", key: "q3-cohorts", writable: false, versions: [{ version: "3", saved: before(3600), board: boardText("Q3 cohorts") }] },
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

// Waits until the condition holds, for a second at most.
async function until(holds: () => boolean | Promise<boolean>): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (await holds()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("The condition never held.");
}

// The notifications that hold, by their codes and messages.
function notices(of: Started): { code: string; message: string }[] {
  return of.stub.core.notifications.get().map((n: Notification) => ({
    code: n.source.kind === "module" || n.source.kind === "core" ? n.source.code : "r",
    message: n.message,
  }));
}

// The text of the save status.
function status(s: Started): string {
  const shown = s.control("status");
  return shown.kind === "status" ? shown.text : "";
}

// Opens the drafts dialog through the drafts button, and gives the stand-in.
async function dialog(s: Started): Promise<Listing> {
  const opened = s.listings.opened.length;
  void s.run("drafts");
  await until(() => s.listings.opened.length > opened);
  return s.listings.last();
}

// The name of the board on the page.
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
    await expect(read({ storage_drafts: -1 })).rejects.toThrow('The blockr option storage_drafts is -1, where it takes TRUE, FALSE or a number of seconds of 0 or more.');
    await expect(read({ storage_drafts: "often" })).rejects.toThrow('storage_drafts is "often"');
    await expect(read({ storage_drafts: null })).rejects.toThrow("storage_drafts is null");
    await expect(read({ storage_draft_ttl: 0 })).rejects.toThrow("The blockr option storage_draft_ttl is 0, where it takes a number of days above 0.");
    await expect(read({ storage_draft_ttl: null })).rejects.toThrow("storage_draft_ttl is null");
    await expect(read({ storage_draft_ttl: "Inf" })).rejects.toThrow('storage_draft_ttl is "Inf"');
  });

  test("come through core.blockrOption(), so that drafts work where the request backend fails", async () => {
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

  test("with storage_drafts FALSE, the plugin writes no drafts and leaves out the drafts button", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "waiting" }));
    const s = await started({ records: seeded(), indexedDB: db, blockrOptions: { storage_drafts: false } });

    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);

    expect((await stored(s)).map((each) => each.id)).toEqual(["waiting"]);
    expect(s.has("drafts")).toBe(false);
    expect(status(s)).toBe("Not saved");
  });

  test("a value that the plugin does not take raises an error, and the plugin writes no drafts", async () => {
    const s = await started({ records: seeded(), blockrOptions: { storage_drafts: "often" } });

    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);

    expect(await stored(s)).toEqual([]);
    expect(notices(s)).toEqual([
      { code: "blockr_option_invalid", message: 'The blockr option storage_drafts is "often", where it takes TRUE, FALSE or a number of seconds of 0 or more.' },
    ]);
  });
});

describe("writing a draft", () => {
  test("leaves no draft for a board that nobody changed, as the page hides and shows", async () => {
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
      id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/) as unknown,
      app: APP,
      record: { owner: "jane", key: "sales-review", version: "7", saved: before(300) },
      name: "Sales review, revised",
      board: s.stub.core.store.save(),
      written: NOW.toISOString(),
    });
    expect(status(s)).toBe("Saved as draft");
  });

  test("names no record for a board that no record holds, and keeps apart the drafts of two apps", async () => {
    const db = new IDBFactory();
    const s = await started({ records: seeded(), indexedDB: db });
    const other = await started({ records: seeded(), indexedDB: db, url: "https://example.com/other/" });

    s.stub.core.store.apply({ name: "Iris review, revised" });
    other.stub.core.store.apply({ name: "Iris review, elsewhere" });
    await checked(s);

    expect((await stored(s)).map((each) => [each.record, each.name])).toEqual([[null, "Iris review, revised"]]);
    expect((await stored(s, "/other/")).map((each) => each.name)).toEqual(["Iris review, elsewhere"]);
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
    await until(async () => (await stored(s)).length === 1);

    expect((await stored(s)).map((each) => each.name)).toEqual(["Second"]);
    expect(saves).toHaveBeenCalledTimes(1);
  });

  test("writes nothing where the draft holds the board's text, and writes it again where another page deleted it", async () => {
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

  test("deletes the draft where the board holds no block", async () => {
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
    await until(async () => (await stored(s)).length === 1);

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

  test("says Autosave failed where a write fails, as where the browser gives the page no IndexedDB", async () => {
    const warned = expectedWarnings(/no IndexedDB/);
    const s = await started({ records: seeded(), indexedDB: null });

    s.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(s);

    expect(status(s)).toBe("Autosave failed");
    expect(warned).toContainEqual(expect.stringContaining("The plugin did not write the board's draft"));
    expect(s.has("drafts")).toBe(false);
  });

  test("opens the next board within 2 seconds where the browser's IndexedDB hangs, and the status says that the write failed", async () => {
    const warned = expectedWarnings(/within 2 seconds/);
    const hangs = { open: () => ({}) } as unknown as IDBFactory;
    const s = await started({ records: seeded(), indexedDB: hangs });
    s.stub.core.store.apply({ name: "Iris review, revised" });

    await s.run("workflows", "open-1");
    await s.settle();

    expect(boardName(s)).toBe("Sales review");
    expect(status(s)).toBe("Autosave failed");
    expect(warned).toHaveLength(1);
  }, 10_000);

  test("under the load lock, writes no drafts and leaves out the drafts button", async () => {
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
  test("leaves no draft on a board that held no unsaved work, as where the DAG lays out the board after its start", async () => {
    const s = await started({ records: seeded() });

    s.stub.core.store.apply({ name: "Laid out" }, "user", { undo: false });
    await checked(s);

    expect(await stored(s)).toEqual([]);
    expect(status(s)).toBe("Not saved");
  });

  test("is kept with the board, so that an undo back to it deletes the draft", async () => {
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

  test("is part of the draft where the board holds unsaved work", async () => {
    const s = await started({ records: seeded() });
    s.stub.core.store.apply({ name: "Edited" });
    s.stub.core.store.apply({ name: "Edited, then laid out" }, "user", { undo: false });
    await checked(s);

    expect((await stored(s)).map((each) => each.name)).toEqual(["Edited, then laid out"]);
  });

  test("counts as unsaved work where a step that undo takes back follows it in the same task", async () => {
    const s = await started({ records: seeded() });
    s.stub.core.store.apply({ name: "Laid out" }, "user", { undo: false });
    s.stub.core.store.apply({ name: "Edited" });
    s.stub.core.store.undo();
    await checked(s);

    expect(boardName(s)).toBe("Laid out");
    expect((await stored(s)).map((each) => each.name)).toEqual(["Laid out"]);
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
    await until(() => locks.names().length === 1);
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

  test("counts the draft of a page that closed", async () => {
    const db = new IDBFactory();
    const locks = standInLocks();
    const first = await started({ records: seeded(), indexedDB: db, locks });
    first.stub.core.store.apply({ name: "Iris review, revised" });
    await checked(first);
    const second = await started({ records: seeded(), indexedDB: db, locks });
    expect(second.has("drafts")).toBe(false);

    first.stub.stop();
    await until(() => locks.names().length === 1);
    await visibility(second, "visible");

    expect(second.control("drafts")).toMatchObject({ label: "1 draft" });
  });
});

describe("the drafts dialog", () => {
  test("lists the drafts, the latest first, by the record's key, with its owner where another user owns it, or else by the board's name", async () => {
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

  test("opens no dialog where no draft waits by the time the user presses the button", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "gone" }));
    const s = await started({ records: seeded(), indexedDB: db });

    await draftStore(db).remove("gone");
    await s.run("drafts");

    expect(s.listings.opened).toEqual([]);
    expect(s.has("drafts")).toBe(false);
  });

  test("Restore opens the draft's board in place, makes its record the open one, and keeps the work in a draft until Save adds a version", async () => {
    const db = new IDBFactory();
    const board = boardText("Sales review, drafted");
    await seed(db, draft({ id: "restored", record: { owner: "jane", key: "sales-review", version: "7", saved: before(300) }, board }));
    const s = await started({ records: seeded(), indexedDB: db });

    const { choice } = await dialog(s);
    choice.restore("restored");
    await until(async () => (await stored(s)).every((each) => each.id !== "restored"));
    await s.settle();

    expect(boardName(s)).toBe("Sales review, drafted");
    expect(s.control("workflows")).toMatchObject({ label: "sales-review" });
    expect(s.url()).toBe("https://example.com/app/?view=main&id=sales-review");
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

  test("Restore of a draft that no record holds leaves no record open", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "restored" }));
    const s = await started({ records: seeded(), indexedDB: db });
    await s.run("workflows", "open-1");
    await s.settle();

    const { choice } = await dialog(s);
    choice.restore("restored");
    await until(async () => (await stored(s)).every((each) => each.id !== "restored"));
    await s.settle();

    expect(boardName(s)).toBe("Iris review, drafted");
    expect(s.control("workflows")).toMatchObject({ label: "Untitled workflow" });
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
    const { choice } = await dialog(s);

    await draftStore(db).remove("gone");
    choice.restore("gone");
    await s.settle();

    expect(boardName(s)).toBe("Iris review");
    expect(notices(s)).toEqual([{ code: "board_open_failed", message: "The draft no longer exists, since another page restored or discarded it." }]);
    expect(s.has("drafts")).toBe(false);
  });

  test("a draft whose board the store refuses leaves the board as it was, and stays", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "broken", board: "{ not a board" }));
    const s = await started({ records: seeded(), indexedDB: db });
    const { choice } = await dialog(s);

    choice.restore("broken");
    await s.settle();

    expect(boardName(s)).toBe("Iris review");
    expect(notices(s).map((notice) => notice.code)).toEqual(["board_open_failed"]);
    expect((await stored(s)).map((each) => each.id)).toEqual(["broken"]);
  });

  test("Discard deletes the draft, and the button counts one less", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "first", written: before(60) }), draft({ id: "second" }));
    const s = await started({ records: seeded(), indexedDB: db });
    const { choice } = await dialog(s);

    choice.discard("second");
    await until(() => choice.rows().length === 1);

    expect(choice.rows().map((row) => row.id)).toEqual(["first"]);
    expect((await stored(s)).map((each) => each.id)).toEqual(["first"]);
    expect(s.control("drafts")).toMatchObject({ label: "1 draft" });
  });

  test("Discard that the browser refuses tells the user why, and the draft stays", async () => {
    const db = new IDBFactory();
    await seed(db, draft({ id: "stays" }));
    const s = await started({ records: seeded(), indexedDB: db });
    const { choice } = await dialog(s);

    vi.spyOn(IDBObjectStore.prototype, "delete").mockImplementation(() => {
      throw new DOMException("Internal error.", "UnknownError");
    });
    choice.discard("stays");
    await s.settle();
    vi.restoreAllMocks();

    expect(notices(s)).toEqual([{ code: "failed", message: "Internal error." }]);
    expect(choice.rows().map((row) => row.id)).toEqual(["stays"]);
    expect((await stored(s)).map((each) => each.id)).toEqual(["stays"]);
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
  // A generator of numbers in [0, 1) from a seed, mulberry32, so that a
  // failing order comes back with its seed.
  function random(seed: number): () => number {
    let state = seed;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  type Step = "edit" | "layout" | "undo" | "redo" | "task" | "check";
  // Undo comes twice as often as an edit, so that the board often comes back
  // to the text that the plugin keeps.
  const STEPS: readonly Step[] = ["edit", "layout", "undo", "undo", "redo", "task", "check"];

  // Takes the steps that the seed draws, and after each check, one as the page
  // hides, compares the
  // page's draft with what the rule gives, tracked from what each step did to
  // the board: the plugin keeps the board as it opened, and the board after a
  // task whose steps undo does not take back, where it held no unsaved work.
  // A check finds no unsaved work where the board's text is the kept text,
  // and then no draft holds the board, as none does where the board holds no
  // block. Otherwise the draft holds the board's text.
  test.each(Array.from({ length: 32 }, (_, i) => i + 1))("keep the draft in step with the board, for seed %i", async (seed) => {
    const s = await started({ records: seeded() });
    const { store } = s.stub.core;
    const draw = random(seed);
    let kept = store.save();
    let clean = true;
    let undoable = false;
    let laidOut = false;
    let names = 0;
    const taken: Step[] = [];

    const endTask = async (): Promise<void> => {
      await Promise.resolve();
      if (clean && undoable) clean = false;
      else if (clean && laidOut) kept = store.save();
      undoable = false;
      laidOut = false;
      await s.settle();
    };

    for (let i = 0; i < 30; i++) {
      const step = STEPS[Math.floor(draw() * STEPS.length)] ?? "task";
      taken.push(step);
      const board = store.board();
      if (step === "edit") store.apply({ name: `Edit ${String((names += 1))}` });
      if (step === "layout") store.apply({ name: `Layout ${String((names += 1))}` }, "user", { undo: false });
      if (step === "undo" && store.canUndo()) store.undo();
      if (step === "redo" && store.canRedo()) store.redo();
      const changed = store.board() !== board;
      if (changed && step === "layout") laidOut = true;
      else if (changed) undoable = true;
      if (step === "task") await endTask();
      if (step !== "check") continue;
      await endTask();
      await visibility(s, "hidden");
      const text = store.save();
      if (text === kept) clean = true;
      const expected = text === kept || Object.keys(store.board().blocks).length === 0 ? [] : [text];
      expect((await stored(s)).map((each) => each.board), `seed ${String(seed)}: ${taken.join(", ")}`).toEqual(expected);
    }
  });
});
