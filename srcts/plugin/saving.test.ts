// Saving through Record storage, on blockr.core's CoreApi for tests: Save adds
// a version to the record that the plugin opened, unless the board is the one
// that it opened or saved last, and a board that no record holds asks for a
// key, which the key chooser creates the record under
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#saving).
// The backend is one in memory, whose user is jane. It keeps jane's
// sales-review, saved 5 minutes ago and 2 days ago, and john's q3-cohorts,
// saved an hour ago, which jane may open but not save to. The test drives a
// stand-in for the key chooser, as the user would.

import type { Notification } from "@blockr/core";
import { expectedErrors } from "@blockr/ui/stubs";
import { afterEach, describe, expect, test, vi } from "vitest";
import { StorageError } from "../client/index.ts";
import type { AddVersionReply } from "../client/index.ts";
import { before, boardText, deferred, errorsLogged, started, stopAll } from "../testing/index.ts";
import type { Started, StoredRecord, StoredVersion } from "../testing/index.ts";

afterEach(() => {
  stopAll();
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

// The notifications that hold, by their codes and messages.
function notices(of: Started): { code: string; message: string; severity: string }[] {
  return of.stub.core.notifications.get().map((n: Notification) => ({
    code: n.source.kind === "module" ? n.source.code : n.source.kind === "core" ? n.source.code : "r",
    message: n.message,
    severity: n.severity,
  }));
}

// Starts the plugin and opens the record of the row given of the workflows
// menu.
async function withOpen(row: string, records = seeded()): Promise<Started> {
  const s = await started({ records });
  await s.run("workflows", row);
  await s.settle();
  return s;
}

function latestVersion(s: Started, owner: string, key: string): StoredVersion | undefined {
  return s.backend.records.find((record) => record.owner === owner && record.key === key)?.versions[0];
}

// The text of the board of the version that the backend keeps last of a
// record.
function latest(s: Started, owner: string, key: string): string | undefined {
  return latestVersion(s, owner, key)?.board;
}

describe("a first save", () => {
  test("asks for a key, starting from the key that suggest_key makes from the board's name, and creates the record", async () => {
    const s = await started({ records: seeded() });
    const name = s.stub.core.store.board().name;

    const saving = s.run("save-menu", "save");
    const { choice } = s.chooser.last();
    expect(choice.note).toBeUndefined();
    await expect(choice.suggested).resolves.toBe("iris-review");

    await expect(s.chooser.pick("iris-review")).resolves.toBeUndefined();
    await saving;
    await s.settle();

    expect(latestVersion(s, "jane", "iris-review")).toMatchObject({ name, board: s.stub.core.store.save() });
    expect(s.control("status")).toEqual({ kind: "status", id: "status", text: "Just now", tooltip: "iris-review · Saved at 09:24" });
    expect(s.control("save-menu", "versions", "version-1")).toMatchObject({ label: "Just now (Current)", disabled: true });
    expect(notices(s)).toEqual([{ code: "saved", message: "Saved workflow iris-review", severity: "message" }]);

    await s.run("workflows", "open-1");
    await s.settle();

    expect(s.control("status")).toMatchObject({ tooltip: "sales-review · Saved at 09:19" });
    expect(s.control("workflows", "open-1")).toMatchObject({ label: name, tooltip: "iris-review · Saved just now" });
  });

  test("says where the user holds a record of the key, as the listing gives it", async () => {
    const s = await started({ records: seeded() });

    void s.run("save-menu", "save");
    const { choice } = s.chooser.last();

    expect(choice.taken("sales-review")).toBe(true);
    expect(choice.taken("q3-cohorts")).toBe(false);
    expect(choice.taken("iris-review")).toBe(false);
  });

  test("leaves the chooser open with the failure's message where create_record fails, and raises no notification", async () => {
    const s = await started({ records: seeded() });

    void s.run("save-menu", "save");

    await expect(s.chooser.pick("sales-review")).resolves.toBe("You hold a workflow sales-review already.");
    expect(s.control("status")).toMatchObject({ text: "Not saved" });
    expect(notices(s)).toEqual([]);
  });

  test("logs a create_record that fails for a fault of code at error, as the cause of what failed, and still shows the chooser its message", async () => {
    const errors = expectedErrors(/Record storage could not create the record iris-review/);
    const fault = new TypeError("The board of create_record is the text of a JSON board.");
    const s = await started({ records: seeded(), client: (backend) => ({ ...backend.client, createRecord: () => Promise.reject(fault) }) });

    void s.run("save-menu", "save");

    await expect(s.chooser.pick("iris-review")).resolves.toBe(fault.message);
    expect(errors).toHaveLength(1);
    expect(errorsLogged(s)).toEqual([{ message: `Record storage could not create the record iris-review: ${fault.message}`, cause: fault }]);
    expect(notices(s)).toEqual([]);
  });

  test("logs a suggest_key that fails for a fault of code at error, and gives the chooser no key to start from", async () => {
    const errors = expectedErrors(/Record storage could not suggest a key for the name "Quarterly sales"/);
    const fault = new TypeError("The reply of suggest_key holds no key.");
    const s = await started({ records: seeded(), client: (backend) => ({ ...backend.client, suggestKey: () => Promise.reject(fault) }) });
    s.stub.core.store.apply({ name: "Quarterly sales" });

    void s.run("save-menu", "save");

    await expect(s.chooser.last().choice.suggested).resolves.toBeUndefined();
    expect(errors).toHaveLength(1);
    expect(errorsLogged(s)).toEqual([{ message: `Record storage could not suggest a key for the name "Quarterly sales": ${fault.message}`, cause: fault }]);
  });

  test("closes the chooser if the plugin's own code fails after create_record created the record, and logs the fault rather than show it as a failure", async () => {
    const errors = expectedErrors(/Record storage created the record iris-review, but could not hold it as the open record/);
    const fault = new DOMException("Attempt to use history.replaceState() more than 100 times per 10 seconds", "SecurityError");
    const s = await started({ records: seeded() });
    vi.spyOn(s.window.history, "replaceState").mockImplementation(() => {
      throw fault;
    });

    const saving = s.run("save-menu", "save");
    await expect(s.chooser.pick("iris-review")).resolves.toBeUndefined();
    await saving;
    await s.settle();

    expect(latest(s, "jane", "iris-review")).toBe(s.stub.core.store.save());
    expect(errors).toHaveLength(1);
    expect(errorsLogged(s)).toEqual([{ message: `Record storage created the record iris-review, but could not hold it as the open record: ${fault.message}`, cause: fault }]);
    expect(notices(s)).toEqual([]);
  });

  test("opens one key chooser at a time", async () => {
    const s = await started({ records: seeded() });

    void s.run("save-menu", "save");
    await s.run("save-menu", "save");

    expect(s.chooser.opened).toHaveLength(1);
  });
});

describe("Save", () => {
  test("adds a version to the record that the plugin opened, and reports it", async () => {
    const s = await withOpen("open-1");
    s.stub.core.store.apply({ name: "Sales review, revised" });

    await s.run("save-menu", "save");
    await s.settle();

    expect(latestVersion(s, "jane", "sales-review")).toMatchObject({ name: "Sales review, revised", board: s.stub.core.store.save() });
    expect(s.control("status")).toMatchObject({ text: "Just now" });
    const history = s.control("save-menu", "versions");
    expect(history.kind === "menu" ? history.items.map((item) => ("label" in item ? item.label : "")) : []).toEqual([
      "Just now (Current)",
      "5 mins ago",
      "2 days ago",
      "All versions…",
    ]);
    expect(notices(s)).toEqual([{ code: "saved", message: "Saved workflow sales-review", severity: "message" }]);
  });

  test("adds no version where the board is the one that it opened, and reports No changes to save", async () => {
    const s = await withOpen("open-1");

    await s.run("save-menu", "save");

    expect(s.backend.records[0]?.versions).toHaveLength(2);
    expect(notices(s)).toEqual([{ code: "no_changes", message: "No changes to save", severity: "message" }]);
  });

  test("tells by the board's text that an undo took an edit back", async () => {
    const s = await withOpen("open-1");
    s.stub.core.store.apply({ name: "Sales review, revised" });
    s.stub.core.store.undo();

    await s.run("save-menu", "save");
    await s.run("save-menu", "save");

    expect(s.backend.records[0]?.versions).toHaveLength(2);
    expect(notices(s)).toEqual([{ code: "no_changes", message: "No changes to save", severity: "message" }]);
  });

  test("adds no version after a save of the same board", async () => {
    const s = await withOpen("open-1");
    s.stub.core.store.apply({ name: "Sales review, revised" });
    await s.run("save-menu", "save");
    await s.settle();

    await s.run("save-menu", "save");

    expect(s.backend.records[0]?.versions).toHaveLength(3);
    expect(notices(s)).toEqual([{ code: "no_changes", message: "No changes to save", severity: "message" }]);
  });

  test("asks for a key where the listing says that the user may only open the record, and adds no version", async () => {
    const s = await withOpen("open-2");
    s.stub.core.store.apply({ name: "Q3 cohorts, revised" });

    const saving = s.run("save-menu", "save");
    const { choice } = s.chooser.last();

    expect(choice.note).toBe("You may open the workflow john/q3-cohorts but not save to it.");
    await expect(choice.suggested).resolves.toBe("q3-cohorts-copy");
    expect(s.backend.records[1]?.versions).toHaveLength(1);

    await s.chooser.pick("q3-cohorts-copy");
    await saving;
    await s.settle();

    expect(s.control("status")).toMatchObject({ text: "Just now", tooltip: "q3-cohorts-copy · Saved at 09:24" });
    expect(latest(s, "jane", "q3-cohorts-copy")).toBe(s.stub.core.store.save());
  });

  test("adds a version to another user's record that the listing says the user may save to", async () => {
    const records = seeded();
    const cohorts = records[1];
    if (cohorts !== undefined) cohorts.writable = true;
    const s = await withOpen("open-2", records);
    s.stub.core.store.apply({ name: "Q3 cohorts, revised" });

    await s.run("save-menu", "save");
    await s.settle();

    expect(latest(s, "john", "q3-cohorts")).toBe(s.stub.core.store.save());
    expect(notices(s)).toEqual([{ code: "saved", message: "Saved workflow john/q3-cohorts", severity: "message" }]);
  });

  test("asks for a key where add_version refuses with forbidden, as after the owner took the user's rights away, without a notification", async () => {
    const records = seeded();
    const cohorts = records[1];
    if (cohorts === undefined) throw new Error("The seed holds no q3-cohorts.");
    cohorts.writable = true;
    const s = await withOpen("open-2", records);
    cohorts.writable = false;
    s.stub.core.store.apply({ name: "Q3 cohorts, revised" });

    const saving = s.run("save-menu", "save");
    await s.settle();

    expect(s.chooser.opened).toHaveLength(1);
    expect(s.chooser.last().choice.note).toBe("You may open the workflow john/q3-cohorts but not save to it.");
    await expect(s.chooser.last().choice.suggested).resolves.toBe("q3-cohorts-copy");
    expect(s.control("status")).toMatchObject({ tooltip: "john/q3-cohorts · Saved at 08:24" });
    expect(notices(s)).toEqual([]);
    s.chooser.last().close(false);
    await saving;
  });

  test("drops a record that was deleted after it opened, and asks for a key for a new record", async () => {
    const s = await withOpen("open-1");
    s.backend.records.splice(0, 1);
    s.stub.core.store.apply({ name: "Sales review, revised" });

    const saving = s.run("save-menu", "save");
    await s.settle();

    const { choice } = s.chooser.last();
    expect(choice.note).toBe("The workflow sales-review no longer exists.");
    await expect(choice.suggested).resolves.toBe("sales-review");
    expect(s.control("status")).toMatchObject({ text: "Not saved" });
    expect(notices(s)).toEqual([]);

    await s.chooser.pick("sales-review");
    await saving;
    await s.settle();

    expect(s.control("status")).toMatchObject({ tooltip: "sales-review · Saved at 09:24" });
    expect(s.backend.records.find((record) => record.key === "sales-review")?.versions).toHaveLength(1);
  });

  test("tells the user why a save failed, keeps the time of the last save that worked, and takes that back once a save works", async () => {
    let fails = true;
    const s = await started({
      records: seeded(),
      client: (backend) => ({
        ...backend.client,
        addVersion: (args) => (fails ? Promise.reject(new StorageError("failed", "The storage service could not be reached.")) : backend.client.addVersion(args)),
      }),
    });
    await s.run("workflows", "open-1");
    await s.settle();
    s.stub.core.store.apply({ name: "Sales review, revised" });

    await s.run("save-menu", "save");

    expect(notices(s)).toEqual([{ code: "failed", message: "The storage service could not be reached.", severity: "error" }]);
    expect(s.control("status")).toMatchObject({ text: "5 mins ago" });
    expect(s.backend.records[0]?.versions).toHaveLength(2);

    fails = false;
    await s.run("save-menu", "save");
    await s.settle();

    expect(notices(s)).toEqual([{ code: "saved", message: "Saved workflow sales-review", severity: "message" }]);
    expect(s.control("status")).toMatchObject({ text: "Just now" });
  });

  test("logs an add_version that fails for a fault of code at error, as the cause of what failed, and still tells the user why", async () => {
    const errors = expectedErrors(/Record storage could not add a version to sales-review/);
    const fault = new TypeError("The board of add_version is the text of a JSON board.");
    const s = await started({ records: seeded(), client: (backend) => ({ ...backend.client, addVersion: () => Promise.reject(fault) }) });
    await s.run("workflows", "open-1");
    await s.settle();
    s.stub.core.store.apply({ name: "Sales review, revised" });

    await s.run("save-menu", "save");

    expect(errors).toHaveLength(1);
    expect(errorsLogged(s)).toEqual([{ message: `Record storage could not add a version to sales-review: ${fault.message}`, cause: fault }]);
    expect(notices(s)).toEqual([{ code: "failed", message: fault.message, severity: "error" }]);
    expect(s.backend.records[0]?.versions).toHaveLength(2);
  });

  test("does not report a failure if the plugin's own code fails after add_version stored the version, and rejects with the fault, which the frontend logs", async () => {
    const fault = new DOMException("Attempt to use history.replaceState() more than 100 times per 10 seconds", "SecurityError");
    const s = await withOpen("open-1");
    await s.run("save-menu", "versions", "version-2");
    await s.settle();
    s.stub.core.store.apply({ name: "Sales review, revised" });
    vi.spyOn(s.window.history, "replaceState").mockImplementation(() => {
      throw fault;
    });

    await expect(s.run("save-menu", "save")).rejects.toBe(fault);

    expect(latest(s, "jane", "sales-review")).toBe(s.stub.core.store.save());
    expect(notices(s)).toEqual([]);
    expect(errorsLogged(s)).toEqual([]);
    expect(s.control("save-menu", "save")).toMatchObject({ disabled: false });
  });

  test("says Saving… and greys out Save, Save as and every control that opens a board while it saves", async () => {
    const adding = deferred<AddVersionReply>();
    const s = await started({ records: seeded(), client: (backend) => ({ ...backend.client, addVersion: () => adding.promise }) });
    await s.run("workflows", "open-1");
    await s.settle();
    s.stub.core.store.apply({ name: "Sales review, revised" });

    const saving = s.run("save-menu", "save");

    expect(s.control("status")).toEqual({ kind: "status", id: "status", text: "Saving…" });
    for (const path of [
      ["save-menu", "save"],
      ["save-menu", "save-as"],
      ["workflows", "open-1"],
      ["workflows", "new"],
      ["save-menu", "versions", "version-2"],
    ]) {
      expect(s.control(...path)).toMatchObject({ disabled: true });
    }
    expect(s.control("workflows", "new-tab")).not.toHaveProperty("disabled");
    await s.run("workflows", "open-1");
    await s.run("save-menu", "save-as");
    expect(s.stub.core.store.board().name).toBe("Sales review, revised");
    expect(s.chooser.opened).toHaveLength(0);

    adding.resolve({ version: "8", saved: before(0) });
    await saving;
    await s.settle();

    expect(s.control("status")).toMatchObject({ text: "Just now" });
    expect(s.control("save-menu", "save")).toMatchObject({ disabled: false });
  });

  test("moves no record onto a board that opened without the plugin's call while it saved", async () => {
    const adding = deferred<AddVersionReply>();
    const s = await started({ records: seeded(), client: (backend) => ({ ...backend.client, addVersion: () => adding.promise }) });
    await s.run("workflows", "open-1");
    await s.settle();
    s.stub.core.store.apply({ name: "Sales review, revised" });

    const saving = s.run("save-menu", "save");
    await s.stub.core.store.open(boardText("Elsewhere"));
    adding.resolve({ version: "8", saved: before(0) });
    await saving;
    await s.settle();

    expect(s.control("status")).toMatchObject({ text: "Not saved" });
  });
});

describe("Save as new workflow…", () => {
  test("creates a record under a key that the user picks, starting from the key with -copy, and opens nothing", async () => {
    const s = await withOpen("open-1");
    s.stub.core.store.apply({ name: "Sales review, revised" });
    const hellos = s.stub.sent.filter((request) => request.kind === "hello").length;

    const saving = s.run("save-menu", "save-as");
    const { choice } = s.chooser.last();
    expect(choice.note).toBeUndefined();
    await expect(choice.suggested).resolves.toBe("sales-review-copy");

    await s.chooser.pick("sales-review-copy");
    await saving;
    await s.settle();

    expect(latest(s, "jane", "sales-review-copy")).toBe(s.stub.core.store.save());
    expect(s.backend.records[0]?.versions).toHaveLength(2);
    expect(s.control("status")).toMatchObject({ tooltip: "sales-review-copy · Saved at 09:24" });
    expect(s.stub.core.store.board().name).toBe("Sales review, revised");
    expect(s.stub.sent.filter((request) => request.kind === "hello")).toHaveLength(hellos);
  });

  test("hands the key chooser a signal that aborts as the next board opens, which closes it", async () => {
    const s = await withOpen("open-1");

    void s.run("save-menu", "save-as");
    const { signal } = s.chooser.last();
    await s.stub.core.store.open(boardText("Elsewhere"));

    expect(signal.aborted).toBe(true);
  });
});
