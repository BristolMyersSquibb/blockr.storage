// Record storage's storage.load() on blockr.core's CoreApi for tests, as the
// page starts with a URL: a URL that names a record has the plugin read its
// version through read_version and resolve with the version's board, which
// core opens in place of the board that R sent, while a URL that names none,
// or a record that does not load, leaves core to open R's
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#opening).
// The plugin reads the record only from a backend that it uses, once the
// backend has answered its capabilities and user.
// The backend is one in memory, whose user is jane. It keeps jane's
// sales-review, saved 5 minutes ago and 2 days ago, and john's q3-cohorts,
// saved an hour ago and 3 days ago, which jane may open but not save to.

import type { Json } from "@blockr/core";
import { expectedErrors, expectedWarnings } from "@blockr/ui/stubs";
import { afterEach, describe, expect, test } from "vitest";
import { StorageError } from "../client/index.ts";
import type { ReadVersionArgs, StorageClient } from "../client/index.ts";
import { before, boardText, deferred, FOLDER, ownNotifications, started, stopAll } from "../testing/index.ts";
import type { MemoryBackend, Started, StartedOptions, StoredRecord } from "../testing/index.ts";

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
    {
      owner: "john",
      key: "q3-cohorts",
      writable: false,
      versions: [
        { version: "3", saved: before(3600), name: "Q3 cohorts", board: boardText("Q3 cohorts") },
        { version: "2", saved: before(3 * 86400), name: "Q3 cohorts, first draft", board: boardText("Q3 cohorts, first draft") },
      ],
    },
  ];
}

// Starts the plugin on a page whose URL has the query given, and records the
// args of each call to read_version.
async function startedAt(query: string, options: StartedOptions = {}): Promise<Started & { readonly reads: readonly ReadVersionArgs[] }> {
  const reads: ReadVersionArgs[] = [];
  const client = options.client;
  const s = await started({
    records: seeded(),
    ...options,
    url: `https://example.com/app/${query}`,
    client: (backend: MemoryBackend): StorageClient => {
      const made = client?.(backend) ?? backend.client;
      return {
        ...made,
        readVersion: (args) => {
          reads.push(args);
          return made.readVersion(args);
        },
      };
    },
  });
  return { ...s, reads };
}

// The labels of the rows of the version history.
function history(s: Started): string[] {
  const menu = s.control("save-menu", "versions");
  return menu.kind === "menu" ? menu.items.map((item) => ("label" in item ? item.label : "")) : [];
}

describe("a URL that names a record", () => {
  test("opens the latest version of the user's record in place of the board that R sent, and holds the record as open", async () => {
    const s = await startedAt("?id=sales-review&view=main");

    expect(s.reads).toEqual([{ owner: "jane", key: "sales-review" }]);
    expect(s.stub.core.store.board().name).toBe("Sales review");
    expect(s.stub.sent.filter((request) => request.kind === "hello")).toHaveLength(1);
    expect(s.control("status")).toMatchObject({ text: "5 mins ago", tooltip: "sales-review · Saved at 09:19" });
    expect(history(s)).toEqual(["5 mins ago (Current)", "2 days ago", "All versions…"]);
    expect(ownNotifications(s)).toEqual([]);
    expect(s.url()).toBe("https://example.com/app/?id=sales-review&view=main&user=jane");
    expect(s.replaced).toEqual(["https://example.com/app/?id=sales-review&view=main&user=jane"]);
  });

  test("adds no version if the user saves the board as it opened", async () => {
    const s = await startedAt("?id=sales-review");

    await s.run("save-menu", "save");

    expect(s.backend.records[0]?.versions).toHaveLength(2);
    expect(ownNotifications(s)).toEqual([{ kind: "module", code: "no_changes", message: "No changes to save", severity: "message" }]);
  });

  test("opens the version that the URL names of the owner that it names", async () => {
    const s = await startedAt("?id=q3-cohorts&user=john&version=2&view=main");

    expect(s.reads).toEqual([{ owner: "john", key: "q3-cohorts", version: "2" }]);
    expect(s.stub.core.store.board().name).toBe("Q3 cohorts, first draft");
    expect(s.control("status")).toMatchObject({ text: "3 days ago", tooltip: "john/q3-cohorts · Saved at 09:24 on Nov 03, 2026" });
    expect(history(s)).toEqual(["1 hour ago", "3 days ago (Current)", "All versions…"]);
    expect(s.url()).toBe("https://example.com/app/?id=q3-cohorts&user=john&version=2&view=main");
  });

  test("waits for R's reply to the request backend before it reads the record", async () => {
    const reply = deferred<Json>();
    let reads = 0;
    const starting = started({
      records: seeded(),
      url: "https://example.com/app/?id=sales-review",
      backend: () => reply.promise,
      client: (backend) => ({
        ...backend.client,
        readVersion: (args) => {
          reads += 1;
          return backend.client.readVersion(args);
        },
      }),
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reads).toBe(0);

    reply.resolve(FOLDER);
    const s = await starting;

    expect(reads).toBe(1);
    expect(s.stub.core.store.board().name).toBe("Sales review");
  });

  test("waits for the backend's capabilities and user before it reads the record, even if the URL names the owner", async () => {
    const capable = deferred<undefined>();
    const whom = deferred<undefined>();
    let reads = 0;
    const starting = started({
      records: seeded(),
      url: "https://example.com/app/?id=sales-review&user=jane",
      client: (backend) => ({
        ...backend.client,
        capabilities: () => capable.promise.then(() => backend.client.capabilities()),
        user: () => whom.promise.then(() => backend.client.user()),
        readVersion: (args) => {
          reads += 1;
          return backend.client.readVersion(args);
        },
      }),
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reads).toBe(0);

    whom.resolve(undefined);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reads).toBe(0);

    capable.resolve(undefined);
    const s = await starting;

    expect(reads).toBe(1);
    expect(s.stub.core.store.board().name).toBe("Sales review");
  });

  test("opens the record of the owner that the URL names, even if the backend's user fails", async () => {
    const s = await startedAt("?id=sales-review&user=jane", {
      client: (backend) => ({ ...backend.client, user: () => Promise.reject(new StorageError("failed", "The user could not be read.")) }),
    });

    expect(s.reads).toEqual([{ owner: "jane", key: "sales-review" }]);
    expect(s.stub.core.store.board().name).toBe("Sales review");
    expect(s.control("status")).toMatchObject({ tooltip: "jane/sales-review · Saved at 09:19" });
    expect(ownNotifications(s)).toEqual([{ kind: "module", code: "failed", message: "The user could not be read.", severity: "error" }]);
    expect(s.url()).toBe("https://example.com/app/?id=sales-review&user=jane");
  });

  test("leaves the parameters of today's URLs that it does not read in the URL", async () => {
    const s = await startedAt("?id=sales-review&new=a1b2c3&recover=blockr-draft-1&board_name=other");

    expect(s.stub.core.store.board().name).toBe("Sales review");
    expect(s.url()).toBe("https://example.com/app/?id=sales-review&new=a1b2c3&recover=blockr-draft-1&board_name=other&user=jane");
  });
});

describe("a record that does not load", () => {
  // What core's notification says before the reason that load() rejects
  // with, and what core logs.
  const FAILED = 'The load() of the storage plugin "record_storage_plugin of blockr.storage" failed, so core opens the board that R sent: ';
  const LOGGED = /The load\(\) of the storage plugin/;

  // How the record fails to load, the URL's query, and the reason that core's
  // notification gives.
  const cases: [string, string, StartedOptions, string][] = [
    ["the backend replies not_found", "?id=gone", {}, "No workflow jane/gone exists."],
    ["the record lacks the version", "?id=sales-review&version=99", {}, "No workflow jane/sales-review exists."],
    [
      "the backend fails",
      "?id=q3-cohorts&user=john",
      { client: (backend) => ({ ...backend.client, readVersion: () => Promise.reject(new StorageError("failed", "The backend could not be reached.")) }) },
      "The backend could not be reached.",
    ],
  ];

  test.each(cases)("opens the board that R sent if %s, tells the user why, and holds no record", async (_, query, options, why) => {
    const errors = expectedErrors(LOGGED);
    const s = await startedAt(query, options);

    expect(s.stub.core.store.board().name).toBe("Iris review");
    expect(errors).toHaveLength(1);
    expect(ownNotifications(s)).toEqual([{ kind: "core", code: "board_open_failed", message: `${FAILED}${why}`, severity: "error" }]);
    expect(s.control("status")).toMatchObject({ text: "Not saved" });
    expect(s.url()).toBe(`https://example.com/app/${query}`);
    expect(s.replaced).toEqual([]);
  });

  test("asks for a key at the next save, rather than adding the board that R sent to the record", async () => {
    expectedErrors(LOGGED);
    const s = await startedAt("?id=sales-review&version=99");

    const saving = s.run("save-menu", "save");

    expect(s.chooser.opened).toHaveLength(1);
    expect(s.backend.records[0]?.versions).toHaveLength(2);
    s.chooser.last().close(false);
    await saving;
  });

  test("holds no record if the store refuses the version's board, as one of today's stack, which core tells the user, and asks for a key at the next save", async () => {
    const errors = expectedErrors(/The store refused to open the board/);
    const s = await startedAt("?id=sales-review", {
      client: (backend) => ({ ...backend.client, readVersion: () => Promise.resolve({ version: "7", saved: before(300), board: '{ "blocks": {} }' }) }),
    });

    expect(s.stub.core.store.board().name).toBe("Iris review");
    expect(errors).toHaveLength(1);
    expect(ownNotifications(s)).toEqual([
      {
        kind: "core",
        code: "board_open_failed",
        message: expect.stringMatching(/^The board that the storage plugin "record_storage_plugin of blockr\.storage" named did not open, so core opens the board that R sent: .+/) as unknown,
        severity: "error",
      },
    ]);
    expect(s.control("status")).toMatchObject({ text: "Not saved" });
    expect(s.url()).toBe("https://example.com/app/?id=sales-review");
    expect(s.replaced).toEqual([]);

    const saving = s.run("save-menu", "save");

    expect(s.chooser.opened).toHaveLength(1);
    expect(s.backend.records[0]?.versions).toHaveLength(2);
    s.chooser.last().close(false);
    await saving;
  });

  // How the backend comes to be one that the plugin does not use, and the
  // error that the plugin raises, whose message core's notification gives.
  const unused: [string, (backend: MemoryBackend) => StorageClient, { code: string; message: string }][] = [
    [
      "speaks another version of the storage API",
      (backend) => ({ ...backend.client, capabilities: () => backend.client.capabilities().then((reply) => ({ ...reply, api: 2 })) }),
      { code: "api_mismatch", message: "The storage service speaks version 2 of the storage API, but this app speaks version 1." },
    ],
    [
      "refuses the user with unauthorized",
      (backend) => ({ ...backend.client, user: () => Promise.reject(new StorageError("unauthorized", "Nobody is signed in.")) }),
      { code: "unauthorized", message: "Nobody is signed in." },
    ],
  ];

  test.each(unused)("opens the board that R sent, and reads nothing, if the backend %s, with the plugin's reason", async (_, client, raised) => {
    const errors = expectedErrors(LOGGED);
    const s = await startedAt("?id=sales-review&user=jane", { client });

    expect(errors).toHaveLength(1);
    expect(s.stub.core.store.board().name).toBe("Iris review");
    expect(s.reads).toEqual([]);
    expect(ownNotifications(s)).toEqual([
      { kind: "module", ...raised, severity: "error" },
      { kind: "core", code: "board_open_failed", message: `${FAILED}${raised.message}`, severity: "error" },
    ]);
  });

  test("opens the board that R sent if the backend's user fails and the URL names no owner", async () => {
    const errors = expectedErrors(LOGGED);
    const s = await startedAt("?id=sales-review", {
      client: (backend) => ({ ...backend.client, user: () => Promise.reject(new StorageError("failed", "The user could not be read.")) }),
    });

    expect(errors).toHaveLength(1);
    expect(s.stub.core.store.board().name).toBe("Iris review");
    expect(s.reads).toEqual([]);
    expect(ownNotifications(s)).toEqual([
      { kind: "module", code: "failed", message: "The user could not be read.", severity: "error" },
      { kind: "core", code: "board_open_failed", message: `${FAILED}The backend did not say who the user is.`, severity: "error" },
    ]);
  });

  test("opens the board that R sent if the plugin reaches no backend", async () => {
    const errors = expectedErrors(LOGGED, /names no backend that the plugin reaches/);
    const s = await startedAt("?id=sales-review", { backend: { backend: ["none"], missing: ["sign_in"] } });

    expect(errors).toHaveLength(2);
    expect(s.stub.core.store.board().name).toBe("Iris review");
    expect(ownNotifications(s)).toEqual([{ kind: "core", code: "board_open_failed", message: `${FAILED}The plugin reaches no backend.`, severity: "error" }]);
  });

  test("opens the board that R sent if the request backend fails", async () => {
    const errors = expectedErrors(LOGGED);
    expectedWarnings(/The request backend failed/);
    const s = await startedAt("?id=sales-review", {
      backend: () => {
        throw new Error("R could not reach the folder.");
      },
    });

    expect(errors).toHaveLength(1);
    expect(s.stub.core.store.board().name).toBe("Iris review");
    expect(ownNotifications(s)).toEqual([
      { kind: "r", message: expect.stringContaining("R could not reach the folder.") as unknown, severity: "error" },
      { kind: "core", code: "board_open_failed", message: `${FAILED}The plugin reaches no backend.`, severity: "error" },
    ]);
  });
});

describe("a URL that names no record", () => {
  test("resolves at once, before R replies to the request backend, so that core opens the board that R sent", async () => {
    const reply = deferred<Json>();
    const s = await startedAt("?view=main", { backend: () => reply.promise, wait: false });

    expect(s.stub.core.store.board().name).toBe("Iris review");
    reply.resolve(FOLDER);
    await s.settle();

    expect(s.reads).toEqual([]);
    expect(s.control("status")).toMatchObject({ text: "Not saved" });
    expect(s.url()).toBe("https://example.com/app/?view=main");
    expect(s.replaced).toEqual([]);
  });

  test.each(["?board_name=sales-review", "?id=&user=jane&version=7", "?new=a1b2c3", "?recover=blockr-draft-1", "?recover"])(
    "opens the board that R sent for %s, and leaves the URL as it is",
    async (query) => {
      const s = await startedAt(query);

      expect(s.reads).toEqual([]);
      expect(s.stub.core.store.board().name).toBe("Iris review");
      expect(s.url()).toBe(`https://example.com/app/${query}`);
    },
  );
});

describe("the load lock", () => {
  test("has core call no load(), so that the page opens the board that R sent, and the plugin takes no record from the URL", async () => {
    const s = await startedAt("?id=sales-review&view=main", { load: true });

    expect(s.reads).toEqual([]);
    expect(s.stub.core.store.board().name).toBe("Iris review");
    expect(s.has("workflows")).toBe(false);
    expect(s.control("status")).toMatchObject({ text: "Not saved" });
    expect(s.control("save-menu", "save")).toMatchObject({ label: "Save…" });
    expect(s.url()).toBe("https://example.com/app/?id=sales-review&view=main");
  });
});
