// "Share…" in Record storage's Save menu, on blockr.core's CoreApi for tests
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-controls):
// it follows "Version history" where the backend's capabilities give sharing
// or visibility and the user owns the open record, and opens the sharing
// settings of that record, which close as the next board opens. A change that
// fails after the settings closed raises a notification.
// The backend is one in memory, whose user is jane. It keeps jane's
// sales-review, saved 5 minutes ago, and john's q3-cohorts, saved an hour ago,
// to which john lets jane save.

import type { Notification } from "@blockr/core";
import { afterEach, describe, expect, test } from "vitest";
import { expectedErrors } from "@blockr/ui/stubs";
import { StorageError } from "../client/index.ts";
import { before, boardText, started, stopAll } from "../testing/index.ts";
import type { Started, StoredRecord } from "../testing/index.ts";

afterEach(() => {
  stopAll();
});

// The records that the backend keeps as each test starts.
function seeded(): StoredRecord[] {
  return [
    { owner: "jane", key: "sales-review", writable: true, versions: [{ version: "7", saved: before(300), name: "Sales review", board: boardText("Sales review") }] },
    { owner: "john", key: "q3-cohorts", writable: true, versions: [{ version: "3", saved: before(3600), name: "Q3 cohorts", board: boardText("Q3 cohorts") }] },
  ];
}

// Every capability of sharing, as Connect gives them.
const SHARING = { sharing: true, visibility: true, user_discovery: true, group_discovery: true };

// The notifications of Record storage that hold, by their codes, messages and
// severities. Those that R, core or another plugin raised do not count.
function notices(of: Started): { code: string; message: string; severity: string }[] {
  return of.stub.core.notifications.get().flatMap((n: Notification) =>
    n.source.kind === "module" && "plugin" in n.source.module.object && n.source.module.object.plugin === of.plugin
      ? [{ code: n.source.code, message: n.message, severity: n.severity }]
      : [],
  );
}

// The ids of the Save menu's items.
function saveMenu(s: Started): string[] {
  const menu = s.control("save-menu");
  return menu.kind === "menu" ? menu.items.map((item) => item.id) : [];
}

// Opens the row of the workflows menu given, sales-review as open-1 and
// q3-cohorts as open-2.
async function opened(s: Started, row: "open-1" | "open-2"): Promise<void> {
  await s.run("workflows", row);
  await s.settle();
}

describe("Share…", () => {
  test("follows Version history in the Save menu, where the backend shares and the user owns the open record", async () => {
    const s = await started({ records: seeded(), capabilities: SHARING });
    await opened(s, "open-1");

    expect(saveMenu(s)).toEqual(["save", "save-as", "download", "versions", "share"]);
    expect(s.control("save-menu", "share")).toMatchObject({ kind: "button", label: "Share…" });
  });

  test.each([{ sharing: true }, { visibility: true }])("shows where the capabilities give %j alone", async (capabilities) => {
    const s = await started({ records: seeded(), capabilities });
    await opened(s, "open-1");

    expect(s.has("save-menu", "share")).toBe(true);
  });

  test("does not show where the capabilities give neither sharing nor visibility, as the folder backend's do", async () => {
    const s = await started({ records: seeded(), capabilities: { user_discovery: true, group_discovery: true } });
    await opened(s, "open-1");

    expect(saveMenu(s)).toEqual(["save", "save-as", "download", "versions"]);
  });

  test("does not show for a record that another user owns, even one that the user may save to", async () => {
    const s = await started({ records: seeded(), capabilities: SHARING });
    await opened(s, "open-2");

    expect(s.control("status")).toMatchObject({ tooltip: "john/q3-cohorts · Saved at 08:24" });
    expect(s.has("save-menu", "share")).toBe(false);
  });

  test("does not show while no record holds the board", async () => {
    const s = await started({ records: seeded(), capabilities: SHARING });

    expect(saveMenu(s)).toEqual(["save"]);
  });

  test("does not show where the backend did not say who the user is", async () => {
    const s = await started({
      records: seeded(),
      capabilities: SHARING,
      client: (backend) => ({ ...backend.client, user: () => Promise.reject(new StorageError("failed", "The backend could not say who you are.")) }),
    });
    await opened(s, "open-1");

    expect(s.has("save-menu", "share")).toBe(false);
  });

  test("stays under the load lock, for the record that a save created", async () => {
    const s = await started({ records: seeded(), capabilities: SHARING, load: true });
    void s.run("save-menu", "save");
    await s.settle();
    await s.chooser.pick("iris-review");
    await s.settle();

    expect(saveMenu(s)).toEqual(["save", "save-as", "download", "share"]);
  });

  test("opens the sharing settings of the open record, through the plugin's client, with the backend's capabilities", async () => {
    const s = await started({ records: seeded(), capabilities: SHARING });
    await opened(s, "open-1");

    void s.run("save-menu", "share");

    expect(s.sharings).toHaveLength(1);
    const [settings] = s.sharings;
    expect(settings?.sharing).toMatchObject({ owner: "jane", key: "sales-review", capabilities: SHARING });
    expect(settings?.sharing.client).toBe(s.backend.client);
    expect(settings?.signal.aborted).toBe(false);
  });

  test("hands the sharing settings the log of blockr.storage", async () => {
    const errors = expectedErrors(/could not change who can open sales-review/);
    const s = await started({ records: seeded(), capabilities: SHARING });
    await opened(s, "open-1");
    void s.run("save-menu", "share");

    s.sharings[0]?.sharing.log.error(new Error("The sharing settings could not change who can open sales-review: share is not a function"));

    expect(errors).toHaveLength(1);
    expect(s.stub.logged).toContainEqual(expect.objectContaining({ level: "error", package: "blockr.storage", message: expect.stringContaining("could not change who can open sales-review") as unknown }));
  });

  test("closes the sharing settings as the next board opens", async () => {
    const s = await started({ records: seeded(), capabilities: SHARING });
    await opened(s, "open-1");
    void s.run("save-menu", "share");

    await s.run("workflows", "new");
    await s.settle();

    expect(s.sharings[0]?.signal.aborted).toBe(true);
  });

  test("raises a change that fails after the settings closed, which holds until the user opens them again", async () => {
    const s = await started({ records: seeded(), capabilities: SHARING });
    await opened(s, "open-1");
    void s.run("save-menu", "share");

    s.sharings[0]?.sharing.onFailureAfterClose(new StorageError("forbidden", "You may not share jane/sales-review."));

    expect(notices(s)).toEqual([
      { code: "forbidden", message: "Your change to the sharing settings of sales-review failed. You may not share jane/sales-review.", severity: "error" },
    ]);

    void s.run("save-menu", "share");

    expect(s.sharings).toHaveLength(2);
    expect(notices(s)).toEqual([]);
  });
});
