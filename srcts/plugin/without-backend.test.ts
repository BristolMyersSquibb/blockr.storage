// Record storage on blockr.core's CoreApi for tests, with a backend that it
// does not use, and with a backend that saves nothing
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#without-a-backend).
// The plugin does not use a backend that speaks another version of the
// storage API, or a service that refuses the user with unauthorized as the
// plugin starts. It tells the user why, lists no records and greys out Save,
// and sends the request backend again as the next board opens. If the
// backend saves nothing, the controls list and open records as with a
// backend, while both saves grey out.
// The backend is one in memory, whose user is jane. It keeps jane's
// sales-review, saved 5 minutes ago and 2 days ago, and john's q3-cohorts,
// saved an hour ago.

import type { Json, Notification, StorageControl } from "@blockr/core";
import { afterEach, describe, expect, test } from "vitest";
import { StorageError } from "../client/index.ts";
import type { CapabilitiesReply, StorageClient } from "../client/index.ts";
import { before, boardText, started, stopAll } from "../testing/index.ts";
import type { MemoryBackend, Started, StoredRecord } from "../testing/index.ts";

afterEach(() => {
  stopAll();
});

// R's reply to the request backend for a service.
const SERVICE: Json = { backend: ["service"], url: ["https://example.com/storage"] };

// The capabilities of the backend in memory.
const CAPABILITIES: CapabilitiesReply = {
  api: 1,
  saving: true,
  versioning: true,
  sharing: false,
  visibility: false,
  user_discovery: false,
  group_discovery: false,
};

// What the service says as it refuses the user.
const REFUSED = { code: "unauthorized", message: "Sign in to open and save workflows.", severity: "error" };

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

// A service in front of the backend in memory that refuses every call that
// needs a user with unauthorized, until the user signs in. It answers
// capabilities without a user, unless `everything` is true. It records the
// method of each call.
function service(everything = false): {
  readonly client: (backend: MemoryBackend) => StorageClient;
  readonly calls: readonly string[];
  readonly signIn: () => void;
} {
  const calls: string[] = [];
  let signedIn = false;
  return {
    calls,
    signIn: () => {
      signedIn = true;
    },
    client: (backend) =>
      new Proxy(backend.client, {
        get(target, name, receiver) {
          const method: unknown = Reflect.get(target, name, receiver);
          if (typeof method !== "function") return method;
          return (...args: unknown[]): unknown => {
            calls.push(String(name));
            if (!signedIn && (everything || name !== "capabilities")) {
              return Promise.reject(new StorageError("unauthorized", REFUSED.message));
            }
            return Reflect.apply(method, target, args);
          };
        },
      }),
  };
}

// The controls as plain data, with each run() left out, for an overview.
function shape(controls: readonly StorageControl[]): unknown[] {
  return controls.map((control) => {
    if (control.kind === "menu") return { ...control, items: shape(control.items) };
    if (control.kind === "button") return Object.fromEntries(Object.entries(control).filter(([name]) => name !== "run"));
    return control;
  });
}

// The notifications that hold, by their codes, their messages and their
// severities.
function notices(of: Started): { code: string; message: string; severity: string }[] {
  return of.stub.core.notifications.get().map((n: Notification) => ({
    code: n.source.kind === "r" ? "r" : n.source.code,
    message: n.message,
    severity: n.severity,
  }));
}

// The controls of a plugin that lists no records and greys out Save.
const UNUSED = [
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
  { kind: "status", id: "status", text: "Not saved" },
  { kind: "menu", id: "save-menu", label: "Save", items: [{ kind: "button", id: "save", label: "Save…", shortcut: "Mod+S", disabled: true }] },
];

describe("a service that refuses the user", () => {
  test("tells the user why, lists no records, and greys out Save, which its shortcut does not run either", async () => {
    const svc = service();
    const s = await started({ records: seeded(), backend: SERVICE, client: svc.client });

    expect(notices(s)).toEqual([REFUSED]);
    expect(shape(s.controls())).toEqual(UNUSED);
    expect(svc.calls).toEqual(["capabilities", "user"]);

    await s.run("save-menu", "save");
    await s.settle();

    expect(s.chooser.opened).toEqual([]);
    expect(svc.calls).toEqual(["capabilities", "user"]);
  });

  test("raises one error if the service refuses its capabilities too", async () => {
    const s = await started({ records: seeded(), backend: SERVICE, client: service(true).client });

    expect(notices(s)).toEqual([REFUSED]);
    expect(shape(s.controls())).toEqual(UNUSED);
  });

  test("sends the request backend again as the next board opens, and uses the backend once the service knows the user", async () => {
    let replies = 0;
    const svc = service();
    const s = await started({
      records: seeded(),
      backend: () => {
        replies += 1;
        return SERVICE;
      },
      client: svc.client,
    });

    await s.run("workflows", "new");
    await s.settle();

    // Core withdrew the error as the board opened, and the plugin raised it
    // again.
    expect(replies).toBe(2);
    expect(notices(s)).toEqual([REFUSED]);
    expect(shape(s.controls())).toEqual(UNUSED);

    svc.signIn();
    await s.run("workflows", "new");
    await s.settle();

    expect(replies).toBe(3);
    expect(svc.calls.slice(4)).toEqual(["capabilities", "user", "listRecords"]);
    expect(notices(s)).toEqual([]);
    expect(s.control("workflows", "open-1")).toMatchObject({ label: "Sales review" });
    expect(s.control("save-menu", "save")).toMatchObject({ disabled: false });
    expect(s.control("avatar")).toMatchObject({ text: "JD" });
  });
});

describe("a backend that speaks another version of the storage API", () => {
  test("names both versions in an error, lists no records and greys out Save, and tells the user again as the next board opens", async () => {
    const calls: string[] = [];
    const s = await started({
      records: seeded(),
      backend: SERVICE,
      client: (backend) => ({
        ...backend.client,
        capabilities: () => Promise.resolve({ ...CAPABILITIES, api: 2 }),
        listRecords: () => {
          calls.push("listRecords");
          return backend.client.listRecords();
        },
      }),
    });

    const mismatch = {
      code: "api_mismatch",
      message: "The storage service speaks version 2 of the storage API, but this app speaks version 1.",
      severity: "error",
    };
    expect(notices(s)).toEqual([mismatch]);
    expect(shape(s.controls())).toEqual(UNUSED);

    await s.run("workflows", "new");
    await s.settle();

    expect(notices(s)).toEqual([mismatch]);
    expect(calls).toEqual([]);
  });
});

describe("a backend that saves nothing", () => {
  // Starts the plugin on a backend that saves nothing, and opens the record of
  // the row given of the workflows menu, if one is given.
  async function readOnly(row?: string): Promise<Started> {
    const s = await started({
      records: seeded(),
      client: (backend) => ({ ...backend.client, capabilities: () => Promise.resolve({ ...CAPABILITIES, saving: false }) }),
    });
    if (row !== undefined) {
      await s.run("workflows", row);
      await s.settle();
    }
    return s;
  }

  test("lists and opens records as with a backend, says that the user may open them but not save them, and greys out both saves", async () => {
    const s = await readOnly();

    expect(s.control("workflows", "open-1")).toMatchObject({ label: "Sales review" });
    expect(s.control("status")).toEqual({ kind: "status", id: "status", text: "Read-only", tooltip: "You may open workflows here but not save them." });
    expect(s.control("save-menu", "save")).toMatchObject({ label: "Save…", disabled: true });

    await s.run("workflows", "open-1");
    await s.settle();

    expect(s.stub.core.store.board().name).toBe("Sales review");
    const menu = s.control("save-menu");
    expect(menu.kind === "menu" ? menu.items.map((item) => item.id) : []).toEqual(["save", "save-as", "download", "versions"]);
    expect(s.control("save-menu", "save")).toMatchObject({ label: "Save", disabled: true });
    expect(s.control("save-menu", "save-as")).toMatchObject({ disabled: true });
    expect(s.control("status")).toEqual({
      kind: "status",
      id: "status",
      text: "Read-only",
      tooltip: "sales-review · Saved at 09:19. You may open workflows here but not save them.",
    });
  });

  test("saves nothing and asks for no key, whichever record is open, although the shortcuts run both saves", async () => {
    for (const row of [undefined, "open-1", "open-2"]) {
      const s = await readOnly(row);
      s.stub.core.store.apply({ name: "Revised" });

      await s.run("save-menu", "save");
      if (row !== undefined) await s.run("save-menu", "save-as");
      await s.settle();

      expect(s.backend.records.map((record) => record.versions.length)).toEqual([2, 1]);
      expect(s.chooser.opened).toEqual([]);
      expect(notices(s)).toEqual([]);
      stopAll();
    }
  });
});
