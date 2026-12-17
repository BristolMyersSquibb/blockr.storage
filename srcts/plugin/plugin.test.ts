// Record storage on blockr.core's CoreApi for tests, as it starts and as it
// draws its controls: it sends the request backend once, makes the client from
// R's reply, asks the backend's capabilities and user, lists the records, and
// gives the controls of today's piece of the navbar, in today's order
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-controls).
// The backend is one in memory, whose user is jane. It keeps jane's
// sales-review, saved 5 minutes ago and 2 days ago, and john's q3-cohorts,
// saved an hour ago, which jane may open but not save to.

import type { Json, StorageControl } from "@blockr/core";
import { expectedErrors, expectedWarnings } from "@blockr/ui/stubs";
import { afterEach, describe, expect, test, vi } from "vitest";
import { before, boardText, deferred, ENDPOINT, errorsLogged, started, stopAll } from "../testing/index.ts";
import type { MemoryBackend, StoredRecord } from "../testing/index.ts";
import { StorageError } from "../client/index.ts";
import type { CapabilitiesReply, ListRecordsReply, StorageClient } from "../client/index.ts";
import { recordStorage } from "./index.ts";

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

// The controls as plain data, with each run() left out, for an overview.
function shape(controls: readonly StorageControl[]): unknown[] {
  return controls.map((control) => {
    if (control.kind === "menu") return { ...control, items: shape(control.items) };
    if (control.kind === "button") return Object.fromEntries(Object.entries(control).filter(([name]) => name !== "run"));
    return control;
  });
}

describe("starting", () => {
  test("sends the request backend once, as its load() runs, and has core open the board that R sent", async () => {
    const { stub } = await started({ records: seeded() });

    const requests = stub.sent.filter((request) => request.kind === "request");
    expect(requests).toEqual([expect.objectContaining({ type: "plugin", name: "backend", args: {} })]);
    expect(stub.core.store.board().name).toBe("Iris review");
  });

  test("makes the client from R's reply, and asks the backend's capabilities and user and the listing", async () => {
    const made: unknown[] = [];
    const calls: string[] = [];
    await started({
      records: seeded(),
      client: (backend) => {
        made.push("client");
        return new Proxy(backend.client, {
          get(target, name, receiver) {
            const method: unknown = Reflect.get(target, name, receiver);
            if (typeof method !== "function") return method;
            return (...args: unknown[]): unknown => {
              calls.push(String(name));
              return Reflect.apply(method, target, args);
            };
          },
        });
      },
    });

    expect(made).toEqual(["client"]);
    expect(calls).toEqual(["capabilities", "user", "listRecords"]);
  });

  test("gives the controls of no record, with Save greyed out, until R replies", async () => {
    const reply = deferred<Json>();
    const { control, settle } = await started({ records: seeded(), backend: () => reply.promise, wait: false });

    expect(shape([control("workflows")])).toEqual([
      {
        kind: "menu",
        id: "workflows",
        label: "Open",
        items: [
          { kind: "button", id: "all", label: "All workflows…" },
          { kind: "button", id: "new", label: "New workflow", disabled: false },
          { kind: "button", id: "new-tab", label: "New in a new tab" },
        ],
      },
    ]);
    expect(control("save-menu", "save")).toMatchObject({ label: "Save…", disabled: true });

    reply.resolve({ backend: ["folder"], url: [ENDPOINT] });
    await settle();

    expect(control("save-menu", "save")).toMatchObject({ label: "Save…", disabled: false });
    expect(control("workflows", "open-1")).toMatchObject({ label: "Sales review" });
  });

  test("lists the records once the backend's capabilities and user have come, and greys out Save until then", async () => {
    const asked = deferred<CapabilitiesReply>();
    const calls: string[] = [];
    const { control, settle } = await started({
      records: seeded(),
      client: (backend) => ({
        ...backend.client,
        capabilities: () => asked.promise,
        listRecords: () => {
          calls.push("listRecords");
          return backend.client.listRecords();
        },
      }),
    });

    expect(calls).toEqual([]);
    expect(control("save-menu", "save")).toMatchObject({ disabled: true });

    asked.resolve({ api: 1, saving: true, versioning: true, sharing: false, visibility: false, user_discovery: false, group_discovery: false });
    await settle();

    expect(calls).toEqual(["listRecords"]);
    expect(control("save-menu", "save")).toMatchObject({ disabled: false });
    expect(control("workflows", "open-1")).toMatchObject({ label: "Sales review" });
  });

  test("under the load lock, sends the request as its start runs, since core calls no load()", async () => {
    const { stub, control } = await started({ records: seeded(), load: true });

    const requests = stub.sent.filter((request) => request.kind === "request");
    expect(requests).toEqual([expect.objectContaining({ type: "plugin", name: "backend" })]);
    expect(control("save-menu", "save")).toMatchObject({ label: "Save…", disabled: false });
  });

  test("sends the request again as the next board opens, where it failed, and saves nothing meanwhile", async () => {
    const warned = expectedWarnings(/The request backend failed/);
    let replies = 0;
    const { stub, control, run, settle } = await started({
      records: seeded(),
      backend: () => {
        replies += 1;
        if (replies === 1) throw new Error("R could not reach the folder.");
        return { backend: ["folder"], url: [ENDPOINT] };
      },
    });

    expect(replies).toBe(1);
    expect(warned).toEqual([expect.stringContaining("R could not reach the folder.")]);
    expect(stub.core.notifications.get().map((n) => n.message)).toEqual([expect.stringContaining("R could not reach the folder.")]);
    expect(control("save-menu", "save")).toMatchObject({ disabled: true });

    await run("workflows", "new");
    await settle();

    expect(replies).toBe(2);
    expect(control("save-menu", "save")).toMatchObject({ disabled: false });
  });

  test("logs a reply that names no backend that it reaches, and makes no client", async () => {
    const errors = expectedErrors(/names no backend that the plugin reaches/);
    const { stub, control } = await started({ records: seeded(), backend: { backend: ["none"], missing: ["sign_in"] } });

    expect(errors).toHaveLength(1);

    expect(stub.logged).toContainEqual(expect.objectContaining({ level: "error", package: "blockr.storage", message: expect.stringContaining('names no backend that the plugin reaches') as unknown }));
    expect(control("save-menu", "save")).toMatchObject({ disabled: true });
  });
});

describe("the controls", () => {
  test("are the workflows menu, the save status and the Save menu, for a board that no record holds", async () => {
    const { controls } = await started({ records: seeded() });

    expect(shape(controls())).toEqual([
      {
        kind: "menu",
        id: "workflows",
        label: "Open",
        items: [
          { kind: "button", id: "open-1", label: "Sales review", tooltip: "sales-review · Saved 5 mins ago", disabled: false },
          { kind: "button", id: "open-2", label: "Q3 cohorts", tooltip: "john/q3-cohorts · Saved 1 hour ago", disabled: false },
          { kind: "button", id: "all", label: "All workflows…" },
          { kind: "button", id: "new", label: "New workflow", disabled: false },
          { kind: "button", id: "new-tab", label: "New in a new tab" },
        ],
      },
      { kind: "status", id: "status", text: "Not saved" },
      {
        kind: "menu",
        id: "save-menu",
        label: "Save",
        items: [{ kind: "button", id: "save", label: "Save…", shortcut: "Mod+S", disabled: false }],
      },
    ]);
  });

  test("name the open record, and give Save, Save as, Download and the version history once it opened", async () => {
    const { control, controls, run, settle } = await started({ records: seeded() });

    await run("workflows", "open-1");
    await settle();

    expect(control("workflows")).toMatchObject({ label: "Open" });
    expect(shape(controls().slice(1))).toEqual([
      { kind: "status", id: "status", text: "5 mins ago", tooltip: "sales-review · Saved at 09:19" },
      {
        kind: "menu",
        id: "save-menu",
        label: "Save",
        items: [
          { kind: "button", id: "save", label: "Save", shortcut: "Mod+S", disabled: false },
          { kind: "button", id: "save-as", label: "Save as new workflow…", shortcut: "Mod+Shift+S", disabled: false },
          { kind: "button", id: "download", label: "Download" },
          {
            kind: "menu",
            id: "versions",
            label: "Version history",
            items: [
              { kind: "button", id: "version-1", label: "5 mins ago (Current)", tooltip: "Saved at 09:19", disabled: true },
              { kind: "button", id: "version-2", label: "2 days ago", tooltip: "Saved at 09:24 on Nov 04, 2026", disabled: false },
              { kind: "button", id: "all-versions", label: "All versions…" },
            ],
          },
        ],
      },
    ]);
  });

  test("put the owner before the key of a record that another user owns, in the save status too", async () => {
    const { control, run, settle } = await started({ records: seeded() });

    await run("workflows", "open-2");
    await settle();

    expect(control("status")).toMatchObject({ text: "1 hour ago", tooltip: "john/q3-cohorts · Saved at 08:24" });
  });

  test("leave the open record out of the menu's rows", async () => {
    const { control, run, settle } = await started({ records: seeded() });
    const rows = (): unknown[] => {
      const menu = control("workflows");
      return menu.kind === "menu" ? shape(menu.items.slice(0, -3)) : [];
    };

    await run("workflows", "open-1");
    await settle();

    expect(rows()).toEqual([{ kind: "button", id: "open-1", label: "Q3 cohorts", tooltip: "john/q3-cohorts · Saved 1 hour ago", disabled: false }]);

    await run("workflows", "open-1");
    await settle();

    expect(control("status")).toMatchObject({ tooltip: "john/q3-cohorts · Saved at 08:24" });
    expect(rows()).toEqual([{ kind: "button", id: "open-1", label: "Sales review", tooltip: "sales-review · Saved 5 mins ago", disabled: false }]);
  });

  test("tell apart by their keys two records whose boards have the same name", async () => {
    const records = seeded();
    records.push({ owner: "jane", key: "sales-review-copy", writable: true, versions: [{ version: "9", saved: before(120), name: "Sales review", board: boardText("Sales review") }] });
    const { control } = await started({ records });

    const menu = control("workflows");
    expect(menu.kind === "menu" ? shape(menu.items.slice(0, -3)) : []).toEqual([
      { kind: "button", id: "open-1", label: "Sales review", tooltip: "sales-review-copy · Saved 2 mins ago", disabled: false },
      { kind: "button", id: "open-2", label: "Sales review", tooltip: "sales-review · Saved 5 mins ago", disabled: false },
      { kind: "button", id: "open-3", label: "Q3 cohorts", tooltip: "john/q3-cohorts · Saved 1 hour ago", disabled: false },
    ]);
  });

  test("label a row by the record's key if the listing gives no name for the record", async () => {
    const records = seeded();
    records.push({ owner: "john", key: "untitled-pin", writable: false, versions: [{ version: "4", saved: before(120), board: boardText("Untitled") }] });
    const { control } = await started({ records });

    const menu = control("workflows");
    expect(menu.kind === "menu" ? shape(menu.items.slice(0, -3)) : []).toEqual([
      { kind: "button", id: "open-1", label: "john/untitled-pin", tooltip: "john/untitled-pin · Saved 2 mins ago", disabled: false },
      { kind: "button", id: "open-2", label: "Sales review", tooltip: "sales-review · Saved 5 mins ago", disabled: false },
      { kind: "button", id: "open-3", label: "Q3 cohorts", tooltip: "john/q3-cohorts · Saved 1 hour ago", disabled: false },
    ]);
  });

  test("hold the ten records of the latest saves other than the open one", async () => {
    const records: StoredRecord[] = Array.from({ length: 12 }, (_, i) => ({
      owner: "jane",
      key: `board-${String(i + 1)}`,
      writable: true,
      versions: [{ version: "1", saved: before((i + 1) * 60), name: `Board ${String(i + 1)}`, board: boardText(`Board ${String(i + 1)}`) }],
    }));
    const { control, run, settle } = await started({ records });
    const labels = (): string[] => {
      const menu = control("workflows");
      if (menu.kind !== "menu") throw new Error("The workflows menu is no menu.");
      expect(menu.items.map((item) => item.id)).toEqual([...Array.from({ length: 10 }, (_, i) => `open-${String(i + 1)}`), "all", "new", "new-tab"]);
      return menu.items.slice(0, 10).map((item) => ("label" in item ? item.label : ""));
    };

    expect(labels()).toEqual(Array.from({ length: 10 }, (_, i) => `Board ${String(i + 1)}`));

    await run("workflows", "open-1");
    await settle();

    expect(control("status")).toMatchObject({ tooltip: "board-1 · Saved at 09:23" });
    expect(labels()).toEqual(Array.from({ length: 10 }, (_, i) => `Board ${String(i + 2)}`));
  });

  test("hold All workflows…, New and New in a new tab alone where the listing fails, with a notification of why", async () => {
    const s = await started({
      records: seeded(),
      client: (backend) => ({ ...backend.client, listRecords: () => Promise.reject(new StorageError("failed", "The folder could not be read.")) }),
    });

    const menu = s.control("workflows");
    expect(menu.kind === "menu" ? menu.items.map((item) => item.id) : []).toEqual(["all", "new", "new-tab"]);
    expect(s.stub.core.notifications.get()).toEqual([
      expect.objectContaining({ severity: "error", message: "The folder could not be read.", source: expect.objectContaining({ code: "failed" }) as unknown }),
    ]);
    expect(errorsLogged(s)).toEqual([]);
  });

  test("log a listing that fails for a fault of code at error, as the cause of what failed, and still tell the user why", async () => {
    const errors = expectedErrors(/Record storage could not list the records/);
    const fault = new TypeError("The reply's records are an object.");
    const s = await started({ records: seeded(), client: (backend) => ({ ...backend.client, listRecords: () => Promise.reject(fault) }) });

    expect(errors).toHaveLength(1);
    expect(errorsLogged(s)).toEqual([{ message: "Record storage could not list the records: The reply's records are an object.", cause: fault }]);
    expect(s.stub.core.notifications.get()).toEqual([
      expect.objectContaining({ severity: "error", message: "The reply's records are an object.", source: expect.objectContaining({ code: "failed" }) as unknown }),
    ]);
  });

  test("tell the user why the backend's capabilities and user failed, and put the owner before every key while no user is known", async () => {
    const s = await started({
      records: seeded(),
      client: (backend) => ({
        ...backend.client,
        capabilities: () => Promise.reject(new StorageError("failed", "The capabilities could not be read.")),
        user: () => Promise.reject(new StorageError("failed", "The user could not be read.")),
      }),
    });

    expect(s.stub.core.notifications.get().map((n) => [n.source.kind === "module" ? n.source.code : "", n.message])).toEqual([
      ["failed", "The capabilities could not be read."],
      ["failed", "The user could not be read."],
    ]);
    expect(s.control("workflows", "open-1")).toMatchObject({ label: "Sales review", tooltip: "jane/sales-review · Saved 5 mins ago" });

    void s.run("save-menu", "save");
    expect(s.chooser.last().choice.taken("sales-review")).toBe(false);
  });

  test("log the backend's capabilities and user that fail for a fault of code at error, and still tell the user why", async () => {
    const errors = expectedErrors(/Record storage could not read the backend's capabilities/, /Record storage could not read who the user is/);
    const capabilitiesFault = new TypeError("The reply of capabilities is no object.");
    const userFault = new TypeError("The reply of user is no object.");
    const s = await started({
      records: seeded(),
      client: (backend) => ({ ...backend.client, capabilities: () => Promise.reject(capabilitiesFault), user: () => Promise.reject(userFault) }),
    });

    expect(errors).toHaveLength(2);
    expect(errorsLogged(s)).toEqual([
      { message: "Record storage could not read the backend's capabilities: The reply of capabilities is no object.", cause: capabilitiesFault },
      { message: "Record storage could not read who the user is: The reply of user is no object.", cause: userFault },
    ]);
    expect(s.stub.core.notifications.get().map((n) => [n.source.kind === "module" ? n.source.code : "", n.message])).toEqual([
      ["failed", "The reply of capabilities is no object."],
      ["failed", "The reply of user is no object."],
    ]);
  });

  // Each case makes the backend one that the plugin does not use, through one
  // of its two calls, and has the other call fail for a fault of code. Each
  // ends with what the plugin's line for the fault says failed.
  const refusedWithFault: [string, (backend: MemoryBackend, fault: Error) => StorageClient, string][] = [
    [
      "refuses the user with unauthorized, while its capabilities fail",
      (backend, fault) => ({
        ...backend.client,
        capabilities: () => Promise.reject(fault),
        user: () => Promise.reject(new StorageError("unauthorized", "Nobody is signed in.")),
      }),
      "Record storage could not read the backend's capabilities",
    ],
    [
      "speaks another version of the storage API, while its user fails",
      (backend, fault) => ({
        ...backend.client,
        capabilities: () => backend.client.capabilities().then((reply) => ({ ...reply, api: 2 })),
        user: () => Promise.reject(fault),
      }),
      "Record storage could not read who the user is",
    ],
  ];

  test.each(refusedWithFault)("log the fault of the other call at error if the backend %s", async (_, client, failed) => {
    const errors = expectedErrors(new RegExp(failed));
    const fault = new TypeError("The reply is no object.");
    const s = await started({ records: seeded(), client: (backend) => client(backend, fault) });

    expect(errors).toHaveLength(1);
    expect(errorsLogged(s)).toEqual([{ message: `${failed}: The reply is no object.`, cause: fault }]);
  });

  test("keep the listing of the latest call, whatever order the replies come in", async () => {
    const first = deferred<ListRecordsReply>();
    let calls = 0;
    const s = await started({
      records: seeded(),
      client: (backend) => ({
        ...backend.client,
        listRecords: () => {
          calls += 1;
          return calls === 1 ? first.promise : backend.client.listRecords();
        },
      }),
    });

    const saving = s.run("save-menu", "save");
    await s.chooser.pick("iris-review");
    await saving;
    await s.settle();
    first.resolve({ records: [] });
    await s.settle();

    expect(calls).toBe(2);
    const menu = s.control("workflows");
    expect(menu.kind === "menu" ? menu.items.map((item) => ("label" in item ? item.label : "")) : []).toEqual([
      "Sales review",
      "Q3 cohorts",
      "All workflows…",
      "New workflow",
      "New in a new tab",
    ]);
  });

  test("leave out the version history where the backend keeps no versions", async () => {
    const { has, run, settle } = await started({
      records: seeded(),
      client: (backend) => ({
        ...backend.client,
        capabilities: () => Promise.resolve({ api: 1, saving: true, versioning: false, sharing: false, visibility: false, user_discovery: false, group_discovery: false }),
      }),
    });

    await run("workflows", "open-1");
    await settle();

    expect(has("save-menu", "download")).toBe(true);
    expect(has("save-menu", "versions")).toBe(false);
  });

  test("follow the avatar with the initials of a user who signed in to a service, with the user's name as its tooltip", async () => {
    const { controls } = await started({ records: seeded(), backend: { backend: ["service"], url: ["https://example.com/storage"] } });

    expect(controls().at(-1)).toEqual({ kind: "status", id: "avatar", text: "JD", tooltip: "Jane Doe" });
  });

  test("give an avatar on Connect, and none in the folder backend or for a user without a name", async () => {
    const connect = await started({ records: seeded(), backend: { backend: ["connect"], url: [ENDPOINT] } });
    expect(connect.has("avatar")).toBe(true);
    stopAll();

    const folder = await started({ records: seeded() });
    expect(folder.has("avatar")).toBe(false);
    stopAll();

    const nameless = await started({ records: seeded(), backend: { backend: ["service"], url: ["https://example.com/storage"] }, user: { owner: "jane", name: "" } });
    expect(nameless.has("avatar")).toBe(false);
  });

  test("leave out under the load lock what opens a board, the workflows menu and the version history, while the save status names the record", async () => {
    const { chooser, control, controls, has, run, settle } = await started({ records: seeded(), load: true });

    expect(controls().map((item) => item.id)).toEqual(["status", "save-menu"]);

    const saving = run("save-menu", "save");
    await chooser.pick("fixed-board");
    await saving;
    await settle();

    expect(controls().map((item) => item.id)).toEqual(["status", "save-menu"]);
    expect(control("status")).toEqual({ kind: "status", id: "status", text: "Just now", tooltip: "fixed-board · Saved at 09:24" });
    expect(has("save-menu", "download")).toBe(true);
    expect(has("save-menu", "versions")).toBe(false);
  });

  test("call back each minute while a frontend listens, so that the save status says how long ago anew", () => {
    vi.useFakeTimers();
    try {
      const { storage } = recordStorage();
      const listener = vi.fn();
      const stop = storage.subscribe?.(listener);

      vi.advanceTimersByTime(60_000);
      expect(listener).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(120_000);
      expect(listener).toHaveBeenCalledTimes(3);

      const other = vi.fn();
      const stopOther = storage.subscribe?.(other);
      stop?.();
      vi.advanceTimersByTime(60_000);
      expect(listener).toHaveBeenCalledTimes(3);
      expect(other).toHaveBeenCalledTimes(1);

      stopOther?.();
      vi.advanceTimersByTime(60_000);
      expect(other).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
