// Record storage on blockr.core's CoreApi for tests, if it has no backend or
// if the backend saves nothing
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#without-a-backend).
// The plugin has no backend if a service refuses the user with
// unauthorized, since nobody is signed in to it, or if the backend speaks
// another version of the storage API. Its controls are then New, Open, which
// opens a file, and Save, which downloads one, with a status that says why no
// records show. If the backend saves nothing, the controls list and open
// records as with a backend, while Save downloads a file.
// The backend is one in memory, whose user is jane. It keeps jane's
// sales-review, saved 5 minutes ago and 2 days ago, and john's q3-cohorts,
// saved an hour ago.

import type { Json, Notification, StorageControl } from "@blockr/core";
import { HELLO } from "@blockr/core/stubs";
import { expectedErrors, picking } from "@blockr/ui/stubs";
import { afterEach, describe, expect, test, vi } from "vitest";
import { StorageError } from "../client/index.ts";
import type { CapabilitiesReply, StorageClient } from "../client/index.ts";
import { before, boardText, started, stopAll } from "../testing/index.ts";
import type { MemoryBackend, Started, StoredRecord } from "../testing/index.ts";

afterEach(() => {
  stopAll();
  vi.restoreAllMocks();
});

// R's reply to the request backend for a service.
const SERVICE: Json = { backend: ["service"], url: ["https://example.com/storage"] };

// The URL of the service's sign-in.
const SIGN_IN = "https://example.com/sign-in";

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

// The name of the file that Save downloads, by the id of the fixture's board
// and the time of NOW.
const FILE = "brisk_otter_2026-11-06_09-24-30.json";

// The records that the backend keeps as each test starts.
function seeded(): StoredRecord[] {
  return [
    {
      owner: "jane",
      key: "sales-review",
      writable: true,
      versions: [
        { version: "7", saved: before(300), board: boardText("Sales review") },
        { version: "6", saved: before(2 * 86400), board: boardText("Sales review, first draft") },
      ],
    },
    { owner: "john", key: "q3-cohorts", writable: false, versions: [{ version: "3", saved: before(3600), board: boardText("Q3 cohorts") }] },
  ];
}

// A service in front of the backend in memory that refuses every call that
// needs a user with unauthorized, with the URL of its sign-in if one is
// given, until the user signs in. It answers capabilities without a user,
// unless `everything` is true. It records the method of each call.
function service(signIn?: string, everything = false): {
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
              return Promise.reject(new StorageError("unauthorized", "Sign in to open and save workflows.", signIn));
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
// severities, with the code of a notification that core raised itself too.
function notices(of: Started): { code: string; message: string; severity: string }[] {
  return of.stub.core.notifications.get().map((n: Notification) => ({
    code: n.source.kind === "r" ? "r" : n.source.code,
    message: n.message,
    severity: n.severity,
  }));
}

// The files that the browser downloads from now on, by their names and their
// contents, as the test plays the browser's download.
function downloads(): { readonly name: string; readonly blob: Blob }[] {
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
  return files;
}

// The text of a file that the user picks, which holds the board of the
// fixture under the name given.
function file(name: string): File {
  return new File([boardText(name)], "board.json", { type: "application/json" });
}

describe("a service that refuses the user", () => {
  test("gives New, Open and Save, then a status that names the missing sign-in, and neither lists records nor raises a notification", async () => {
    const svc = service();
    const s = await started({ records: seeded(), backend: SERVICE, client: svc.client });

    expect(shape(s.controls())).toEqual([
      { kind: "button", id: "new", label: "New workflow", disabled: false },
      { kind: "button", id: "open", label: "Open", tooltip: "Open a workflow from a file", disabled: false },
      { kind: "button", id: "save", label: "Save", tooltip: "Download the workflow as a file", shortcut: "Mod+S", disabled: false },
      { kind: "status", id: "status", text: "Not signed in", tooltip: "Sign in to the storage service to open and save workflows." },
    ]);
    expect(svc.calls).toEqual(["capabilities", "user"]);
    expect(notices(s)).toEqual([]);
  });

  test("gives a button Sign in after the status if the service gave its sign-in, which opens it in a new tab before it awaits anything", async () => {
    const svc = service(SIGN_IN);
    const s = await started({ records: seeded(), backend: SERVICE, client: svc.client });

    expect(s.controls().map((control) => control.id)).toEqual(["new", "open", "save", "status", "sign-in"]);
    expect(s.control("sign-in")).toMatchObject({ kind: "button", label: "Sign in" });

    const running = s.run("sign-in");
    expect(s.opened).toEqual([SIGN_IN]);
    await running;
  });

  test("asks the backend again as the user comes back to the page, and gives back the records and the controls once the user signed in", async () => {
    const svc = service(SIGN_IN);
    const s = await started({ records: seeded(), backend: SERVICE, client: svc.client });

    // The plugin asks nothing when the page turns hidden, as the user leaves
    // it to sign in.
    const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await s.settle();
    expect(svc.calls).toEqual(["capabilities", "user"]);
    hidden.mockRestore();

    // The window's focus tells the plugin that the user came back, and so does
    // the page's turning visible. If both come at once, it asks once.
    s.comeBack();
    document.dispatchEvent(new Event("visibilitychange"));
    await s.settle();
    expect(svc.calls).toEqual(["capabilities", "user", "capabilities", "user"]);
    document.dispatchEvent(new Event("visibilitychange"));
    await s.settle();
    expect(svc.calls).toHaveLength(6);
    expect(s.control("status")).toMatchObject({ text: "Not signed in" });

    svc.signIn();
    s.comeBack();
    await s.settle();

    expect(svc.calls.slice(6)).toEqual(["capabilities", "user", "listRecords"]);
    expect(s.controls().map((control) => control.id)).toEqual(["workflows", "status", "save-menu", "avatar"]);
    expect(s.control("workflows", "open-1")).toMatchObject({ label: "sales-review" });
    expect(s.control("status")).toMatchObject({ text: "Not saved" });
    expect(s.control("avatar")).toMatchObject({ text: "JD" });

    // Once the backend knows the user, the plugin asks nothing more as the user
    // comes back.
    s.comeBack();
    await s.settle();
    expect(svc.calls).toHaveLength(9);
    expect(notices(s)).toEqual([]);
  });

  test("does not raise a notification if the service refuses its capabilities too, and asks them again as the user comes back", async () => {
    const svc = service(SIGN_IN, true);
    const s = await started({ records: seeded(), backend: SERVICE, client: svc.client });

    expect(s.control("status")).toMatchObject({ text: "Not signed in" });
    expect(notices(s)).toEqual([]);

    svc.signIn();
    s.comeBack();
    await s.settle();

    expect(svc.calls).toEqual(["capabilities", "user", "capabilities", "user", "listRecords"]);
    expect(s.control("workflows", "open-1")).toMatchObject({ label: "sales-review" });
    expect(notices(s)).toEqual([]);
  });

  test("Save downloads the board's file, as core's Save does, named by the board's id and the time", async () => {
    const s = await started({ records: seeded(), backend: SERVICE, client: service().client });
    s.stub.core.store.apply({ name: "Iris review, revised" });
    const files = downloads();

    await s.run("save");

    expect(files.map((saved) => saved.name)).toEqual([FILE]);
    await expect(files[0]?.blob.text()).resolves.toBe(s.stub.core.store.save());
    expect(notices(s)).toEqual([]);
  });

  test("Save tells the user why the board did not save, and logs why", async () => {
    const errors = expectedErrors(/The browser refused the download/);
    const s = await started({ records: seeded(), backend: SERVICE, client: service().client });
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
      throw new Error("The browser refused the download.");
    });

    await s.run("save");

    expect(notices(s)).toEqual([{ code: "board_save_failed", message: "The browser refused the download.", severity: "error" }]);
    expect(errors).toHaveLength(1);
    expect(s.stub.logged).toContainEqual(expect.objectContaining({ level: "error", package: "blockr.storage" }));
  });

  test("Open opens the board in the file that the user picks, and opens nothing if the user does not pick a file", async () => {
    const s = await started({ records: seeded(), backend: SERVICE, client: service().client });

    const cancelled = picking(undefined);
    await s.run("open");
    expect(cancelled).toEqual([{ accept: ".json,application/json", connected: true }]);
    expect(s.stub.core.store.board().name).toBe("Iris review");

    vi.restoreAllMocks();
    picking(file("Sales review"));
    await s.run("open");
    await s.settle();

    expect(s.stub.core.store.board().name).toBe("Sales review");
    expect(s.controls().map((control) => control.id)).toEqual(["new", "open", "save", "status"]);
    expect(notices(s)).toEqual([]);
  });

  test("Open leaves the board as it was if the store refuses a file of today's stack, which core tells the user of", async () => {
    const s = await started({ records: seeded(), backend: SERVICE, client: service().client });
    // A board of today's stack has no format.
    const today = Object.fromEntries(Object.entries(HELLO.board).filter(([name]) => name !== "format"));
    picking(new File([JSON.stringify(today)], "today.json", { type: "application/json" }));

    await s.run("open");
    await s.settle();

    expect(s.stub.core.store.board().name).toBe("Iris review");
    expect(notices(s)).toEqual([{ code: "board_open_failed", message: expect.stringContaining("The store refused to open the board") as string, severity: "error" }]);
    expect(s.control("open")).toMatchObject({ disabled: false });
  });

  test("Open tells the user why it cannot read the file that the user picks, and logs why", async () => {
    const errors = expectedErrors(/The file could not be read/);
    const s = await started({ records: seeded(), backend: SERVICE, client: service().client });
    const unread = file("Sales review");
    unread.text = () => Promise.reject(new Error("The file could not be read."));
    picking(unread);

    await s.run("open");

    expect(notices(s)).toEqual([{ code: "board_open_failed", message: "The file could not be read.", severity: "error" }]);
    expect(errors).toHaveLength(1);
    expect(s.stub.core.store.board().name).toBe("Iris review");
  });

  test("New workflow opens the board that R sent, and the plugin still asks again as the user comes back once boards opened", async () => {
    const svc = service();
    const s = await started({ records: seeded(), backend: SERVICE, client: svc.client });
    picking(file("Sales review"));
    await s.run("open");
    await s.settle();

    await s.run("new");
    await s.settle();

    expect(s.stub.core.store.board().name).toBe("Iris review");

    svc.signIn();
    s.comeBack();
    await s.settle();
    expect(s.control("workflows", "open-1")).toMatchObject({ label: "sales-review" });
  });

  test("leaves out New and Open under the load lock, since they open a board", async () => {
    const s = await started({ records: seeded(), backend: SERVICE, client: service(SIGN_IN).client, load: true });

    expect(s.controls().map((control) => control.id)).toEqual(["save", "status", "sign-in"]);
  });
});

describe("a backend that speaks another version of the storage API", () => {
  test("names both versions in a notification and in the status's tooltip, and does not list records", async () => {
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

    const message = "The storage service speaks version 2 of the storage API, but this app speaks version 1.";
    expect(notices(s)).toEqual([{ code: "unsupported_api", message, severity: "error" }]);
    expect(shape(s.controls())).toEqual([
      { kind: "button", id: "new", label: "New workflow", disabled: false },
      { kind: "button", id: "open", label: "Open", tooltip: "Open a workflow from a file", disabled: false },
      { kind: "button", id: "save", label: "Save", tooltip: "Download the workflow as a file", shortcut: "Mod+S", disabled: false },
      { kind: "status", id: "status", text: "Storage unavailable", tooltip: message },
    ]);
    expect(calls).toEqual([]);

    s.comeBack();
    await s.settle();
    expect(calls).toEqual([]);
  });
});

describe("a backend that saves nothing", () => {
  // Starts the plugin on a backend that saves nothing, and
  // opens the record of the row given of the workflows menu, if one is given.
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

  test("lists and opens records as with a backend, and says that the user may open them but not save them", async () => {
    const s = await readOnly();

    expect(s.control("workflows", "open-1")).toMatchObject({ label: "sales-review" });
    expect(s.control("status")).toEqual({ kind: "status", id: "status", text: "Read-only", tooltip: "You may open workflows here but not save them." });
    expect(shape([s.control("save-menu")])).toEqual([
      {
        kind: "menu",
        id: "save-menu",
        label: "Save",
        items: [{ kind: "button", id: "save", label: "Save", tooltip: "Download the workflow as a file", shortcut: "Mod+S", disabled: false }],
      },
    ]);

    await s.run("workflows", "open-1");
    await s.settle();

    expect(s.control("workflows")).toMatchObject({ label: "sales-review" });
    const menu = s.control("save-menu");
    expect(menu.kind === "menu" ? menu.items.map((item) => item.id) : []).toEqual(["save", "download", "versions"]);
  });

  test("Save downloads the board's file, whichever record is open, and adds no version", async () => {
    for (const row of ["open-1", "open-2"]) {
      const s = await readOnly(row);
      s.stub.core.store.apply({ name: "Revised" });
      const files = downloads();

      await s.run("save-menu", "save");

      expect(files.map((saved) => saved.name)).toEqual([FILE]);
      await expect(files[0]?.blob.text()).resolves.toBe(s.stub.core.store.save());
      expect(s.backend.records.map((record) => record.versions.length)).toEqual([2, 1]);
      expect(s.chooser.opened).toEqual([]);
      expect(notices(s)).toEqual([]);
      stopAll();
      vi.restoreAllMocks();
    }
  });

  test("Save downloads the board's file if no record holds the board, and asks for no key", async () => {
    const s = await readOnly();
    const files = downloads();

    await s.run("save-menu", "save");

    expect(files.map((saved) => saved.name)).toEqual([FILE]);
    expect(s.chooser.opened).toEqual([]);
  });
});
