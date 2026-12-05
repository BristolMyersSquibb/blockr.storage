// The sharing settings, as React draws them on the page: a modal dialog,
// "Share <key>", which reads who may open the record as it opens and shows it
// as one of four radios. Under Restricted, it lists the record's shares, each
// with "Can view" or "Can edit" and Remove, and offers a search that shares
// the record with the user or the group picked, as "Can view". Under
// Logged-in and Public, it lists only the shares that can edit, each with
// Remove, and its search adds a share that can edit. It changes the record
// through a stub of the client, a backend in memory, and shows what the
// backend holds after each change. A change that fails after the user closed
// the dialog goes to the plugin.

import { act } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { fieldError, labelled, listNote, openDialog, optionFromLabel, optionLabels, picked, pointerPress, press, rows, selectShows, step, type } from "@blockr/ui/stubs";
import { StorageError } from "../client/index.ts";
import type { Access, FindUsersReply, StorageClient } from "../client/index.ts";
import { KNOWN_GROUPS, KNOWN_USERS, memoryBackend, USER } from "../testing/index.ts";
import type { StoredRecord, StoredShare } from "../testing/index.ts";
import { openSharing } from "./index.ts";
import type { Sharing } from "./index.ts";

// Waits for what React Aria scheduled, such as moving the focus, and for the
// replies of the backend in memory.
async function settle(ms = 50): Promise<void> {
  await act(() => new Promise((resolve) => setTimeout(resolve, ms)));
}

// Waits for the search, which runs once the user pauses for 300 ms.
async function searched(): Promise<void> {
  await settle(400);
}

// What closes the settings that a test left open, before the page's body
// empties.
const aborts: AbortController[] = [];

afterEach(async () => {
  await step(() => {
    for (const abort of aborts.splice(0)) abort.abort();
  });
});

const SAVED = "2026-11-06T09:24:30.000Z";

// Every capability of sharing, as Connect gives them.
const ALL: Sharing["capabilities"] = { sharing: true, visibility: true, user_discovery: true, group_discovery: true };

// A share with John Smith, who can edit, and one with the group Analysts,
// who can view.
const JOHN: StoredShare = { principal: "user-john", name: "John Smith", group: false, writable: true };
const ANALYSTS: StoredShare = { principal: "group-analysts", name: "Analysts", group: true, writable: false };

// The user's record sales-review, with the access and the shares given.
function salesReview(access: Access = "acl", shares: readonly StoredShare[] = []): StoredRecord {
  return {
    owner: USER.owner,
    key: "sales-review",
    writable: true,
    versions: [{ version: "7", saved: SAVED, board: "{}" }],
    access,
    shares: shares.map((share) => ({ ...share })),
  };
}

// The client, which records the name of each operation that it sends.
function logged(client: StorageClient, calls: string[]): StorageClient {
  return new Proxy(client, {
    get(target, name, receiver) {
      const member: unknown = Reflect.get(target, name, receiver);
      if (typeof member !== "function") return member;
      return (...args: unknown[]) => {
        calls.push(String(name));
        return Reflect.apply(member, target, args) as unknown;
      };
    },
  });
}

// Opens the settings of the record that the backend keeps, with the
// capabilities given, and waits until they show what the backend holds. It
// gives the record as the backend keeps it, the operations that the settings
// sent, the failures that they handed to the plugin after they closed, and
// the promise that the settings resolve once they close.
// A client other than the backend's own replaces some of its operations.
async function opened(record = salesReview(), capabilities = ALL, replace: Partial<StorageClient> = {}) {
  const backend = memoryBackend(USER, SAVED, [record], capabilities);
  const calls: string[] = [];
  const lost: unknown[] = [];
  const sharing: Sharing = {
    owner: record.owner,
    key: record.key,
    capabilities,
    client: logged({ ...backend.client, ...replace }, calls),
    onFailureAfterClose: (error) => {
      lost.push(error);
    },
  };
  const abort = new AbortController();
  aborts.push(abort);
  let closed: Promise<void> = Promise.resolve();
  await step(() => {
    closed = openSharing(sharing, abort.signal);
  });
  await settle();
  return { record, calls, lost, closed, abort };
}

const shown = (): Element | null => document.querySelector('[role="dialog"]');

// The labels of the radios, and the one that is picked.
function radioLabels(): HTMLLabelElement[] {
  return [...openDialog().querySelectorAll<HTMLLabelElement>('[role="radiogroup"] label')];
}
const radios = (): string[] => radioLabels().map((label) => label.textContent.trim());
const access = (): string | undefined => radioLabels().find((label) => label.querySelector("input")?.checked === true)?.textContent.trim();

// Picks the radio of the label given, as the user clicks it.
async function pick(label: string): Promise<void> {
  const radio = radioLabels().find((el) => el.textContent.trim() === label);
  if (radio === undefined) throw new Error(`The settings hold no radio ${label}.`);
  await pointerPress(radio);
  await settle();
}

// The texts of a share's row: its name, and "Group" for a group.
const shareTexts = (row: Element): string[] => [...row.querySelectorAll('[role="gridcell"] > span > span')].map((span) => span.textContent.trim());

// The shares that the settings list, each as its name, with ", Group" after a
// group, and what its select shows, where it has one, as "John Smith: Can
// edit".
function shares(): string[] {
  return rows(openDialog()).map((row) => {
    const texts = shareTexts(row).join(", ");
    const select = row.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]');
    return select === null ? texts : `${texts}: ${selectShows(select)}`;
  });
}

// The title of the list of shares, or null.
function sharesTitle(): string | null {
  const list = openDialog().querySelector('[role="grid"]');
  return list === null ? null : (document.getElementById(list.getAttribute("aria-labelledby") ?? "")?.textContent.trim() ?? null);
}

// The select of the share with the name given, which says what it can do.
function canDo(name: string): HTMLButtonElement {
  const row = rows(openDialog()).find((each) => shareTexts(each)[0] === name);
  const select = row?.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]');
  if (select === undefined || select === null) throw new Error(`The settings list no share with ${name}.`);
  expect(select.getAttribute("aria-label")).toBe(`What ${name} can do`);
  return select;
}

// What the list of shares says where the record has no shares, or null.
function noShares(): string | null {
  const list = openDialog().querySelector('[role="grid"]');
  return list === null || rows(list).length > 0 ? null : list.textContent;
}

// The failure's message that the settings show, or null.
const failure = (): string | null => openDialog().querySelector('[role="alert"]')?.textContent ?? null;

function button(label: string): HTMLButtonElement {
  const found = [...openDialog().querySelectorAll("button")].find((el) => el.getAttribute("aria-label") === label || el.textContent.trim() === label);
  if (found === undefined) throw new Error(`The settings hold no button ${label}.`);
  return found;
}

// The labels of the search under Restricted, and under Logged-in and Public.
const SHARES = "Share with a user or group";
const EDITS = "Let a user or group edit it";

// The search's field, by its label.
const search = (label = SHARES): HTMLInputElement => labelled(openDialog(), label);
const hasSearch = (): boolean => openDialog().querySelector('[role="combobox"]') !== null;

// Types the text into the search, and waits for its reply.
async function typed(text: string, label?: string): Promise<HTMLInputElement> {
  const field = search(label);
  await step(() => {
    type(field, text);
  });
  await searched();
  return field;
}

// The description that the row of the search's list shows after the name.
function note(field: HTMLInputElement, label: string): string | undefined {
  return optionFromLabel(field, label).querySelector('[slot="description"]')?.textContent ?? undefined;
}

describe("the sharing settings", () => {
  test("are a modal dialog, Share and the record's key, which reads the record's access as it opens", async () => {
    const { calls } = await opened();

    const dialog = openDialog();
    const title = document.getElementById(dialog.getAttribute("aria-labelledby") ?? "");
    expect(title?.textContent).toBe("Share sales-review");
    expect(calls).toEqual(["access"]);
    expect(radios()).toEqual(["Private", "Restricted", "Logged-in", "Public"]);
  });

  test("show Private for the access acl without shares, with neither the shares nor the search", async () => {
    await opened(salesReview("acl"));

    expect(access()).toBe("Private");
    expect(shares()).toEqual([]);
    expect(noShares()).toBeNull();
    expect(hasSearch()).toBe(false);
  });

  test("show Restricted for acl with shares, and list every share, a group marked as one, each with what it can do", async () => {
    await opened(salesReview("acl", [JOHN, ANALYSTS]));

    expect(access()).toBe("Restricted");
    expect(sharesTitle()).toBe("Shared with");
    expect(shares()).toEqual(["John Smith: Can edit", "Analysts, Group: Can view"]);
    expect(search().value).toBe("");
  });

  test.each([
    ["logged_in", "Logged-in"],
    ["all", "Public"],
  ] as const)("show %s as %s, and list only the shares that can edit, each with Remove and without a select", async (held, label) => {
    await opened(salesReview(held, [JOHN, ANALYSTS]));

    expect(access()).toBe(label);
    expect(sharesTitle()).toBe("Who can also edit it");
    expect(shares()).toEqual(["John Smith"]);
    expect(button("Remove John Smith").textContent).toBe("Remove");
    expect(search(EDITS).value).toBe("");
  });

  test("say where nobody else can edit a public record, though it holds a share that can view", async () => {
    await opened(salesReview("all", [ANALYSTS]));

    expect(shares()).toEqual([]);
    expect(noShares()).toBe("Only you can edit it.");
  });

  test.each([
    ["Logged-in", "logged_in"],
    ["Public", "all"],
  ] as const)("set the access as the user picks %s, keep every share, and list those that can edit", async (label, set) => {
    const { record, calls } = await opened(salesReview("acl", [JOHN, ANALYSTS]));

    await pick(label);

    expect(record.access).toBe(set);
    expect(record.shares).toEqual([JOHN, ANALYSTS]);
    expect(calls).toEqual(["access", "setAccess", "access"]);
    expect(access()).toBe(label);
    expect(shares()).toEqual(["John Smith"]);
  });

  test("set acl as the user picks Restricted under another access, and list again the shares that can only view", async () => {
    const { record } = await opened(salesReview("logged_in", [JOHN, ANALYSTS]));
    expect(shares()).toEqual(["John Smith"]);

    await pick("Restricted");

    expect(record.access).toBe("acl");
    expect(access()).toBe("Restricted");
    expect(sharesTitle()).toBe("Shared with");
    expect(shares()).toEqual(["John Smith: Can edit", "Analysts, Group: Can view"]);
  });

  test("show the empty shares and the search as the user picks Restricted for a private record, which asks the backend nothing", async () => {
    const { calls } = await opened(salesReview("acl"));

    await pick("Restricted");

    expect(calls).toEqual(["access"]);
    expect(access()).toBe("Restricted");
    expect(noShares()).toBe("Not shared with anyone.");
    expect(hasSearch()).toBe(true);

    await pick("Private");

    expect(calls).toEqual(["access"]);
    expect(access()).toBe("Private");
    expect(hasSearch()).toBe(false);
  });

  test.each([
    ["acl", [JOHN]],
    ["acl", [JOHN, ANALYSTS]],
    ["logged_in", []],
    ["logged_in", [ANALYSTS]],
    ["all", [JOHN, ANALYSTS]],
  ] as const)("make a record of %s with %j shares private as the user picks Private: acl, and every share removed", async (held, given) => {
    const { record } = await opened(salesReview(held, given));

    await pick("Private");

    expect(record.access).toBe("acl");
    expect(record.shares).toEqual([]);
    expect(access()).toBe("Private");
    expect(hasSearch()).toBe(false);
  });

  test("switch a share between Can view and Can edit, which changes the share in place", async () => {
    const { record } = await opened(salesReview("acl", [JOHN, ANALYSTS]));

    await picked(canDo("Analysts"), step, "Can edit");
    await settle();

    expect(record.shares).toEqual([JOHN, { ...ANALYSTS, writable: true }]);
    expect(shares()).toEqual(["John Smith: Can edit", "Analysts, Group: Can edit"]);

    await picked(canDo("John Smith"), step, "Can view");
    await settle();

    expect(record.shares).toEqual([{ ...JOHN, writable: false }, { ...ANALYSTS, writable: true }]);
    expect(shares()).toEqual(["John Smith: Can view", "Analysts, Group: Can edit"]);
  });

  test("remove a share on Remove, and keep Restricted once the last share goes", async () => {
    const { record } = await opened(salesReview("acl", [JOHN, ANALYSTS]));

    await pointerPress(button("Remove John Smith"));
    await settle();

    expect(record.shares).toEqual([ANALYSTS]);
    expect(shares()).toEqual(["Analysts, Group: Can view"]);

    await pointerPress(button("Remove Analysts"));
    await settle();

    expect(record.shares).toEqual([]);
    expect(access()).toBe("Restricted");
    expect(noShares()).toBe("Not shared with anyone.");
  });

  test("remove a share that can edit under Public, and keep the access and the shares that can only view", async () => {
    const { record } = await opened(salesReview("all", [JOHN, ANALYSTS]));

    await pointerPress(button("Remove John Smith"));
    await settle();

    expect(record).toMatchObject({ access: "all", shares: [ANALYSTS] });
    expect(access()).toBe("Public");
    expect(noShares()).toBe("Only you can edit it.");
  });

  test("run one change at a time, and keep the controls focusable while a change runs, though they take no input", async () => {
    const record = salesReview("acl", [JOHN, ANALYSTS]);
    let allow: () => void = () => undefined;
    const { calls } = await opened(record, ALL, {
      setAccess: ({ access: set }) =>
        new Promise((resolve) => {
          allow = () => {
            record.access = set;
            resolve({});
          };
        }),
    });

    await pick("Public");

    const controls = [...openDialog().querySelectorAll<HTMLInputElement | HTMLButtonElement>('[role="radiogroup"] input, [role="grid"] button'), search()];
    expect(controls.length).toBe(9);
    expect(controls.filter((control) => control.disabled)).toEqual([]);

    await pointerPress(button("Remove Analysts"));
    await picked(canDo("Analysts"), step, "Can edit");
    await pick("Private");
    const field = await typed("ma");
    await pointerPress(optionFromLabel(field, "Mary Major"));
    await settle();

    expect(calls).toEqual(["access", "setAccess", "findUsers", "findGroups"]);

    await step(() => {
      allow();
    });
    await settle();

    expect(calls).toEqual(["access", "setAccess", "findUsers", "findGroups", "access"]);
    expect(record).toMatchObject({ access: "all", shares: [JOHN, ANALYSTS] });
    expect(access()).toBe("Public");
  });

  test("find the users and the groups whose name starts with what the user types, once the user pauses", async () => {
    const { calls } = await opened(salesReview("acl", [ANALYSTS]));

    const field = await typed("jo");

    expect(calls).toEqual(["access", "findUsers", "findGroups"]);
    expect(optionLabels(field)).toEqual(["John Smith", "Johanna Berg", "Journal club"]);
  });

  test("show each user's email, or else their username, after their name, and mark each group as one", async () => {
    await opened(salesReview("acl", [ANALYSTS]));

    const field = await typed("jo");

    expect(note(field, "John Smith")).toBe("john@example.com");
    expect(note(field, "Johanna Berg")).toBe("jberg");
    expect(note(field, "Journal club")).toBe("Group");
  });

  test("grey out in the search whoever the record is shared with already, as Already shared, which keeps their share", async () => {
    const { record, calls } = await opened(salesReview("acl", [JOHN]));

    const field = await typed("jo");

    expect(optionLabels(field)).toEqual(["John Smith", "Johanna Berg", "Journal club"]);
    expect(optionFromLabel(field, "John Smith").getAttribute("aria-disabled")).toBe("true");
    expect(optionFromLabel(field, "Johanna Berg").hasAttribute("aria-disabled")).toBe(false);
    expect(note(field, "John Smith")).toBe("Already shared");

    await pointerPress(optionFromLabel(field, "John Smith"));
    await settle();

    expect(record.shares).toEqual([JOHN]);
    expect(calls).toEqual(["access", "findUsers", "findGroups"]);
  });

  test("list whoever the search found though each holds a share, rather than say that it found nobody", async () => {
    await opened(salesReview("acl", [JOHN]));

    const field = await typed("john");

    expect(optionLabels(field)).toEqual(["John Smith"]);
    expect(listNote(field)).toBeNull();
  });

  test("mark a user in the search anew as the user removes their share", async () => {
    await opened(salesReview("acl", [JOHN, ANALYSTS]));
    let field = await typed("john");
    expect(note(field, "John Smith")).toBe("Already shared");

    await pointerPress(button("Remove John Smith"));
    await settle();
    field = await typed("jo");

    expect(note(field, "John Smith")).toBe("john@example.com");
    expect(optionFromLabel(field, "John Smith").hasAttribute("aria-disabled")).toBe(false);
  });

  test("say where the search finds nobody", async () => {
    await opened(salesReview("acl", [ANALYSTS]));

    const field = await typed("zz");

    expect(optionLabels(field)).toEqual([]);
    expect(listNote(field)).toBe("No users or groups found.");
  });

  test("empty the list as the user empties the field, and ask the backend nothing", async () => {
    const { calls } = await opened(salesReview("acl", [ANALYSTS]));
    const field = await typed("jo");

    await step(() => {
      type(field, "");
    });
    await searched();

    expect(calls).toEqual(["access", "findUsers", "findGroups"]);
    expect(optionLabels(field)).toEqual([]);
    expect(listNote(field)).toBe("Type the start of a name.");
  });

  test("show only the reply to the latest search, where an earlier reply comes later", async () => {
    const replies: ((users: FindUsersReply) => void)[] = [];
    await opened(salesReview("acl", [ANALYSTS]), { ...ALL, group_discovery: false }, {
      findUsers: () =>
        new Promise((resolve) => {
          replies.push(resolve);
        }),
    });
    const field = await typed("j", "Share with a user");
    await step(() => {
      type(field, "jo");
    });
    await searched();

    await step(() => {
      replies[1]?.({ users: [{ principal: "user-john", name: "John Smith", username: "john" }] });
    });
    await step(() => {
      replies[0]?.({ users: [{ principal: "user-jane", name: "Jane Doe", username: "jane" }] });
    });
    await settle();

    expect(replies).toHaveLength(2);
    expect(optionLabels(field)).toEqual(["John Smith"]);
  });

  test("show why a search failed below the field, until the user types again", async () => {
    await opened(salesReview("acl", [ANALYSTS]), ALL, {
      findUsers: () => Promise.reject(new StorageError("failed", "Connect could not search its users.")),
    });

    const field = await typed("jo");

    expect(fieldError(openDialog())).toBe("Connect could not search its users.");
    expect(optionLabels(field)).toEqual([]);

    await step(() => {
      type(field, "joh");
    });
    expect(fieldError(openDialog())).toBeNull();
  });

  test("share the record with the user or the group picked, as Can view, and empty the field", async () => {
    const { record } = await opened(salesReview("acl", [ANALYSTS]));

    let field = await typed("jo");
    await pointerPress(optionFromLabel(field, "Journal club"));
    await settle();

    expect(record.shares).toEqual([ANALYSTS, { principal: "group-journal", name: "Journal club", group: true, writable: false }]);
    expect(shares()).toEqual(["Analysts, Group: Can view", "Journal club, Group: Can view"]);
    expect(search().value).toBe("");

    field = await typed("mar");
    await pointerPress(optionFromLabel(field, "Mary Major"));
    await settle();

    expect(record.shares?.map((share) => share.name)).toEqual(["Analysts", "Journal club", "Mary Major"]);
    expect(shares()).toEqual(["Analysts, Group: Can view", "Journal club, Group: Can view", "Mary Major: Can view"]);
    expect(record.access).toBe("acl");
  });

  test.each([["logged_in"], ["all"]] as const)("share a record of %s with the user or the group picked, as Can edit, and empty the field", async (held) => {
    const { record } = await opened(salesReview(held));

    const field = await typed("mar", EDITS);
    await pointerPress(optionFromLabel(field, "Mary Major"));
    await settle();

    expect(record).toMatchObject({ access: held, shares: [{ principal: "user-mary", name: "Mary Major", group: false, writable: true }] });
    expect(shares()).toEqual(["Mary Major"]);
    expect(search(EDITS).value).toBe("");
  });

  test("grey out in the search of a public record whoever can edit already, and let a share that can only view become one that can edit", async () => {
    const { record } = await opened(salesReview("all", [JOHN, ANALYSTS]));

    let field = await typed("jo", EDITS);

    expect(optionFromLabel(field, "John Smith").getAttribute("aria-disabled")).toBe("true");
    expect(note(field, "John Smith")).toBe("Can already edit");

    field = await typed("an", EDITS);

    expect(optionFromLabel(field, "Analysts").hasAttribute("aria-disabled")).toBe(false);
    expect(note(field, "Analysts")).toBe("Group");

    await pointerPress(optionFromLabel(field, "Analysts"));
    await settle();

    expect(record.shares).toEqual([JOHN, { ...ANALYSTS, writable: true }]);
    expect(shares()).toEqual(["John Smith", "Analysts, Group"]);
  });

  test("make a private record restricted as the user shares it after picking Restricted", async () => {
    const { record } = await opened(salesReview("acl"));

    await pick("Restricted");
    const field = await typed("john");
    await pointerPress(optionFromLabel(field, "John Smith"));
    await settle();

    expect(record).toMatchObject({ access: "acl", shares: [{ ...JOHN, writable: false }] });
    expect(access()).toBe("Restricted");
  });

  test("show the failure's message where a change fails, and what the backend holds then", async () => {
    const { record } = await opened(salesReview("acl", [JOHN, ANALYSTS]));
    record.shares = [JOHN];

    await pointerPress(button("Remove Analysts"));
    await settle();

    expect(failure()).toBe("The workflow jane/sales-review is not shared with group-analysts.");
    expect(shares()).toEqual(["John Smith: Can edit"]);

    await pick("Public");

    expect(failure()).toBeNull();
  });

  test("show why the access does not read as they open, with no radios", async () => {
    const backend = memoryBackend(USER, SAVED, [], ALL);
    aborts.push(new AbortController());
    await step(() => {
      void openSharing({ owner: "jane", key: "sales-review", capabilities: ALL, client: backend.client, onFailureAfterClose: () => undefined }, aborts.at(-1)?.signal);
    });
    await settle();

    expect(failure()).toBe("The settings could not read who can open sales-review. No workflow jane/sales-review exists.");
    expect(radios()).toEqual([]);
    expect(hasSearch()).toBe(false);
  });

  // The access that reads as the settings open, and then fails to.
  function readsOnce(record: StoredRecord): Pick<StorageClient, "access"> {
    const twin = memoryBackend(USER, SAVED, [record], ALL);
    let reads = 0;
    return {
      access: (args) => {
        reads += 1;
        return reads === 1 ? twin.client.access(args) : Promise.reject(new StorageError("failed", "The storage service replied to access with the status 502."));
      },
    };
  }

  test("show why the access does not read after a change in place of the radios, the shares and the search, rather than the access before it", async () => {
    const record = salesReview("acl", [JOHN]);
    await opened(record, ALL, readsOnce(record));

    await pick("Public");

    expect(record.access).toBe("all");
    expect(failure()).toBe("The settings could not read who can open sales-review. The storage service replied to access with the status 502.");
    expect(radios()).toEqual([]);
    expect(shares()).toEqual([]);
    expect(hasSearch()).toBe(false);
  });

  test("show why both the change and the read after it failed", async () => {
    const record = salesReview("logged_in", [JOHN]);
    await opened(record, ALL, {
      ...readsOnce(record),
      unshare: () => Promise.reject(new StorageError("forbidden", "You may not remove the shares of jane/sales-review.")),
    });

    await pick("Private");

    expect(record).toMatchObject({ access: "acl", shares: [JOHN] });
    expect(failure()).toBe(
      "You may not remove the shares of jane/sales-review. The settings could not read who can open sales-review. The storage service replied to access with the status 502.",
    );
    expect(radios()).toEqual([]);
  });

  test("hand the plugin a change that fails after the user closed them", async () => {
    let refuse: (error: unknown) => void = () => undefined;
    const { lost, closed } = await opened(salesReview("all", [JOHN]), ALL, {
      setAccess: () =>
        new Promise((_, reject) => {
          refuse = reject;
        }),
    });
    await pick("Private");

    await pointerPress(button("Close"));
    await expect(closed).resolves.toBeUndefined();
    const refused = new StorageError("forbidden", "You may not change who may open jane/sales-review.");
    await step(() => {
      refuse(refused);
    });
    await settle();

    expect(shown()).toBeNull();
    expect(lost).toEqual([refused]);
  });

  test("hand the plugin nothing where a change works after the user closed them, though the read after it fails", async () => {
    const record = salesReview("all");
    let allow: () => void = () => undefined;
    const { lost } = await opened(record, ALL, {
      ...readsOnce(record),
      setAccess: () =>
        new Promise((resolve) => {
          allow = () => {
            record.access = "acl";
            resolve({});
          };
        }),
    });
    await pick("Private");

    await pointerPress(button("Close"));
    await step(() => {
      allow();
    });
    await settle();

    expect(record.access).toBe("acl");
    expect(lost).toEqual([]);
  });

  test("close on Close and on Escape, and as the signal aborts", async () => {
    const first = await opened();
    await pointerPress(button("Close"));
    await settle();
    expect(shown()).toBeNull();
    await expect(first.closed).resolves.toBeUndefined();

    const second = await opened();
    await step(() => {
      press(document.activeElement instanceof HTMLElement ? document.activeElement : openDialog(), "Escape");
    });
    await settle();
    expect(shown()).toBeNull();
    await expect(second.closed).resolves.toBeUndefined();

    const third = await opened();
    await step(() => {
      third.abort.abort();
    });
    expect(shown()).toBeNull();
    await expect(third.closed).resolves.toBeUndefined();
  });
});

describe("the sharing settings leave out what the backend's capabilities do not give", () => {
  test("the access without visibility, and with it the shares, which they read through access, leaving the search", async () => {
    const { calls } = await opened(salesReview("acl", [JOHN]), { ...ALL, visibility: false });

    expect(radios()).toEqual([]);
    expect(shares()).toEqual([]);
    expect(calls).toEqual([]);

    const field = await typed("ma");
    await pointerPress(optionFromLabel(field, "Mary Major"));
    await settle();

    expect(calls).toEqual(["findUsers", "findGroups", "share"]);
  });

  test.each([
    ["acl", [], ["Private", "Logged-in", "Public"], "Private"],
    ["acl", [JOHN], ["Restricted", "Logged-in", "Public"], "Restricted"],
    ["logged_in", [], ["Private", "Logged-in", "Public"], "Logged-in"],
    ["all", [JOHN], ["Restricted", "Logged-in", "Public"], "Public"],
  ] as const)("the shares and the search without sharing, for %s with %j shares, where one radio stands for acl", async (held, given, labels, picked) => {
    await opened(salesReview(held, given), { ...ALL, sharing: false });

    expect(radios()).toEqual(labels);
    expect(access()).toBe(picked);
    expect(shares()).toEqual([]);
    expect(hasSearch()).toBe(false);
  });

  test("the users without user_discovery", async () => {
    const { calls } = await opened(salesReview("acl", [ANALYSTS]), { ...ALL, user_discovery: false });

    const field = await typed("jo", "Share with a group");

    expect(calls).toEqual(["access", "findGroups"]);
    expect(optionLabels(field)).toEqual(["Journal club"]);
  });

  test("the groups without group_discovery", async () => {
    const { calls } = await opened(salesReview("acl", [ANALYSTS]), { ...ALL, group_discovery: false });

    const field = await typed("jo", "Share with a user");

    expect(calls).toEqual(["access", "findUsers"]);
    expect(optionLabels(field)).toEqual(["John Smith", "Johanna Berg"]);

    await step(() => {
      type(field, "zz");
    });
    await searched();
    expect(listNote(field)).toBe("No users found.");
  });

  test("the search without user_discovery and group_discovery", async () => {
    await opened(salesReview("acl", [JOHN]), { ...ALL, user_discovery: false, group_discovery: false });

    expect(shares()).toEqual(["John Smith: Can edit"]);
    expect(hasSearch()).toBe(false);
  });
});

// A generator of numbers in [0, 1) from a seed, mulberry32, so that a run of
// random changes repeats.
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("the sharing settings under random runs of changes", () => {
  // Each run starts from a record of a random access, with a random part of
  // the shares, and takes twelve random steps that the settings offer: a pick
  // of a radio, a switch of a share, a removal, or a share through the
  // search. After each step, the settings show the access as the backend
  // holds it, with Restricted for acl without shares only while the user
  // stays in Restricted. They list the backend's shares under Restricted, and
  // only those that can edit under Logged-in and Public.
  test.each([1, 2, 3, 4])("show what the backend holds after each step, from seed %i", async (seed) => {
    const random = seeded(seed);
    const one = <T,>(items: readonly T[]): T => {
      const item = items[Math.floor(random() * items.length)];
      if (item === undefined) throw new Error("No item to pick from.");
      return item;
    };
    const everyone: readonly StoredShare[] = [
      ...KNOWN_USERS.map((user) => ({ principal: user.principal, name: user.name, group: false, writable: random() < 0.5 })),
      ...KNOWN_GROUPS.map((group) => ({ principal: group.principal, name: group.name, group: true, writable: random() < 0.5 })),
    ];
    const { record } = await opened(
      salesReview(
        one(["acl", "logged_in", "all"] as const),
        everyone.filter(() => random() < 0.4),
      ),
    );
    // Whether the user stays in Restricted for acl, as the settings do.
    let restricting = false;
    const held = (): readonly StoredShare[] => record.shares ?? [];
    const radio = (): string => {
      if (record.access === "logged_in") return "Logged-in";
      if (record.access === "all") return "Public";
      return held().length > 0 || restricting ? "Restricted" : "Private";
    };
    const opensToEveryone = (): boolean => record.access === "logged_in" || record.access === "all";
    const listed = (): readonly StoredShare[] => (opensToEveryone() ? held().filter((share) => share.writable) : held());
    const listing = (): string[] =>
      listed().map((share) => {
        const name = `${share.name}${share.group ? ", Group" : ""}`;
        return opensToEveryone() ? name : `${name}: ${share.writable ? "Can edit" : "Can view"}`;
      });
    const steps: string[] = [];

    for (let i = 0; i < 12; i++) {
      const opens = radio() !== "Private";
      const kinds = [
        "pick",
        ...(opens && !opensToEveryone() && held().length > 0 ? ["switch"] : []),
        ...(opens && listed().length > 0 ? ["remove"] : []),
        ...(opens && listed().length < everyone.length ? ["add"] : []),
      ];
      const kind = one(kinds);
      if (kind === "pick") {
        const label = one(["Private", "Restricted", "Logged-in", "Public"]);
        steps.push(`pick ${label}`);
        const was = radio();
        await pick(label);
        if (label !== was) restricting = label === "Restricted";
        if (label === "Private") expect(record).toMatchObject({ access: "acl", shares: [] });
        if (label === "Restricted") expect(record.access).toBe("acl");
      } else if (kind === "switch") {
        const share = one(held());
        steps.push(`switch ${share.name}`);
        const writable = !share.writable;
        await picked(canDo(share.name), step, writable ? "Can edit" : "Can view");
        await settle();
        expect(held().find((each) => each.principal === share.principal)?.writable).toBe(writable);
      } else if (kind === "remove") {
        const share = one(listed());
        steps.push(`remove ${share.name}`);
        if (radio() === "Restricted") restricting = true;
        await pointerPress(button(`Remove ${share.name}`));
        await settle();
        expect(held().some((each) => each.principal === share.principal)).toBe(false);
      } else {
        const share = one(everyone.filter((each) => !listed().some((shared) => shared.principal === each.principal)));
        steps.push(`add ${share.name}`);
        const edits = opensToEveryone();
        const field = await typed(share.name.slice(0, 3), edits ? EDITS : SHARES);
        await pointerPress(optionFromLabel(field, share.name));
        await settle();
        expect(held().find((each) => each.principal === share.principal)?.writable).toBe(edits);
      }

      const context = steps.join(", ");
      expect(failure(), context).toBeNull();
      expect(access(), context).toBe(radio());
      expect(shares(), context).toEqual(radio() === "Private" ? [] : listing());
      expect(hasSearch(), context).toBe(radio() !== "Private");
    }
  });
});
