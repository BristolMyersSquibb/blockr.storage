// The page's URL, which names the open record in `id`, `user` and `version`:
// what the URL names, the URL with a record or without one, and how the plugin
// keeps the URL in step with the open record, on blockr.core's CoreApi for
// tests, as a record opens, as a save adds a version, on New and wherever the
// plugin drops the record
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-url).
// The backend is one in memory, whose user is jane. It keeps jane's
// sales-review, saved 5 minutes ago and 2 days ago, and john's q3-cohorts,
// saved an hour ago, which jane may open but not save to.

import { expectedErrors } from "@blockr/ui/stubs";
import { afterEach, describe, expect, test } from "vitest";
import type { AddVersionReply } from "../client/index.ts";
import { before, boardText, deferred, PAGE, started, stopAll } from "../testing/index.ts";
import type { Started, StartedOptions, StoredRecord } from "../testing/index.ts";
import { namedRecord, withoutRecord, withRecord } from "./url.ts";

afterEach(() => {
  stopAll();
});

const APP = "https://example.com/app/";

describe("namedRecord()", () => {
  test.each([
    ["the key alone", "?id=sales-review&view=main", { key: "sales-review" }],
    ["the key, the owner and the version", "?view=main&id=q3-cohorts&user=john&version=3", { key: "q3-cohorts", owner: "john", version: "3" }],
    ["an empty owner and version as missing", "?id=sales-review&user=&version=", { key: "sales-review" }],
    ["the key decoded", "?id=caf%C3%A9%20review", { key: "café review" }],
  ])("reads %s", (_, query, named) => {
    expect(namedRecord(`${APP}${query}`)).toEqual(named);
  });

  test.each([
    ["no query", ""],
    ["no id", "?user=john&version=3&view=main"],
    ["an empty id", "?id=&user=john"],
    ["today's board_name alone", "?board_name=sales-review"],
    ["today's new and recover", "?new=a1b2c3&recover=blockr-draft-1"],
  ])("names no record for %s", (_, query) => {
    expect(namedRecord(`${APP}${query}`)).toBeUndefined();
  });
});

describe("withRecord()", () => {
  test("replaces the record's parameters where they are, and keeps every other", () => {
    expect(withRecord(`${APP}?id=sales-review&view=main&version=7`, { key: "q3-cohorts", owner: "john", version: "3" })).toBe(
      `${APP}?id=q3-cohorts&view=main&version=3&user=john`,
    );
  });

  test("leaves out the owner and the version that the record lacks", () => {
    expect(withRecord(`${APP}?id=q3-cohorts&user=john&version=3&view=main`, { key: "sales-review" })).toBe(`${APP}?id=sales-review&view=main`);
  });

  test("keeps today's parameters that the plugin does not read, and the fragment", () => {
    expect(withRecord(`${APP}?board_name=old&new=a1b2c3&recover=blockr-draft-1#top`, { key: "sales-review" })).toBe(
      `${APP}?board_name=old&new=a1b2c3&recover=blockr-draft-1&id=sales-review#top`,
    );
  });

  test("gives back the URL as it was, if it names the record already", () => {
    const href = `${APP}?view=sales%20view&id=sales-review`;

    expect(withRecord(href, { key: "sales-review" })).toBe(href);
  });

  test("encodes the key", () => {
    expect(withRecord(APP, { key: "café review" })).toBe(`${APP}?id=caf%C3%A9+review`);
  });
});

describe("withoutRecord()", () => {
  test("drops the parameters that name a record, and keeps every other", () => {
    expect(withoutRecord(`${APP}?id=sales-review&user=jane&version=7&view=main`)).toBe(`${APP}?view=main`);
  });

  test("leaves a URL that names no record as it is", () => {
    expect(withoutRecord(APP)).toBe(APP);
    expect(withoutRecord(`${APP}?view=sales%20view`)).toBe(`${APP}?view=sales%20view`);
  });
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

// Starts the plugin on the app's page, whose URL names the dock's view and no
// record unless the test gives a query.
function startedAt(query?: string, options: StartedOptions = {}): Promise<Started> {
  return started({ records: seeded(), ...options, ...(query === undefined ? {} : { url: `${APP}${query}` }) });
}

// Opens the button at the path of ids given, as the user would, and waits for
// what follows.
async function press(s: Started, ...ids: readonly string[]): Promise<void> {
  await s.run(...ids);
  await s.settle();
}

// Saves through the key chooser under the key given.
async function saveUnder(s: Started, key: string, ...ids: readonly string[]): Promise<void> {
  const saving = s.run(...ids);
  await s.chooser.pick(key);
  await saving;
  await s.settle();
}

describe("the URL as a record opens", () => {
  test("names the record of a row of the workflows menu by its key and its owner", async () => {
    const s = await startedAt();
    expect(s.url()).toBe(PAGE);

    await press(s, "workflows", "open-1");
    expect(s.url()).toBe(`${APP}?view=main&id=sales-review&user=jane`);

    // The menu leaves the open record out, so q3-cohorts is now its first row.
    await press(s, "workflows", "open-1");
    expect(s.url()).toBe(`${APP}?view=main&id=q3-cohorts&user=john`);
    expect(s.replaced).toEqual([`${APP}?view=main&id=sales-review&user=jane`, `${APP}?view=main&id=q3-cohorts&user=john`]);
  });

  test("names the version that the user picked in the version history, and drops it when the user opens a record from the menu", async () => {
    const s = await startedAt();
    await press(s, "workflows", "open-1");

    await press(s, "save-menu", "versions", "version-2");
    expect(s.url()).toBe(`${APP}?view=main&id=sales-review&user=jane&version=6`);

    await press(s, "save-menu", "versions", "version-1");
    expect(s.url()).toBe(`${APP}?view=main&id=sales-review&user=jane&version=7`);

    // The menu leaves the open record out, so its first row is q3-cohorts.
    await press(s, "workflows", "open-1");
    expect(s.url()).toBe(`${APP}?view=main&id=q3-cohorts&user=john`);
  });

  test("names the user as the owner of the record that the URL names without one, once the record opens", async () => {
    const s = await startedAt("?id=sales-review&view=main");

    expect(s.stub.core.store.board().name).toBe("Sales review");
    expect(s.url()).toBe(`${APP}?id=sales-review&view=main&user=jane`);
    expect(s.replaced).toEqual([`${APP}?id=sales-review&view=main&user=jane`]);
  });

  test("keeps the owner that the URL names if the user owns the record", async () => {
    const s = await startedAt("?id=sales-review&user=jane&view=main");

    expect(s.stub.core.store.board().name).toBe("Sales review");
    expect(s.url()).toBe(`${APP}?id=sales-review&user=jane&view=main`);
    expect(s.replaced).toEqual([]);
  });

  test("stays as it was if a record does not open", async () => {
    const s = await startedAt();
    await press(s, "workflows", "open-1");
    s.backend.records.splice(1, 1);

    await press(s, "workflows", "open-1");

    expect(s.stub.core.store.board().name).toBe("Sales review");
    expect(s.url()).toBe(`${APP}?view=main&id=sales-review&user=jane`);
  });
});

describe("the URL as a save adds a version", () => {
  test("drops the version that the user picked, at the next save", async () => {
    const s = await startedAt("?id=sales-review&version=6&view=main");
    s.stub.core.store.apply({ name: "Sales review, revised" });

    await press(s, "save-menu", "save");

    expect(s.url()).toBe(`${APP}?id=sales-review&view=main&user=jane`);
  });

  test("keeps the version that the user picked if a save adds none", async () => {
    const s = await startedAt("?id=sales-review&version=6&view=main");

    await s.run("save-menu", "save");

    expect(s.url()).toBe(`${APP}?id=sales-review&version=6&view=main&user=jane`);
  });

  test("keeps the owner when the user saves to another user's record", async () => {
    const records = seeded();
    const cohorts = records[1];
    if (cohorts !== undefined) cohorts.writable = true;
    const s = await startedAt("?id=q3-cohorts&user=john&version=3", { records });
    s.stub.core.store.apply({ name: "Q3 cohorts, revised" });

    await press(s, "save-menu", "save");

    expect(s.url()).toBe(`${APP}?id=q3-cohorts&user=john`);
  });

  test("names the record that a first save creates", async () => {
    const s = await startedAt();

    await saveUnder(s, "iris-review", "save-menu", "save");

    expect(s.url()).toBe(`${APP}?view=main&id=iris-review&user=jane`);
  });

  test("moves to the record that Save as new workflow creates, which the user owns", async () => {
    const s = await startedAt("?id=q3-cohorts&user=john&view=main");

    await saveUnder(s, "q3-cohorts-copy", "save-menu", "save-as");

    expect(s.url()).toBe(`${APP}?id=q3-cohorts-copy&user=jane&view=main`);
  });

  test("names no record if a save ends after a board opened without the plugin's call", async () => {
    const adding = deferred<AddVersionReply>();
    const s = await startedAt("?id=sales-review&view=main", { client: (backend) => ({ ...backend.client, addVersion: () => adding.promise }) });
    s.stub.core.store.apply({ name: "Sales review, revised" });

    const saving = s.run("save-menu", "save");
    await s.stub.core.store.open(boardText("Elsewhere"));
    await s.settle();
    expect(s.url()).toBe(PAGE);

    adding.resolve({ version: "8", saved: before(0) });
    await saving;
    await s.settle();

    expect(s.url()).toBe(PAGE);
  });
});

describe("the URL as the plugin drops the record", () => {
  test("drops the record on New, and keeps every other parameter", async () => {
    const s = await startedAt("?board_name=old&id=q3-cohorts&user=john&version=3&view=main");

    await press(s, "workflows", "new");

    expect(s.stub.core.store.board().name).toBe("Iris review");
    expect(s.url()).toBe(`${APP}?board_name=old&view=main`);
  });

  test("drops on New the record that did not load", async () => {
    expectedErrors(/The load\(\) of the storage plugin/);
    const s = await startedAt("?id=gone&view=main");
    expect(s.url()).toBe(`${APP}?id=gone&view=main`);

    await press(s, "workflows", "new");

    expect(s.url()).toBe(`${APP}?view=main`);
  });

  test("drops the record if a save finds it deleted, and names the record that the key chooser then creates", async () => {
    const s = await startedAt("?id=sales-review&view=main");
    s.backend.records.splice(0, 1);
    s.stub.core.store.apply({ name: "Sales review, revised" });

    const saving = s.run("save-menu", "save");
    await s.settle();
    expect(s.url()).toBe(`${APP}?view=main`);

    await s.chooser.pick("sales-review");
    await saving;
    await s.settle();
    expect(s.url()).toBe(`${APP}?view=main&id=sales-review&user=jane`);
  });

  test("drops the record when a board opens without the plugin's call", async () => {
    const s = await startedAt("?id=sales-review&view=main");

    await s.stub.core.store.open(boardText("Elsewhere"));
    await s.settle();

    expect(s.url()).toBe(`${APP}?view=main`);
  });
});

describe("the URL under the load lock", () => {
  test("stays as it is, whatever the plugin opens or saves", async () => {
    const s = await startedAt("?id=q3-cohorts&user=john&view=main", { load: true });

    await saveUnder(s, "fixed-board", "save-menu", "save");
    s.stub.core.store.apply({ name: "Fixed board, revised" });
    await press(s, "save-menu", "save");

    expect(s.has("workflows")).toBe(false);
    expect(s.control("status")).toMatchObject({ tooltip: "fixed-board · Saved at 09:24" });
    expect(s.url()).toBe(`${APP}?id=q3-cohorts&user=john&view=main`);
    expect(s.replaced).toEqual([]);
  });

  test("stays as it is when a board opens without the plugin's call", async () => {
    const s = await startedAt("?id=q3-cohorts&view=main", { load: true });

    await s.stub.core.store.open();
    await s.settle();

    expect(s.url()).toBe(`${APP}?id=q3-cohorts&view=main`);
  });
});
