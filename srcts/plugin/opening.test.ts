// Opening through Record storage, on blockr.core's CoreApi for tests: a row of
// the workflows menu or of the version history opens its record through
// read_version and core.store.open(), with no reload, "New workflow" opens the
// board that R sent, "New in a new tab" opens the app's URL without a record,
// and Download gives the open version
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#opening).
// The backend is one in memory, whose user is jane. It keeps jane's
// sales-review, saved 5 minutes ago and 2 days ago, and john's q3-cohorts,
// saved an hour ago.

import type { Json, Notification } from "@blockr/core";
import { expectedErrors } from "@blockr/ui/stubs";
import { afterEach, describe, expect, test, vi } from "vitest";
import { StorageError } from "../client/index.ts";
import type { ReadVersionReply } from "../client/index.ts";
import { before, boardText, deferred, errorsLogged, FOLDER, started, stopAll } from "../testing/index.ts";
import type { Started, StoredRecord } from "../testing/index.ts";

afterEach(() => {
  stopAll();
  vi.restoreAllMocks();
});

// The records that the backend keeps as each test starts.
function seeded(): StoredRecord[] {
  return [
    {
      owner: "jane",
      key: "sales-review",
      writable: true,
      versions: [
        { version: "7", saved: before(300), name: "Sales review", board: boardText("Sales review") },
        { version: "6", saved: before(2 * 86400), name: "Sales review, first draft", board: boardText("Sales review, first draft") },
      ],
    },
    { owner: "john", key: "q3-cohorts", writable: false, versions: [{ version: "3", saved: before(3600), name: "Q3 cohorts", board: boardText("Q3 cohorts") }] },
  ];
}

// The notifications that hold, by their codes, their sources' kinds and their
// messages.
function notices(of: Started): { kind: string; code: string; message: string }[] {
  return of.stub.core.notifications.get().map((n: Notification) => ({
    kind: n.source.kind,
    code: n.source.kind === "r" ? "" : n.source.code,
    message: n.message,
  }));
}

describe("opening a record", () => {
  test("opens a row of the workflows menu in place, with no reload, and holds its record as open", async () => {
    const s = await started({ records: seeded() });
    const hellos = s.stub.sent.filter((request) => request.kind === "hello").length;

    await s.run("workflows", "open-1");
    await s.settle();

    expect(s.stub.core.store.board().name).toBe("Sales review");
    expect(s.stub.sent.filter((request) => request.kind === "hello")).toHaveLength(hellos + 1);
    expect(s.control("status")).toMatchObject({ text: "5 mins ago", tooltip: "sales-review · Saved at 09:19" });
    expect(notices(s)).toEqual([]);
  });

  test("opens a version of the version history, and marks it current", async () => {
    const s = await started({ records: seeded() });
    await s.run("workflows", "open-1");
    await s.settle();

    await s.run("save-menu", "versions", "version-2");
    await s.settle();

    expect(s.stub.core.store.board().name).toBe("Sales review, first draft");
    expect(s.control("status")).toMatchObject({ text: "2 days ago" });
    expect(s.control("save-menu", "versions", "version-1")).toMatchObject({ label: "5 mins ago", disabled: false });
    expect(s.control("save-menu", "versions", "version-2")).toMatchObject({ label: "2 days ago (Current)", disabled: true });
  });

  test("leaves the board as it was, and tells the user why through board_open_failed, where the backend fails", async () => {
    const s = await started({
      records: seeded(),
      client: (backend) => ({ ...backend.client, readVersion: () => Promise.reject(new StorageError("not_found", "No workflow jane/sales-review exists.")) }),
    });

    await s.run("workflows", "open-1");
    await s.settle();

    expect(s.stub.core.store.board().name).toBe("Iris review");
    expect(s.control("status")).toMatchObject({ text: "Not saved" });
    expect(notices(s)).toEqual([{ kind: "module", code: "board_open_failed", message: "No workflow jane/sales-review exists." }]);
  });

  test("logs a read_version that fails for a fault of code at error, as the cause of what failed, and still tells the user why", async () => {
    const errors = expectedErrors(/Record storage could not open sales-review/);
    const fault = new TypeError("The reply of read_version holds no board.");
    const s = await started({ records: seeded(), client: (backend) => ({ ...backend.client, readVersion: () => Promise.reject(fault) }) });
    const name = s.stub.core.store.board().name;

    await s.run("workflows", "open-1");
    await s.settle();

    expect(s.stub.core.store.board().name).toBe(name);
    expect(errors).toHaveLength(1);
    expect(errorsLogged(s)).toEqual([{ message: `Record storage could not open sales-review: ${fault.message}`, cause: fault }]);
    expect(notices(s)).toEqual([{ kind: "module", code: "board_open_failed", message: fault.message }]);
  });

  test("takes back why an opening failed once a record opens", async () => {
    let fails = true;
    const s = await started({
      records: seeded(),
      client: (backend) => ({
        ...backend.client,
        readVersion: (args) => (fails ? Promise.reject(new StorageError("failed", "The backend could not be reached.")) : backend.client.readVersion(args)),
      }),
    });
    await s.run("workflows", "open-1");
    await s.settle();
    expect(notices(s)).toHaveLength(1);

    fails = false;
    await s.run("workflows", "open-1");
    await s.settle();

    expect(notices(s)).toEqual([]);
  });

  test("leaves the board and the record as they were where the store refuses the board, and core tells the user why", async () => {
    const records = seeded();
    records.push({ owner: "jane", key: "broken", writable: true, versions: [{ version: "1", saved: before(60), name: "Broken", board: "{}" }] });
    const s = await started({ records });
    await s.run("workflows", "open-2");
    await s.settle();
    expect(s.control("workflows", "open-1")).toMatchObject({ label: "Broken" });

    await s.run("workflows", "open-1");
    await s.settle();

    expect(s.stub.core.store.board().name).toBe("Sales review");
    expect(s.control("status")).toMatchObject({ tooltip: "sales-review · Saved at 09:19" });
    expect(notices(s)).toEqual([expect.objectContaining({ kind: "core", code: "board_open_failed" })]);
  });

  test("opens one board at a time, with every control that opens a board greyed out meanwhile", async () => {
    const reading = deferred<ReadVersionReply>();
    const s = await started({ records: seeded(), client: (backend) => ({ ...backend.client, readVersion: () => reading.promise }) });

    const opening = s.run("workflows", "open-1");

    expect(s.control("workflows", "open-2")).toMatchObject({ disabled: true });
    expect(s.control("workflows", "new")).toMatchObject({ disabled: true });
    expect(s.control("save-menu", "save")).toMatchObject({ disabled: true });
    expect(s.control("status")).toMatchObject({ text: "Not saved" });
    await s.run("workflows", "new");
    await s.run("save-menu", "save");
    expect(s.chooser.opened).toHaveLength(0);

    reading.resolve({ version: "7", saved: before(300), board: boardText("Sales review") });
    await opening;
    await s.settle();

    expect(s.stub.core.store.board().name).toBe("Sales review");
    expect(s.control("workflows", "new")).toMatchObject({ disabled: false });
  });

  test("tells the user why the versions of the record failed to list, and shows the open version alone", async () => {
    const s = await started({
      records: seeded(),
      client: (backend) => ({ ...backend.client, recordVersions: () => Promise.reject(new StorageError("failed", "The versions could not be read.")) }),
    });

    await s.run("workflows", "open-1");
    await s.settle();

    expect(notices(s)).toEqual([{ kind: "module", code: "failed", message: "The versions could not be read." }]);
    const history = s.control("save-menu", "versions");
    expect(history.kind === "menu" ? history.items.map((item) => item.id) : []).toEqual(["version-1", "all-versions"]);
  });

  test("logs a listing of the versions that fails for a fault of code at error, as the cause of what failed, and still tells the user why", async () => {
    const errors = expectedErrors(/Record storage could not list the versions of sales-review/);
    const fault = new TypeError("The reply's versions are an object.");
    const s = await started({ records: seeded(), client: (backend) => ({ ...backend.client, recordVersions: () => Promise.reject(fault) }) });

    await s.run("workflows", "open-1");
    await s.settle();

    expect(errors).toHaveLength(1);
    expect(errorsLogged(s)).toEqual([{ message: `Record storage could not list the versions of sales-review: ${fault.message}`, cause: fault }]);
    expect(notices(s)).toEqual([{ kind: "module", code: "failed", message: fault.message }]);
  });

  test("drops the record where a board opens without the plugin's call", async () => {
    const s = await started({ records: seeded() });
    await s.run("workflows", "open-1");
    await s.settle();

    await s.stub.core.store.open(boardText("Elsewhere"));
    await s.settle();

    expect(s.stub.core.store.board().name).toBe("Elsewhere");
    expect(s.control("status")).toMatchObject({ text: "Not saved" });
    expect(s.control("save-menu", "save")).toMatchObject({ label: "Save…" });
  });
});

describe("New", () => {
  test("New workflow opens the board that R sent, with no reload, and drops the record", async () => {
    const s = await started({ records: seeded() });
    await s.run("workflows", "open-1");
    await s.settle();

    await s.run("workflows", "new");
    await s.settle();

    expect(s.stub.core.store.board().name).toBe("Iris review");
    expect(s.control("status")).toMatchObject({ text: "Not saved" });
    expect(s.has("save-menu", "save-as")).toBe(false);
  });

  test("New workflow waits for R's reply to the request backend, which the opening would drop", async () => {
    const reply = deferred<Json>();
    const s = await started({ records: seeded(), backend: () => reply.promise, wait: false });
    const hellos = s.stub.sent.filter((request) => request.kind === "hello").length;

    const opening = s.run("workflows", "new");
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(s.stub.sent.filter((request) => request.kind === "hello")).toHaveLength(hellos);
    expect(s.control("workflows", "new")).toMatchObject({ disabled: true });

    reply.resolve(FOLDER);
    await opening;
    await s.settle();

    expect(s.stub.sent.filter((request) => request.kind === "hello")).toHaveLength(hellos + 1);
    expect(s.stub.sent.filter((request) => request.kind === "request")).toHaveLength(1);
    expect(s.control("save-menu", "save")).toMatchObject({ disabled: false });
  });

  test("New in a new tab opens the app's URL without a record in a new tab, before it awaits anything", async () => {
    const s = await started({ records: seeded() });
    await s.run("workflows", "open-2");
    await s.settle();
    expect(s.url()).toBe("https://example.com/app/?view=main&id=q3-cohorts&user=john");

    const running = s.run("workflows", "new-tab");

    expect(s.opened).toEqual(["https://example.com/app/?view=main"]);
    await running;
  });
});

describe("Download", () => {
  test("gives the open version as the backend stores it, named after the key", async () => {
    const s = await started({ records: seeded() });
    await s.run("workflows", "open-1");
    await s.settle();
    await s.run("save-menu", "versions", "version-2");
    await s.settle();
    const files: { name: string; blob: Blob }[] = [];
    const urls = new Map<string, Blob>();
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      const url = `blob:test/${String(urls.size)}`;
      urls.set(url, blob as Blob);
      return url;
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      const blob = urls.get(this.href);
      if (blob !== undefined) files.push({ name: this.download, blob });
    });

    await s.run("save-menu", "download");

    expect(files.map((file) => file.name)).toEqual(["sales-review.json"]);
    await expect(files[0]?.blob.text()).resolves.toBe(boardText("Sales review, first draft"));
    expect(notices(s)).toEqual([]);
  });

  test("tells the user why it failed", async () => {
    let fails = false;
    const s = await started({
      records: seeded(),
      client: (backend) => ({
        ...backend.client,
        readVersion: (args) => (fails ? Promise.reject(new StorageError("not_found", "No such version.")) : backend.client.readVersion(args)),
      }),
    });
    await s.run("workflows", "open-1");
    await s.settle();
    fails = true;

    await s.run("save-menu", "download");

    expect(notices(s)).toEqual([{ kind: "module", code: "not_found", message: "No such version." }]);
  });

  test("logs a fault of code at error, as the cause of what failed, and still tells the user why it failed", async () => {
    const errors = expectedErrors(/Record storage could not download version 7 of sales-review/);
    const fault = new TypeError("The reply of read_version holds no board.");
    let fails = false;
    const s = await started({
      records: seeded(),
      client: (backend) => ({ ...backend.client, readVersion: (args) => (fails ? Promise.reject(fault) : backend.client.readVersion(args)) }),
    });
    await s.run("workflows", "open-1");
    await s.settle();
    fails = true;

    await s.run("save-menu", "download");

    expect(errors).toHaveLength(1);
    expect(errorsLogged(s)).toEqual([{ message: `Record storage could not download version 7 of sales-review: ${fault.message}`, cause: fault }]);
    expect(notices(s)).toEqual([{ kind: "module", code: "failed", message: fault.message }]);
  });
});
