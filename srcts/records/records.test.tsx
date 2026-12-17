// The dialog of records, which "All workflows…" opens, and the dialog of
// versions, which "All versions…" opens, driven as the user would, through
// Record storage on blockr.core's CoreApi for tests, with a backend in memory
// in the place of the client's
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-dialogs).
// The backend's user is jane. As each test starts, it keeps jane's
// sales-review, saved 5 minutes ago and 2 days ago, and john's q3-cohorts,
// saved an hour ago, which jane may open but not save to.

import type { JsonBoard, Notification } from "@blockr/core";
import { strFromU8, unzipSync } from "fflate";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { expectedErrors } from "@blockr/ui/stubs";
import { find, openDialog, pointerPress, press, rowCheckbox, rows, step, toggle, type } from "@blockr/ui/stubs";
import { StorageError } from "../client/index.ts";
import { before, boardText, deferred, errorsLogged, started, stopAll } from "../testing/index.ts";
import type { Started, StartedOptions, StoredRecord } from "../testing/index.ts";

// The observers that watch the end of a table's rows now, as React Aria's
// TableLoadMoreItem makes them through the browser's IntersectionObserver,
// which each test plays, since happy-dom leaves it out.
const watching = new Set<{ readonly report: IntersectionObserverCallback; readonly observer: IntersectionObserver }>();

beforeEach(() => {
  watching.clear();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      readonly #entry: { readonly report: IntersectionObserverCallback; readonly observer: IntersectionObserver };
      constructor(report: IntersectionObserverCallback) {
        this.#entry = { report, observer: this as unknown as IntersectionObserver };
      }
      observe(): void {
        watching.add(this.#entry);
      }
      unobserve(): void {
        watching.delete(this.#entry);
      }
      disconnect(): void {
        watching.delete(this.#entry);
      }
      takeRecords(): [] {
        return [];
      }
    },
  );
});

afterEach(async () => {
  // Closes the dialogs that a test left open, as the plugin's signal aborts,
  // before the page's body empties.
  await step(() => {
    stopAll();
  });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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

// Records of jane's, board-1 to board-n, the latest save first.
function many(n: number): StoredRecord[] {
  return Array.from({ length: n }, (_, i) => ({
    owner: "jane",
    key: `board-${String(i + 1)}`,
    writable: true,
    versions: [{ version: "1", saved: before((i + 1) * 60), name: `Board ${String(i + 1)}`, board: boardText(`Board ${String(i + 1)}`) }],
  }));
}

// Waits for what R, the backend and the plugin answer, and for what React
// draws in turn.
async function settle(s: Started): Promise<void> {
  await act(() => s.settle());
}

// Starts the plugin, opens the record of the workflows menu's row given, if
// one is given, and runs the button at the path given, which opens a dialog.
// It gives the plugin, and the promise that the button's run() returns, which
// resolves when the dialog closes.
async function opening(options: StartedOptions, row: string | undefined, ...path: readonly string[]): Promise<Started & { readonly closed: Promise<void> }> {
  const s = await started({ records: seeded(), ...options });
  if (row !== undefined) {
    await s.run("workflows", row);
    await s.settle();
  }
  let closed: Promise<void> = Promise.resolve();
  await step(() => {
    closed = s.run(...path);
  });
  await settle(s);
  return { ...s, closed };
}

// Opens the dialog of records through "All workflows…", once the record of
// the workflows menu's row given is open, if one is given.
function browsing(options: StartedOptions = {}, row?: string): Promise<Started & { readonly closed: Promise<void> }> {
  return opening(options, row, "workflows", "all");
}

// Opens the record of the workflows menu's row given, sales-review unless
// given, and then the dialog of versions through "All versions…".
function browsingVersions(options: StartedOptions = {}, row = "open-1"): Promise<Started & { readonly closed: Promise<void> }> {
  return opening(options, row, "save-menu", "versions", "all-versions");
}

// The title of the dialog that is open.
function title(): string | undefined {
  return document.getElementById(openDialog().getAttribute("aria-labelledby") ?? "")?.textContent;
}

// The texts of a cell, one for each element in it that holds text of its own,
// in the order of the document, such as the name of a record's board and then
// the record's key.
function texts(cell: Element): string[] {
  return [cell, ...cell.querySelectorAll("*")]
    .map((el) => [...el.childNodes].map((node) => (node instanceof Text ? node.data : "")).join("").trim())
    .filter((text) => text !== "");
}

// The rows of the table, each by the texts of its cells: the name of the
// record's board above the record's label, or the label alone if the record
// has no name, or the version, then how long ago it was saved, and Load where
// the row has it.
function shown(): string[][] {
  return rows(openDialog()).map((row) => [...row.querySelectorAll('[role="rowheader"], [role="gridcell"]')].flatMap(texts));
}

// The row whose first cell says the text given, such as a record's label.
function row(text: string): HTMLElement {
  const found = rows(openDialog()).find((el) => {
    const header = el.querySelector('[role="rowheader"]');
    return header !== null && texts(header).includes(text);
  });
  if (found === undefined) throw new Error(`The table holds no row ${text}.`);
  return found;
}

// What a row holds besides its texts: the names of its buttons and links, as
// assistive technology reads them, without the button that expands it.
function actions(el: HTMLElement): string[] {
  return [...el.querySelectorAll("button, a")]
    .map((part) => part.getAttribute("aria-label") ?? part.textContent.trim())
    .filter((name) => !/^(Show|Hide) the versions/.test(name));
}

// The element in the dialog that assistive technology names as given.
function named(label: string, within: ParentNode = openDialog()): HTMLElement {
  return find(within, `[aria-label="${label}"]`);
}

// The button of the dialog, or of the dialog that asks before a delete, whose
// text is the one given.
function button(label: string, within: ParentNode = openDialog()): HTMLElement {
  const found = [...within.querySelectorAll<HTMLElement>("button")].find((el) => el.textContent.trim() === label);
  if (found === undefined) throw new Error(`Found no button ${label}.`);
  return found;
}

// The dialog that asks before a delete, or null while none is open.
function asking(): HTMLElement | null {
  return document.querySelector('[role="alertdialog"]');
}

// The notifications that the plugin holds, by their codes, their messages and
// how serious they are. Those of core, of R and of other plugins do not count.
function notices(s: Started): { code: string; message: string; severity: string }[] {
  return s.stub.core.notifications
    .get()
    .flatMap((n: Notification) =>
      n.source.kind === "module" && "plugin" in n.source.module.object && n.source.module.object.plugin === s.plugin
        ? [{ code: n.source.code, message: n.message, severity: n.severity }]
        : [],
    );
}

// Presses the button named as given, which asks before a delete, confirms
// the delete, and waits for what follows.
async function confirmDelete(s: Started, label: string): Promise<void> {
  await pointerPress(named(label));
  const dialog = asking();
  if (dialog === null) throw new Error("No dialog asks.");
  await pointerPress(button("Delete", dialog));
  await settle(s);
}

// Scrolls the table to its end, as the user does: each observer that watches
// the end of the rows reports that it came into view.
function scrollToEnd(): Promise<void> {
  return step(() => {
    for (const { report, observer } of [...watching]) report([{ isIntersecting: true } as IntersectionObserverEntry], observer);
  });
}

// The files that the browser downloads, by their names, with their contents.
function downloads(): { name: string; blob: Blob }[] {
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

// The names and the texts of the files of a zip file, in order, read back
// with fflate, which wrote it.
async function unzipped(blob: Blob): Promise<Record<string, string>> {
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  return Object.fromEntries(Object.entries(files).map(([name, data]) => [name, strFromU8(data)]));
}

// Plays the browser's file picker, in which the user picks the files given as
// a file input is clicked, as blockr.ui's picking() does with one file. It
// gives the inputs clicked, in order.
function pickingFiles(files: readonly File[]): { readonly clicked: HTMLInputElement[] } {
  const clicked: HTMLInputElement[] = [];
  vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (this: HTMLInputElement) {
    clicked.push(this);
    Object.defineProperty(this, "files", { value: files, configurable: true });
    this.dispatchEvent(new Event("change", { bubbles: true }));
  });
  return { clicked };
}

// A JSON file, as the user picks it, with the text given.
function file(name: string, text: string): File {
  return new File([text], name, { type: "application/json" });
}

describe("opening the dialog", () => {
  test("All workflows… opens the dialog of records, which lists the records again", async () => {
    const s = await started({ records: seeded() });
    const listed = vi.spyOn(s.backend.client, "listRecords");
    s.backend.records.push({ owner: "jane", key: "iris", writable: true, versions: [{ version: "1", saved: before(60), name: "Iris", board: boardText("Iris") }] });

    await step(() => {
      void s.run("workflows", "all");
    });
    await settle(s);

    expect(title()).toBe("All workflows");
    expect(listed).toHaveBeenCalledTimes(1);
    expect(shown()).toEqual([
      ["Iris", "iris", "1 min ago", "Load"],
      ["Sales review", "sales-review", "5 mins ago", "Load"],
      ["Q3 cohorts", "john/q3-cohorts", "1 hour ago", "Load"],
    ]);
  });

  test("shows the listing that the plugin holds until the new one comes, and says where none came", async () => {
    // The backend answers the plugin's first listing, and holds each later one
    // until the test fails it.
    let holds = false;
    let fail: (() => void) | undefined;
    const s = await started({
      records: seeded(),
      client: (backend) => ({
        ...backend.client,
        listRecords: () =>
          holds
            ? new Promise((_, reject) => {
                fail = () => {
                  reject(new StorageError("failed", "The folder could not be read."));
                };
              })
            : backend.client.listRecords(),
      }),
    });
    holds = true;
    await step(() => {
      void s.run("workflows", "all");
    });
    await settle(s);

    expect(shown().map(([first]) => first)).toEqual(["Sales review", "Q3 cohorts"]);

    await step(() => {
      fail?.();
    });
    await settle(s);

    expect(shown()).toEqual([]);
    expect(openDialog().textContent).toContain("The workflows could not be listed. The folder could not be read.");
    expect(notices(s)).toEqual([{ code: "failed", message: "The folder could not be read.", severity: "error" }]);
  });

  test("says that it waits for the listing while the plugin has no client yet", async () => {
    let reply: ((value: { backend: string[]; url: string[] }) => void) | undefined;
    const s = await started({
      records: seeded(),
      backend: () =>
        new Promise((resolve) => {
          reply = resolve;
        }),
      wait: false,
    });
    await step(() => {
      void s.run("workflows", "all");
    });

    expect(openDialog().textContent).toContain("Listing the workflows…");

    await step(() => {
      reply?.({ backend: ["folder"], url: ["session/0123abcd/dataobj/blockr-storage?w=&nonce=1f2e3d"] });
    });
    await settle(s);

    expect(shown().map(([first]) => first)).toEqual(["Sales review", "Q3 cohorts"]);
  });

  test("says that it waits for the listing until the backend has answered as the plugin starts, and shows Upload from then on", async () => {
    // The backend holds its reply to user until the test lets it go.
    const answered = deferred<undefined>();
    const s = await started({
      records: seeded(),
      client: (backend) => ({ ...backend.client, user: () => answered.promise.then(() => backend.client.user()) }),
    });
    await step(() => {
      void s.run("workflows", "all");
    });
    await settle(s);

    expect(openDialog().textContent).toContain("Listing the workflows…");
    expect([...openDialog().querySelectorAll("button")].map((el) => el.textContent.trim())).not.toContain("Upload");

    await step(() => {
      answered.resolve(undefined);
    });
    await settle(s);

    expect(shown().map(([first]) => first)).toEqual(["Sales review", "Q3 cohorts"]);
    expect([...openDialog().querySelectorAll("button")].map((el) => el.textContent.trim())).toContain("Upload");
  });

  test("shows no workflow and leaves out Upload if the plugin does not use the backend, and says why", async () => {
    await browsing({ client: (backend) => ({ ...backend.client, user: () => Promise.reject(new StorageError("unauthorized", "Sign in again.")) }) });

    expect(shown()).toEqual([]);
    expect(openDialog().textContent).toContain("The workflows could not be listed. Sign in again.");
    expect([...openDialog().querySelectorAll("button")].map((el) => el.textContent.trim())).not.toContain("Upload");
  });

  test("says why no workflow shows if R's reply names no backend that the plugin reaches, rather than waiting", async () => {
    const errors = expectedErrors(/names no backend that the plugin reaches/);
    const s = await started({ records: seeded(), backend: { backend: ["none"], url: ["x"] }, wait: false });
    await settle(s);

    await step(() => {
      void s.run("workflows", "all");
    });
    await settle(s);

    expect(errors).toHaveLength(1);
    expect(openDialog().textContent).not.toContain("Listing the workflows…");
    expect(openDialog().textContent).toContain("The workflows could not be listed. R's reply to the request backend");
  });

  test("says where no workflow is saved yet", async () => {
    await browsing({ records: [] });

    expect(openDialog().textContent).toContain("No workflows saved yet.");
  });

  test("closes as the user presses Close, and the control's run() resolves", async () => {
    const s = await browsing();

    await pointerPress(button("Close"));
    await s.closed;

    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  test("clears the search as the user presses Escape, and closes at the next Escape", async () => {
    const s = await browsing();
    const field = find(openDialog(), "input", HTMLInputElement);
    await step(() => {
      type(field, "q3");
    });

    await step(() => {
      press(field, "Escape");
    });

    expect(field.value).toBe("");
    expect(shown()).toHaveLength(2);

    await step(() => {
      press(field, "Escape");
    });
    await s.closed;

    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  test("closes as the next board opens", async () => {
    const s = await browsing();

    await act(async () => {
      await s.stub.core.store.open(boardText("Elsewhere"));
    });
    await settle(s);
    await s.closed;

    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  test("opens once at a time", async () => {
    const s = await browsing();

    await step(() => {
      void s.run("workflows", "all");
    });
    await settle(s);

    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  });
});

describe("the search", () => {
  test("filters the records by the names of their boards, their keys and their owners, ignoring case", async () => {
    await browsing();
    const field = find(openDialog(), "input", HTMLInputElement);

    await step(() => {
      type(field, "q3 C");
    });
    expect(shown().map(([first]) => first)).toEqual(["Q3 cohorts"]);

    await step(() => {
      type(field, "Q3-c");
    });
    expect(shown().map(([first]) => first)).toEqual(["Q3 cohorts"]);

    await step(() => {
      type(field, "JANE");
    });
    expect(shown().map(([first]) => first)).toEqual(["Sales review"]);

    await step(() => {
      type(field, "zzz");
    });
    expect(shown()).toEqual([]);
    expect(openDialog().textContent).toContain("No workflow matches “zzz”.");

    await step(() => {
      type(field, "");
    });
    expect(shown().map(([first]) => first)).toEqual(["Sales review", "Q3 cohorts"]);
  });

  // Records of jane's, John's and jürgen's, the latest save first.
  const owners = (): StoredRecord[] =>
    [
      { owner: "jane", key: "Sales-Review" },
      { owner: "John", key: "q3-cohorts" },
      { owner: "jane", key: "iris" },
      { owner: "jürgen", key: "Café-übersicht" },
    ].map((record, i) => ({
      ...record,
      writable: record.owner === "jane",
      versions: [{ version: "1", saved: before((i + 1) * 60), board: boardText(record.key) }],
    }));

  test.each([
    ["", ["Sales-Review", "John/q3-cohorts", "iris", "jürgen/Café-übersicht"]],
    ["  ", ["Sales-Review", "John/q3-cohorts", "iris", "jürgen/Café-übersicht"]],
    ["sales", ["Sales-Review"]],
    ["REVIEW", ["Sales-Review"]],
    ["john", ["John/q3-cohorts"]],
    [" JANE ", ["Sales-Review", "iris"]],
    ["jurgen", ["jürgen/Café-übersicht"]],
    ["cafe", ["jürgen/Café-übersicht"]],
    ["UBERSICHT", ["jürgen/Café-übersicht"]],
    ["john/q3", []],
    ["zzz", []],
  ])("leaves, for %j, the records whose key or owner holds it, ignoring case and accents, in order", async (query, labels) => {
    await browsing({ records: owners() });

    await step(() => {
      type(find(openDialog(), "input", HTMLInputElement), query);
    });

    expect(shown().map(([first]) => first)).toEqual(labels);
  });
});

describe("the rows", () => {
  test("give the name of each record's board above the record's key, or the key alone if the listing gives no name", async () => {
    const records = seeded();
    records.push({ owner: "john", key: "untitled-pin", writable: false, versions: [{ version: "4", saved: before(7200), board: boardText("Untitled") }] });
    await browsing({ records });

    expect(shown()).toEqual([
      ["Sales review", "sales-review", "5 mins ago", "Load"],
      ["Q3 cohorts", "john/q3-cohorts", "1 hour ago", "Load"],
      ["john/untitled-pin", "2 hours ago", "Load"],
    ]);
  });

  test("show ten records, and ten more as the table scrolls to its end until every row shows, from the listing that the plugin holds", async () => {
    const s = await browsing({ records: many(25) });
    const listed = vi.spyOn(s.backend.client, "listRecords");

    expect(shown()).toHaveLength(10);
    expect(watching.size).toBe(1);
    await scrollToEnd();
    expect(shown()).toHaveLength(20);
    await scrollToEnd();
    expect(shown().map(([first]) => first)).toEqual(Array.from({ length: 25 }, (_, i) => `Board ${String(i + 1)}`));
    expect(watching.size).toBe(0);
    expect(listed).not.toHaveBeenCalled();
  });

  test("leave the end of the table unwatched while every row shows", async () => {
    await browsing();

    expect(shown()).toHaveLength(2);
    expect(watching.size).toBe(0);
  });

  test("pass under a header in the dialog's colour", async () => {
    await browsing();

    expect(find(openDialog(), "thead", HTMLElement).style.backgroundColor).toBe("var(--bk-color-popover)");
  });

  test("show ten rows again as the search changes", async () => {
    await browsing({ records: many(25) });
    await scrollToEnd();

    await step(() => {
      type(find(openDialog(), "input", HTMLInputElement), "board-");
    });

    expect(shown()).toHaveLength(10);
  });

  test("each have Load, a link that opens the record in a new tab and Download, and Delete on the user's own records alone", async () => {
    // John shares q3-cohorts with jane, who may add versions to it, but
    // deletes nothing of it.
    const records = seeded();
    if (records[1] !== undefined) records[1].writable = true;
    await browsing({ records });

    expect(actions(row("sales-review"))).toEqual([
      "Load sales-review",
      "Open sales-review in a new tab",
      "Download sales-review",
      "Delete sales-review",
    ]);
    expect(actions(row("john/q3-cohorts"))).toEqual(["Load john/q3-cohorts", "Open john/q3-cohorts in a new tab", "Download john/q3-cohorts"]);
  });

  test("link a record in a new tab by its key, its owner and the page's other query parameters", async () => {
    await browsing();

    const link = (label: string): HTMLAnchorElement => named(label) as HTMLAnchorElement;
    expect(link("Open sales-review in a new tab").href).toBe("https://example.com/app/?view=main&id=sales-review&user=jane");
    expect(link("Open sales-review in a new tab").target).toBe("_blank");
    expect(link("Open john/q3-cohorts in a new tab").href).toBe("https://example.com/app/?view=main&id=q3-cohorts&user=john");
  });

  test("Load closes the dialog and opens the record in place", async () => {
    const s = await browsing();

    await pointerPress(named("Load john/q3-cohorts"));
    await settle(s);
    await s.closed;

    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(s.stub.core.store.board().name).toBe("Q3 cohorts");
    expect(s.control("status")).toMatchObject({ tooltip: "john/q3-cohorts · Saved at 08:24" });
  });

  test("grey Load out while the plugin opens a board", async () => {
    let hold: (() => void) | undefined;
    const s = await started({
      records: seeded(),
      client: (backend) => ({
        ...backend.client,
        readVersion: (args) =>
          new Promise((resolve, reject) => {
            hold = () => {
              backend.client.readVersion(args).then(resolve, reject);
            };
          }),
      }),
    });
    const opening = s.run("workflows", "open-1");
    await step(() => {
      void s.run("workflows", "all");
    });
    await settle(s);

    expect((named("Load john/q3-cohorts") as HTMLButtonElement).disabled).toBe(true);

    await act(async () => {
      hold?.();
      await opening;
    });
  });
});

describe("the versions", () => {
  test("show as a row expands, each with how long ago it was saved and its version, and hide again", async () => {
    await browsing();

    await pointerPress(named("Show the versions of sales-review"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    expect(shown()).toEqual([
      ["Sales review", "sales-review", "5 mins ago", "Load"],
      ["Version 7", "5 mins ago", "Load"],
      ["Version 6", "2 days ago", "Load"],
      ["Q3 cohorts", "john/q3-cohorts", "1 hour ago", "Load"],
    ]);
    expect(named("Hide the versions of sales-review").getAttribute("aria-expanded")).toBe("true");

    await pointerPress(named("Hide the versions of sales-review"));

    expect(shown().map(([first]) => first)).toEqual(["Sales review", "Q3 cohorts"]);
  });

  test("give the open version no Load and no Delete, and the latest version no Delete", async () => {
    const s = await started({ records: seeded() });
    await s.run("workflows", "open-1");
    await s.settle();
    await s.run("save-menu", "versions", "version-2");
    await s.settle();
    s.backend.records[0]?.versions.unshift({ version: "8", saved: before(60), name: "Sales review, later", board: boardText("Sales review, later") });
    await step(() => {
      void s.run("workflows", "all");
    });
    await settle(s);
    await pointerPress(named("Show the versions of sales-review"));
    await settle(s);

    expect(shown().slice(1, 4)).toEqual([
      ["Version 8", "1 min ago", "Load"],
      ["Version 7", "5 mins ago", "Load"],
      ["Version 6 (Current)", "2 days ago"],
    ]);
    expect(actions(row("Version 8"))).toEqual(["Load version 8 of sales-review", "Open version 8 of sales-review in a new tab", "Download version 8 of sales-review"]);
    expect(actions(row("Version 7"))).toEqual([
      "Load version 7 of sales-review",
      "Open version 7 of sales-review in a new tab",
      "Download version 7 of sales-review",
      "Delete version 7 of sales-review",
    ]);
    expect(actions(row("Version 6 (Current)"))).toEqual(["Open version 6 of sales-review in a new tab", "Download version 6 of sales-review"]);
  });

  test("of another user's record have no Delete", async () => {
    const records = seeded();
    records[1]?.versions.push({ version: "2", saved: before(86400), name: "Q3 cohorts, first draft", board: boardText("Q3 cohorts, first draft") });
    await browsing({ records });

    await pointerPress(named("Show the versions of john/q3-cohorts"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    expect(actions(row("Version 2"))).toEqual([
      "Load version 2 of john/q3-cohorts",
      "Open version 2 of john/q3-cohorts in a new tab",
      "Download version 2 of john/q3-cohorts",
    ]);
  });

  test("open in place through Load, and link a version by its key, its owner and the version", async () => {
    const s = await browsing();
    await pointerPress(named("Show the versions of sales-review"));
    await settle(s);

    expect((named("Open version 6 of sales-review in a new tab") as HTMLAnchorElement).href).toBe(
      "https://example.com/app/?view=main&id=sales-review&user=jane&version=6",
    );

    await pointerPress(named("Load version 6 of sales-review"));
    await settle(s);

    expect(s.stub.core.store.board().name).toBe("Sales review, first draft");
    expect(s.control("save-menu", "versions", "version-2")).toMatchObject({ label: "2 days ago (Current)" });
  });

  test("do not show where the backend keeps no versions", async () => {
    await browsing({ capabilities: { versioning: false } });

    expect(document.querySelector('[aria-label^="Show the versions"]')).toBeNull();
  });

  test("say that they load until they come, and where they did not load, with a notification of why", async () => {
    let fail: (() => void) | undefined;
    const s = await browsing({
      client: (backend) => ({
        ...backend.client,
        recordVersions: () =>
          new Promise((_, reject) => {
            fail = () => {
              reject(new StorageError("not_found", "No workflow jane/sales-review exists."));
            };
          }),
      }),
    });

    await pointerPress(named("Show the versions of sales-review"));
    await settle(s);

    expect(shown()[1]).toEqual(["Listing the versions…"]);
    expect(row("Listing the versions…").querySelector('input[type="checkbox"]')).toBeNull();

    await step(() => {
      fail?.();
    });
    await settle(s);

    expect(shown()[1]).toEqual(["The versions did not load."]);
    expect(row("The versions did not load.").querySelector('input[type="checkbox"]')).toBeNull();
    expect(notices(s)).toEqual([{ code: "not_found", message: "No workflow jane/sales-review exists.", severity: "error" }]);
  });

  test("keep why one record's versions did not load while another record's versions load", async () => {
    const s = await browsing({
      client: (backend) => ({
        ...backend.client,
        recordVersions: (args) => (args.owner === "jane" ? Promise.reject(new StorageError("failed", "The folder could not be read.")) : backend.client.recordVersions(args)),
      }),
    });

    await pointerPress(named("Show the versions of sales-review"));
    await settle(s);
    await pointerPress(named("Show the versions of john/q3-cohorts"));
    await settle(s);

    expect(shown().map(([first]) => first)).toEqual(["Sales review", "The versions did not load.", "Q3 cohorts", "Version 3"]);
    expect(notices(s)).toEqual([{ code: "failed", message: "The folder could not be read.", severity: "error" }]);
  });

  test("log a listing that fails for a fault of code at error, as the cause of what failed, and still say that they did not load", async () => {
    const errors = expectedErrors(/Record storage could not list the versions of sales-review/);
    const fault = new TypeError("The reply's versions are an object.");
    const s = await browsing({ client: (backend) => ({ ...backend.client, recordVersions: () => Promise.reject(fault) }) });

    await pointerPress(named("Show the versions of sales-review"));
    await settle(s);

    expect(shown()[1]).toEqual(["The versions did not load."]);
    expect(errors).toHaveLength(1);
    expect(errorsLogged(s)).toEqual([{ message: `Record storage could not list the versions of sales-review: ${fault.message}`, cause: fault }]);
    expect(notices(s)).toEqual([{ code: "failed", message: fault.message, severity: "error" }]);
  });
});

describe("deleting", () => {
  test("asks first in a dialog that names the record, and keeps it where the user cancels", async () => {
    const s = await browsing();

    await pointerPress(named("Delete sales-review"));

    expect(asking()?.textContent).toContain("Delete the workflow sales-review and all its versions? This cannot be undone.");

    const dialog = asking();
    if (dialog === null) throw new Error("No dialog asks.");
    await pointerPress(button("Cancel", dialog));
    await settle(s);

    expect(asking()).toBeNull();
    expect(s.backend.records.map((record) => record.key)).toEqual(["sales-review", "q3-cohorts"]);
  });

  test("deletes the record once the user confirms, and lists the records again", async () => {
    const s = await browsing();

    await pointerPress(named("Delete sales-review"));
    const dialog = asking();
    if (dialog === null) throw new Error("No dialog asks.");
    await pointerPress(button("Delete", dialog));
    await settle(s);

    expect(s.backend.records.map((record) => record.key)).toEqual(["q3-cohorts"]);
    expect(shown().map(([first]) => first)).toEqual(["Q3 cohorts"]);
    expect(s.control("workflows", "open-1")).toMatchObject({ label: "Q3 cohorts", tooltip: "john/q3-cohorts · Saved 1 hour ago" });
    expect(notices(s)).toEqual([{ code: "deleted", message: "Deleted workflow sales-review", severity: "message" }]);
  });

  test("of the open record leaves its board on the page, and drops the record, so that the next save asks for a key", async () => {
    const s = await browsing({}, "open-1");

    await pointerPress(named("Delete sales-review"));
    const dialog = asking();
    if (dialog === null) throw new Error("No dialog asks.");
    await pointerPress(button("Delete", dialog));
    await settle(s);

    expect(s.stub.core.store.board().name).toBe("Sales review");
    expect(s.control("status")).toMatchObject({ text: "Not saved" });

    await pointerPress(button("Close"));
    void s.run("save-menu", "save");
    await settle(s);

    expect(s.chooser.opened).toHaveLength(1);
  });

  test("asks first for a version, naming it, and lists the versions again once it is deleted", async () => {
    const records = seeded();
    records[0]?.versions.push({ version: "5", saved: before(3 * 86400), name: "Sales review, outline", board: boardText("Sales review, outline") });
    const s = await browsing({ records }, "open-1");
    await pointerPress(named("Show the versions of sales-review"));
    await settle(s);

    await pointerPress(named("Delete version 6 of sales-review"));
    expect(asking()?.textContent).toContain("Delete version 6 of sales-review? This cannot be undone.");
    const dialog = asking();
    if (dialog === null) throw new Error("No dialog asks.");
    await pointerPress(button("Delete", dialog));
    await settle(s);

    expect(s.backend.records[0]?.versions.map((version) => version.version)).toEqual(["7", "5"]);
    expect(shown().slice(1, 3).map(([first]) => first)).toEqual(["Version 7 (Current)", "Version 5"]);
    expect(notices(s)).toEqual([{ code: "deleted", message: "Deleted version 6 of sales-review", severity: "message" }]);
    const history = s.control("save-menu", "versions");
    expect(history.kind === "menu" ? history.items.map((item) => ("label" in item ? item.label : "")) : []).toEqual([
      "5 mins ago (Current)",
      "3 days ago",
      "All versions…",
    ]);
  });

  test("tells the user why a delete failed, naming the record, and keeps the row", async () => {
    const s = await browsing({
      client: (backend) => ({ ...backend.client, deleteRecord: () => Promise.reject(new StorageError("forbidden", "You may not delete jane/sales-review.")) }),
    });

    await pointerPress(named("Delete sales-review"));
    const dialog = asking();
    if (dialog === null) throw new Error("No dialog asks.");
    await pointerPress(button("Delete", dialog));
    await settle(s);

    expect(shown().map(([first]) => first)).toEqual(["Sales review", "Q3 cohorts"]);
    expect(notices(s)).toEqual([
      { code: "forbidden", message: "The workflow sales-review was not deleted. You may not delete jane/sales-review.", severity: "error" },
    ]);
  });

  test("tells the user why the delete of a version failed, naming the version, and keeps its row", async () => {
    const s = await browsing({
      client: (backend) => ({ ...backend.client, deleteVersion: () => Promise.reject(new StorageError("failed", "The folder could not be written.")) }),
    });
    s.backend.records[0]?.versions.push({ version: "5", saved: before(3 * 86400), name: "Sales review, outline", board: boardText("Sales review, outline") });
    await pointerPress(named("Show the versions of sales-review"));
    await settle(s);

    await pointerPress(named("Delete version 6 of sales-review"));
    const dialog = asking();
    if (dialog === null) throw new Error("No dialog asks.");
    await pointerPress(button("Delete", dialog));
    await settle(s);

    expect(shown().slice(1, 4).map(([first]) => first)).toEqual(["Version 7", "Version 6", "Version 5"]);
    expect(notices(s)).toEqual([
      { code: "failed", message: "Version 6 of sales-review was not deleted. The folder could not be written.", severity: "error" },
    ]);
  });

  test("logs a delete that fails for a fault of code at error, as the cause of what failed, and still tells the user why", async () => {
    const errors = expectedErrors(/Record storage could not delete sales-review/);
    const fault = new TypeError("The args of delete_record are an object.");
    const s = await browsing({ client: (backend) => ({ ...backend.client, deleteRecord: () => Promise.reject(fault) }) });

    await confirmDelete(s, "Delete sales-review");

    expect(shown().map(([first]) => first)).toEqual(["Sales review", "Q3 cohorts"]);
    expect(errors).toHaveLength(1);
    expect(errorsLogged(s)).toEqual([{ message: `Record storage could not delete sales-review: ${fault.message}`, cause: fault }]);
    expect(notices(s)).toEqual([{ code: "failed", message: `The workflow sales-review was not deleted. ${fault.message}`, severity: "error" }]);
  });

  test("logs the delete of a version that fails for a fault of code at error, as the cause of what failed, and still tells the user why", async () => {
    const errors = expectedErrors(/Record storage could not delete version 6 of sales-review/);
    const fault = new TypeError("The args of delete_version are an object.");
    const s = await browsing({ client: (backend) => ({ ...backend.client, deleteVersion: () => Promise.reject(fault) }) });
    await pointerPress(named("Show the versions of sales-review"));
    await settle(s);

    await confirmDelete(s, "Delete version 6 of sales-review");

    expect(shown().slice(1, 3).map(([first]) => first)).toEqual(["Version 7", "Version 6"]);
    expect(errors).toHaveLength(1);
    expect(errorsLogged(s)).toEqual([{ message: `Record storage could not delete version 6 of sales-review: ${fault.message}`, cause: fault }]);
    expect(notices(s)).toEqual([{ code: "failed", message: `Version 6 of sales-review was not deleted. ${fault.message}`, severity: "error" }]);
  });

  test("keeps why a record was not deleted while another record is deleted, until that record is deleted", async () => {
    let refuses = true;
    const records = seeded();
    records.push({ owner: "jane", key: "iris", writable: true, versions: [{ version: "1", saved: before(7200), name: "Iris", board: boardText("Iris") }] });
    const s = await browsing({
      records,
      client: (backend) => ({
        ...backend.client,
        deleteRecord: (args) => (refuses && args.key === "iris" ? Promise.reject(new StorageError("forbidden", "You may not delete jane/iris.")) : backend.client.deleteRecord(args)),
      }),
    });

    await confirmDelete(s, "Delete iris");
    await confirmDelete(s, "Delete sales-review");

    expect(notices(s)).toEqual([
      { code: "forbidden", message: "The workflow iris was not deleted. You may not delete jane/iris.", severity: "error" },
      { code: "deleted", message: "Deleted workflow sales-review", severity: "message" },
    ]);

    refuses = false;
    await confirmDelete(s, "Delete iris");

    expect(notices(s)).toEqual([{ code: "deleted", message: "Deleted workflow iris", severity: "message" }]);
  });

  test("of a record takes back why one of its versions was not deleted", async () => {
    const s = await browsing({
      client: (backend) => ({ ...backend.client, deleteVersion: () => Promise.reject(new StorageError("failed", "The folder could not be written.")) }),
    });
    await pointerPress(named("Show the versions of sales-review"));
    await settle(s);

    await confirmDelete(s, "Delete version 6 of sales-review");
    await confirmDelete(s, "Delete sales-review");

    expect(notices(s)).toEqual([{ code: "deleted", message: "Deleted workflow sales-review", severity: "message" }]);
  });
});

describe("the selection", () => {
  // The checkbox of the table's header, which selects every row.
  const everyRow = (): HTMLInputElement => find(openDialog(), '[role="columnheader"] input[type="checkbox"]', HTMLInputElement);

  test("leaves out the rows of versions, which have no checkbox, when the user presses one or checks the header's checkbox", async () => {
    const s = await browsing();
    await pointerPress(named("Show the versions of sales-review"));
    await settle(s);

    expect(row("sales-review").querySelector('input[type="checkbox"]')).not.toBeNull();
    expect(row("Version 6").querySelector('input[type="checkbox"]')).toBeNull();

    await pointerPress(row("Version 6"));

    expect(row("Version 6").getAttribute("aria-selected")).not.toBe("true");
    expect(document.querySelector('[aria-label="Selected workflows"]')).toBeNull();

    await step(() => {
      toggle(everyRow());
    });

    expect(named("Selected workflows").textContent).toContain("2 workflows selected");
    expect(row("sales-review").getAttribute("aria-selected")).toBe("true");
    expect(row("Version 6").getAttribute("aria-selected")).not.toBe("true");
  });

  test("downloads the records that it holds, and deletes those of them that the user owns, asking first with how many", async () => {
    const records = seeded();
    records.push({ owner: "jane", key: "iris", writable: true, versions: [{ version: "1", saved: before(7200), name: "Iris", board: boardText("Iris") }] });
    const s = await browsing({ records });

    await step(() => {
      toggle(rowCheckbox(row("sales-review")));
    });
    await step(() => {
      toggle(rowCheckbox(row("john/q3-cohorts")));
    });

    expect(named("Selected workflows").textContent).toContain("2 workflows selected");
    await pointerPress(button("Delete", named("Selected workflows")));
    expect(asking()?.textContent).toContain(
      "Delete 1 workflow and all its versions? The other selected workflow belongs to another user and stays. This cannot be undone.",
    );
    const dialog = asking();
    if (dialog === null) throw new Error("No dialog asks.");
    await pointerPress(button("Delete", dialog));
    await settle(s);

    expect(s.backend.records.map((record) => record.key)).toEqual(["q3-cohorts", "iris"]);
    expect(named("Selected workflows").textContent).toContain("1 workflow selected");
    expect(notices(s)).toEqual([{ code: "deleted", message: "Deleted workflow sales-review", severity: "message" }]);
  });

  test("offers no Delete where it holds no record of the user's", async () => {
    await browsing();

    await step(() => {
      toggle(rowCheckbox(row("john/q3-cohorts")));
    });

    expect(actions(named("Selected workflows"))).toEqual(["Download"]);
  });

  test("with select-all takes every record that the search leaves, the rows that the table does not show yet included", async () => {
    const files = downloads();
    const s = await browsing({ records: many(25) });
    await step(() => {
      type(find(openDialog(), "input", HTMLInputElement), "board-1");
    });

    await step(() => {
      toggle(everyRow());
    });

    expect(shown()).toHaveLength(10);
    expect(named("Selected workflows").textContent).toContain("11 workflows selected");

    await pointerPress(button("Download", named("Selected workflows")));
    await settle(s);

    expect(files.map((got) => got.name)).toEqual(["workflows.zip"]);
    const zipped = await unzipped(files[0]?.blob ?? new Blob());
    expect(Object.keys(zipped)).toEqual(["board-1.json", ...Array.from({ length: 10 }, (_, i) => `board-${String(i + 10)}.json`)]);
    expect(zipped["board-19.json"]).toBe(boardText("Board 19"));
  });

  test("keeps the records that the table does not show yet where the user unchecks a row after select-all", async () => {
    await browsing({ records: many(25) });

    await step(() => {
      toggle(everyRow());
    });
    await step(() => {
      toggle(rowCheckbox(row("board-2")));
    });

    expect(named("Selected workflows").textContent).toContain("24 workflows selected");
  });

  test("empties where the user unchecks the header's checkbox after select-all, the records that the table does not show yet included", async () => {
    await browsing({ records: many(25) });

    await step(() => {
      toggle(everyRow());
    });
    expect(named("Selected workflows").textContent).toContain("25 workflows selected");
    await step(() => {
      toggle(everyRow());
    });

    expect(document.querySelector('[aria-label="Selected workflows"]')).toBeNull();
  });

  test("deletes every record of the user's that select-all takes", async () => {
    const s = await browsing({ records: many(12) });

    await step(() => {
      toggle(everyRow());
    });
    await pointerPress(button("Delete", named("Selected workflows")));
    expect(asking()?.textContent).toContain("Delete 12 workflows and all their versions? This cannot be undone.");
    const dialog = asking();
    if (dialog === null) throw new Error("No dialog asks.");
    await pointerPress(button("Delete", dialog));
    await settle(s);

    expect(s.backend.records).toEqual([]);
    expect(notices(s)).toEqual([{ code: "deleted", message: "Deleted 12 workflows", severity: "message" }]);
    expect(document.querySelector('[aria-label="Selected workflows"]')).toBeNull();
  });

  test("empties as the search changes", async () => {
    await browsing();
    await step(() => {
      toggle(rowCheckbox(row("sales-review")));
    });

    await step(() => {
      type(find(openDialog(), "input", HTMLInputElement), "sales");
    });

    expect(document.querySelector('[aria-label="Selected workflows"]')).toBeNull();
  });
});

describe("downloads", () => {
  test("give a record's latest version in a file named after its key, and a version's after the key and the version", async () => {
    const files = downloads();
    const s = await browsing();

    await pointerPress(named("Download sales-review"));
    await settle(s);
    await pointerPress(named("Download john/q3-cohorts"));
    await settle(s);
    await pointerPress(named("Show the versions of sales-review"));
    await settle(s);
    await pointerPress(named("Download version 6 of sales-review"));
    await settle(s);

    expect(files.map((got) => got.name)).toEqual(["sales-review.json", "q3-cohorts.json", "sales-review_v6.json"]);
    await expect(files[0]?.blob.text()).resolves.toBe(boardText("Sales review"));
    await expect(files[1]?.blob.text()).resolves.toBe(boardText("Q3 cohorts"));
    await expect(files[2]?.blob.text()).resolves.toBe(boardText("Sales review, first draft"));
    expect(notices(s)).toEqual([]);
  });

  test("give several records as a zip file, with another user's record in a folder named after its owner", async () => {
    const files = downloads();
    const s = await browsing();
    await step(() => {
      toggle(rowCheckbox(row("sales-review")));
    });
    await step(() => {
      toggle(rowCheckbox(row("john/q3-cohorts")));
    });

    await pointerPress(button("Download", named("Selected workflows")));
    await settle(s);

    expect(files.map((got) => got.name)).toEqual(["workflows.zip"]);
    expect(await unzipped(files[0]?.blob ?? new Blob())).toEqual({
      "sales-review.json": boardText("Sales review"),
      "john/q3-cohorts.json": boardText("Q3 cohorts"),
    });
  });

  test("tell the user why a version did not download, naming it", async () => {
    const files = downloads();
    const s = await browsing({
      client: (backend) => ({ ...backend.client, readVersion: () => Promise.reject(new StorageError("not_found", "No version 6 of jane/sales-review exists.")) }),
    });
    await pointerPress(named("Show the versions of sales-review"));
    await settle(s);

    await pointerPress(named("Download version 6 of sales-review"));
    await settle(s);

    expect(files).toEqual([]);
    expect(notices(s)).toEqual([
      { code: "not_found", message: "Version 6 of sales-review did not download. No version 6 of jane/sales-review exists.", severity: "error" },
    ]);
  });

  test("leave out a record that the backend fails to read, with a notification that names it", async () => {
    const files = downloads();
    const s = await browsing({
      client: (backend) => ({
        ...backend.client,
        readVersion: (args) => (args.owner === "john" ? Promise.reject(new StorageError("not_found", "No workflow john/q3-cohorts exists.")) : backend.client.readVersion(args)),
      }),
    });
    await step(() => {
      toggle(rowCheckbox(row("sales-review")));
    });
    await step(() => {
      toggle(rowCheckbox(row("john/q3-cohorts")));
    });

    await pointerPress(button("Download", named("Selected workflows")));
    await settle(s);

    expect(Object.keys(await unzipped(files[0]?.blob ?? new Blob()))).toEqual(["sales-review.json"]);
    expect(notices(s)).toEqual([
      { code: "not_found", message: "The workflow john/q3-cohorts did not download. No workflow john/q3-cohorts exists.", severity: "error" },
    ]);
  });

  test("log a record and a version that fail to download for a fault of code at error, as the cause of what failed, and still tell the user why", async () => {
    const errors = expectedErrors(/Record storage could not download sales-review/, /Record storage could not download version 6 of sales-review/);
    const files = downloads();
    const fault = new TypeError("The reply of read_version holds no board.");
    const s = await browsing({ client: (backend) => ({ ...backend.client, readVersion: () => Promise.reject(fault) }) });

    await pointerPress(named("Download sales-review"));
    await settle(s);
    await pointerPress(named("Show the versions of sales-review"));
    await settle(s);
    await pointerPress(named("Download version 6 of sales-review"));
    await settle(s);

    expect(files).toEqual([]);
    expect(errors).toHaveLength(2);
    expect(errorsLogged(s)).toEqual([
      { message: `Record storage could not download sales-review: ${fault.message}`, cause: fault },
      { message: `Record storage could not download version 6 of sales-review: ${fault.message}`, cause: fault },
    ]);
    expect(notices(s)).toEqual([
      { code: "failed", message: `The workflow sales-review did not download. ${fault.message}`, severity: "error" },
      { code: "failed", message: `Version 6 of sales-review did not download. ${fault.message}`, severity: "error" },
    ]);
  });

  test("keep why a record did not download while another record downloads, until that record downloads", async () => {
    const files = downloads();
    let fails = true;
    const s = await browsing({
      client: (backend) => ({
        ...backend.client,
        readVersion: (args) => (fails && args.owner === "john" ? Promise.reject(new StorageError("failed", "The folder could not be read.")) : backend.client.readVersion(args)),
      }),
    });

    await pointerPress(named("Download john/q3-cohorts"));
    await settle(s);
    await pointerPress(named("Download sales-review"));
    await settle(s);

    expect(files.map((got) => got.name)).toEqual(["sales-review.json"]);
    expect(notices(s)).toEqual([
      { code: "failed", message: "The workflow john/q3-cohorts did not download. The folder could not be read.", severity: "error" },
    ]);

    fails = false;
    await pointerPress(named("Download john/q3-cohorts"));
    await settle(s);

    expect(files.map((got) => got.name)).toEqual(["sales-review.json", "q3-cohorts.json"]);
    expect(notices(s)).toEqual([]);
  });
});

describe("Upload", () => {
  test("stores each file as a new record, under the key that suggest_key makes from its name, and opens its picker within the click", async () => {
    const { clicked } = pickingFiles([file("sales-review (1).json", boardText("Uploaded")), file("Iris.JSON", boardText("Iris"))]);
    const s = await browsing();

    await pointerPress(button("Upload"));
    expect(clicked).toHaveLength(1);
    await settle(s);

    expect(s.backend.records.map((record) => [record.owner, record.key, record.versions[0]?.board])).toEqual([
      ["jane", "sales-review", boardText("Sales review")],
      ["john", "q3-cohorts", boardText("Q3 cohorts")],
      ["jane", "sales-review-1", boardText("Uploaded")],
      ["jane", "iris", boardText("Iris")],
    ]);
    expect(clicked[0]?.multiple).toBe(true);
    expect(notices(s)).toEqual([{ code: "uploaded", message: "Uploaded 2 workflows", severity: "message" }]);
    expect(shown().map(([first]) => first)).toEqual(expect.arrayContaining(["Uploaded", "Iris"]) as unknown);
  });

  test("names each record by the board in its file, which the workflows menu then shows", async () => {
    pickingFiles([file("sales-review (1).json", boardText("Uploaded"))]);
    const s = await browsing();

    await pointerPress(button("Upload"));
    await settle(s);

    expect(s.backend.records.at(-1)).toMatchObject({ key: "sales-review-1", versions: [{ name: "Uploaded" }] });
    expect(s.control("workflows", "open-1")).toMatchObject({ label: "Uploaded" });
  });

  test("stores the whole file if its board holds a block that this app lacks, and tells the user only that it uploaded the file", async () => {
    const json = JSON.parse(boardText("Uploaded")) as JsonBoard;
    const gone = { registry_id: { package: "blockr.core", id: "gone_block" }, version: 1, state: {}, name: "Gone", locked: null };
    const text = JSON.stringify({ ...json, board: { ...json.board, blocks: { ...json.board.blocks, gone } } });
    pickingFiles([file("gone.json", text)]);
    const s = await browsing();
    const before = s.stub.core.notifications.get().map((n) => n.message);

    await pointerPress(button("Upload"));
    await settle(s);

    expect(s.backend.records.at(-1)).toMatchObject({ key: "gone", versions: [{ name: "Uploaded", board: text }] });
    expect(s.stub.core.notifications.get().map((n) => n.message)).toEqual([...before, "Uploaded gone.json as gone"]);
  });

  test("never adds a version to another record", async () => {
    pickingFiles([file("sales-review.json", boardText("Uploaded"))]);
    const s = await browsing();

    await pointerPress(button("Upload"));
    await settle(s);

    expect(s.backend.records.map((record) => record.key)).toEqual(["sales-review", "q3-cohorts", "sales-review-2"]);
    expect(s.backend.records[0]?.versions).toHaveLength(2);
    expect(notices(s)).toEqual([{ code: "uploaded", message: "Uploaded sales-review.json as sales-review-2", severity: "message" }]);
  });

  test("skips a file that the store refuses, a file of today's stack among them, with a notification that names the file and why", async () => {
    pickingFiles([file("today.json", JSON.stringify({ blocks: {}, links: {} })), file("iris.json", boardText("Iris"))]);
    const s = await browsing();

    await pointerPress(button("Upload"));
    await settle(s);

    expect(s.backend.records.map((record) => record.key)).toEqual(["sales-review", "q3-cohorts", "iris"]);
    const [uploaded, skipped] = notices(s);
    expect(uploaded).toEqual({ code: "uploaded", message: "Uploaded iris.json as iris", severity: "message" });
    expect(skipped).toMatchObject({ code: "board_open_failed", severity: "error" });
    expect(skipped?.message).toMatch(/^The file today\.json was not uploaded\. The store refused to open the board/);
    expect(s.stub.logged.filter((line) => line.package === "blockr.storage" && line.level === "error")).toEqual([]);
  });

  test("logs a fault of the store's check at error, and skips the file with a notification", async () => {
    const errors = expectedErrors(/The check of the board in the file iris\.json failed/);
    pickingFiles([file("iris.json", boardText("Iris"))]);
    const s = await browsing();
    vi.spyOn(s.stub.core.store, "read").mockRejectedValue(new TypeError("The schema cannot be read."));

    await pointerPress(button("Upload"));
    await settle(s);

    expect(s.backend.records.map((record) => record.key)).toEqual(["sales-review", "q3-cohorts"]);
    expect(notices(s)).toEqual([
      { code: "board_open_failed", message: "The file iris.json was not uploaded. The schema cannot be read.", severity: "error" },
    ]);
    expect(errors).toHaveLength(1);
    expect(s.stub.logged).toContainEqual(
      expect.objectContaining({
        level: "error",
        package: "blockr.storage",
        message: "The check of the board in the file iris.json failed: The schema cannot be read.",
      }),
    );
  });

  test("skips a file whose key the backend still refuses, with a notification that names the file and gives the backend's message", async () => {
    pickingFiles([file("iris.json", boardText("Iris"))]);
    const s = await browsing({
      client: (backend) => ({ ...backend.client, createRecord: () => Promise.reject(new StorageError("key_taken", "You hold a workflow iris already.")) }),
    });

    await pointerPress(button("Upload"));
    await settle(s);

    expect(notices(s)).toEqual([
      { code: "key_taken", message: "The file iris.json was not uploaded. You hold a workflow iris already.", severity: "error" },
    ]);
  });

  test("logs a file that fails to upload for a fault of code at error, as the cause of what failed, and still tells the user why", async () => {
    const errors = expectedErrors(/Record storage could not upload the file iris\.json/);
    pickingFiles([file("iris.json", boardText("Iris"))]);
    const fault = new TypeError("The board of create_record is the text of a JSON board.");
    const s = await browsing({ client: (backend) => ({ ...backend.client, createRecord: () => Promise.reject(fault) }) });

    await pointerPress(button("Upload"));
    await settle(s);

    expect(s.backend.records.map((record) => record.key)).toEqual(["sales-review", "q3-cohorts"]);
    expect(errors).toHaveLength(1);
    expect(errorsLogged(s)).toEqual([{ message: `Record storage could not upload the file iris.json: ${fault.message}`, cause: fault }]);
    expect(notices(s)).toEqual([{ code: "failed", message: `The file iris.json was not uploaded. ${fault.message}`, severity: "error" }]);
  });
});

describe("the dialog of versions", () => {
  test("opens through All versions… with the versions of the open record, which the plugin lists again", async () => {
    const s = await started({ records: seeded() });
    await s.run("workflows", "open-1");
    await s.settle();
    s.backend.records[0]?.versions.unshift({ version: "8", saved: before(60), name: "Sales review, later", board: boardText("Sales review, later") });
    const listed = vi.spyOn(s.backend.client, "recordVersions");

    await step(() => {
      void s.run("save-menu", "versions", "all-versions");
    });
    await settle(s);

    expect(title()).toBe("All versions of sales-review");
    expect(listed).toHaveBeenCalledTimes(1);
    expect(shown()).toEqual([
      ["Version 8", "1 min ago", "Load"],
      ["Version 7 (Current)", "5 mins ago"],
      ["Version 6", "2 days ago", "Load"],
    ]);
  });

  test("gives the open version no Load and no Delete, and the latest version no Delete", async () => {
    const s = await started({ records: seeded() });
    await s.run("workflows", "open-1");
    await s.settle();
    await s.run("save-menu", "versions", "version-2");
    await s.settle();
    s.backend.records[0]?.versions.unshift({ version: "8", saved: before(60), name: "Sales review, later", board: boardText("Sales review, later") });
    await step(() => {
      void s.run("save-menu", "versions", "all-versions");
    });
    await settle(s);

    expect(shown().map(([first]) => first)).toEqual(["Version 8", "Version 7", "Version 6 (Current)"]);
    expect(actions(row("Version 8"))).toEqual(["Load version 8 of sales-review", "Open version 8 of sales-review in a new tab", "Download version 8 of sales-review"]);
    expect(actions(row("Version 7"))).toEqual([
      "Load version 7 of sales-review",
      "Open version 7 of sales-review in a new tab",
      "Download version 7 of sales-review",
      "Delete version 7 of sales-review",
    ]);
    expect(actions(row("Version 6 (Current)"))).toEqual(["Open version 6 of sales-review in a new tab", "Download version 6 of sales-review"]);
  });

  test("gives the versions of another user's record no Delete", async () => {
    const records = seeded();
    records[1]?.versions.push({ version: "2", saved: before(86400), name: "Q3 cohorts, first draft", board: boardText("Q3 cohorts, first draft") });
    await browsingVersions({ records }, "open-2");

    expect(title()).toBe("All versions of john/q3-cohorts");
    expect(actions(row("Version 2"))).toEqual([
      "Load version 2 of john/q3-cohorts",
      "Open version 2 of john/q3-cohorts in a new tab",
      "Download version 2 of john/q3-cohorts",
    ]);
  });

  test("closes when Load opens a version in place, and links a version by its key, its owner and the version", async () => {
    const s = await browsingVersions();

    expect((named("Open version 6 of sales-review in a new tab") as HTMLAnchorElement).href).toBe(
      "https://example.com/app/?view=main&id=sales-review&user=jane&version=6",
    );

    await pointerPress(named("Load version 6 of sales-review"));
    await settle(s);
    await s.closed;

    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(s.stub.core.store.board().name).toBe("Sales review, first draft");
    expect(s.control("save-menu", "versions", "version-2")).toMatchObject({ label: "2 days ago (Current)" });
  });

  test("downloads a version in a file named after the key and the version", async () => {
    const files = downloads();
    const s = await browsingVersions();

    await pointerPress(named("Download version 6 of sales-review"));
    await settle(s);

    expect(files.map((got) => got.name)).toEqual(["sales-review_v6.json"]);
    await expect(files[0]?.blob.text()).resolves.toBe(boardText("Sales review, first draft"));
  });

  test("asks first for a version, naming it, and shows the versions that the plugin lists again once it is deleted", async () => {
    const records = seeded();
    records[0]?.versions.push({ version: "5", saved: before(3 * 86400), name: "Sales review, outline", board: boardText("Sales review, outline") });
    const s = await browsingVersions({ records });

    await pointerPress(named("Delete version 6 of sales-review"));
    expect(asking()?.textContent).toContain("Delete version 6 of sales-review? This cannot be undone.");
    const dialog = asking();
    if (dialog === null) throw new Error("No dialog asks.");
    await pointerPress(button("Delete", dialog));
    await settle(s);

    expect(s.backend.records[0]?.versions.map((version) => version.version)).toEqual(["7", "5"]);
    expect(shown().map(([first]) => first)).toEqual(["Version 7 (Current)", "Version 5"]);
    expect(notices(s)).toEqual([{ code: "deleted", message: "Deleted version 6 of sales-review", severity: "message" }]);
  });

  test("says that the versions load until they come, and that they did not load if the listing fails, with a notification of why", async () => {
    // The backend holds each listing of versions, the one as the record
    // opens and the one as the dialog opens, until the test fails them.
    const holding: (() => void)[] = [];
    const s = await browsingVersions({
      client: (backend) => ({
        ...backend.client,
        recordVersions: () =>
          new Promise((_, reject) => {
            holding.push(() => {
              reject(new StorageError("failed", "The folder could not be read."));
            });
          }),
      }),
    });

    expect(shown()).toEqual([]);
    expect(openDialog().textContent).toContain("Listing the versions…");

    await step(() => {
      for (const fail of holding) fail();
    });
    await settle(s);

    expect(openDialog().textContent).toContain("The versions did not load.");
    expect(notices(s)).toEqual([{ code: "failed", message: "The folder could not be read.", severity: "error" }]);
  });

  test("draws the header of its table in the dialog's colour", async () => {
    await browsingVersions();

    expect(find(openDialog(), "thead", HTMLElement).style.backgroundColor).toBe("var(--bk-color-popover)");
  });

  test("shows ten versions, and ten more as the table scrolls to its end", async () => {
    const versions = Array.from({ length: 25 }, (_, i) => ({ version: String(25 - i), saved: before((i + 1) * 60), name: `Board, version ${String(25 - i)}`, board: boardText(`Board, version ${String(25 - i)}`) }));
    await browsingVersions({ records: [{ owner: "jane", key: "board", writable: true, versions }] });

    expect(shown()).toHaveLength(10);
    await scrollToEnd();
    expect(shown()).toHaveLength(20);
    await scrollToEnd();
    expect(shown().map(([first]) => first)).toEqual(["Version 25 (Current)", ...versions.slice(1).map((version) => `Version ${version.version}`)]);
  });

  test("closes when the next board opens", async () => {
    const s = await browsingVersions();

    await act(async () => {
      await s.stub.core.store.open(boardText("Elsewhere"));
    });
    await settle(s);
    await s.closed;

    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});

describe("what the backend allows", () => {
  test("if the backend cannot save, the dialog of records leaves out Upload and Delete", async () => {
    const s = await browsing({ capabilities: { saving: false } });
    await pointerPress(named("Show the versions of sales-review"));
    await settle(s);
    await step(() => {
      toggle(rowCheckbox(row("sales-review")));
    });

    expect([...openDialog().querySelectorAll("button")].map((el) => el.textContent.trim())).not.toContain("Upload");
    expect(actions(row("sales-review"))).toEqual(["Load sales-review", "Open sales-review in a new tab", "Download sales-review"]);
    expect(actions(row("Version 6"))).toEqual(["Load version 6 of sales-review", "Open version 6 of sales-review in a new tab", "Download version 6 of sales-review"]);
    expect(actions(named("Selected workflows"))).toEqual(["Download"]);
  });

  test("if the backend cannot save, the dialog of versions leaves out Delete", async () => {
    await browsingVersions({ capabilities: { saving: false } });

    expect(actions(row("Version 6"))).toEqual(["Load version 6 of sales-review", "Open version 6 of sales-review in a new tab", "Download version 6 of sales-review"]);
  });
});
