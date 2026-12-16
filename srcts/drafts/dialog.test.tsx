// The drafts dialog, as React draws it on the page: a modal dialog, "Recover
// drafts", whose table names each draft that waits and says how long ago it
// was written, each with Restore and Discard. Restore closes the dialog first,
// and greys out while the plugin saves or opens a board. The dialog closes
// once no draft is left, as the user closes it, and as the signal aborts.

import { act } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { openDialog, pointerPress, press, rows, rowTexts, step } from "@blockr/ui/stubs";
import { showDrafts } from "./index.ts";
import type { DraftRow, DraftsChoice } from "./index.ts";

// Waits for what React Aria scheduled, such as moving the focus.
async function settle(): Promise<void> {
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
}

// What closes each dialog that a test left open, before the page's body
// empties.
const aborts: AbortController[] = [];

afterEach(async () => {
  await step(() => {
    for (const abort of aborts.splice(0)) abort.abort();
  });
});

// The plugin's side of the dialog.
// The test changes the side's drafts and busy() as the plugin would, and the
// side records what the dialog asked of it.
function plugin(drafts: DraftRow[]) {
  const listeners = new Set<() => void>();
  const restored: string[] = [];
  const discarded: string[] = [];
  let busy = false;
  const changed = (): void => {
    for (const listener of [...listeners]) listener();
  };
  const choice: DraftsChoice = {
    rows: () => drafts,
    busy: () => busy,
    subscribe: (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    restore: (id) => {
      restored.push(id);
    },
    discard: (id) => {
      discarded.push(id);
      drafts = drafts.filter((row) => row.id !== id);
      changed();
    },
  };
  return {
    choice,
    restored,
    discarded,
    setBusy: (value: boolean) => {
      busy = value;
      changed();
    },
  };
}

// Opens the dialog over the drafts given, and waits until it shows.
// It gives the plugin's side and the promise that showDrafts() returns, which
// resolves as the dialog closes.
async function opened(drafts: DraftRow[]) {
  const side = plugin(drafts);
  const abort = new AbortController();
  aborts.push(abort);
  let result: Promise<void> = Promise.resolve();
  await step(() => {
    result = showDrafts(side.choice, abort.signal);
  });
  await settle();
  return { ...side, result, abort };
}

const DRAFTS: DraftRow[] = [
  { id: "john", label: "john/q3-cohorts", ago: "Just now" },
  { id: "unsaved", label: "Iris review", ago: "2 mins ago" },
];

const shown = (): Element | null => document.querySelector('[role="dialog"]');

// The button of the label in the row of the text given, or in the dialog
// itself.
function button(label: string, row?: string): HTMLButtonElement {
  const within = row === undefined ? openDialog() : rows(openDialog()).find((el) => el.textContent.includes(row));
  const found = [...(within?.querySelectorAll("button") ?? [])].find((el) => el.textContent.trim() === label);
  if (found === undefined) throw new Error(`The dialog holds no button ${label}${row === undefined ? "" : ` in the row of ${row}`}.`);
  return found;
}

describe("the drafts dialog", () => {
  test("is a modal dialog, Recover drafts, whose rows name each draft and say how long ago it was written, in the order given", async () => {
    await opened(DRAFTS);

    const dialog = openDialog();
    const title = document.getElementById(dialog.getAttribute("aria-labelledby") ?? "");
    expect(title?.textContent).toBe("Recover drafts");
    expect(dialog.textContent).toContain("These boards hold changes that were never saved.");
    expect(rowTexts(dialog)).toEqual(["john/q3-cohortsJust nowRestoreDiscard", "Iris review2 mins agoRestoreDiscard"]);
  });

  test("Restore closes the dialog, and then restores the draft", async () => {
    const { restored, result } = await opened(DRAFTS);

    await pointerPress(button("Restore", "Iris review"));
    await settle();

    expect(restored).toEqual(["unsaved"]);
    expect(shown()).toBeNull();
    await expect(result).resolves.toBeUndefined();
  });

  test("Restore greys out while the plugin saves or opens a board", async () => {
    const { restored, setBusy } = await opened(DRAFTS);

    await step(() => {
      setBusy(true);
    });
    expect(button("Restore", "Iris review").disabled).toBe(true);
    await pointerPress(button("Restore", "Iris review"));
    expect(restored).toEqual([]);

    await step(() => {
      setBusy(false);
    });
    expect(button("Restore", "Iris review").disabled).toBe(false);
  });

  test("Discard deletes the draft, and the dialog closes once no draft is left", async () => {
    const { discarded, result } = await opened(DRAFTS);

    await pointerPress(button("Discard", "john/q3-cohorts"));
    await settle();
    expect(discarded).toEqual(["john"]);
    expect(rowTexts(openDialog())).toEqual(["Iris review2 mins agoRestoreDiscard"]);

    await pointerPress(button("Discard", "Iris review"));
    await settle();

    expect(discarded).toEqual(["john", "unsaved"]);
    expect(shown()).toBeNull();
    await expect(result).resolves.toBeUndefined();
  });

  test("closes on Close and on Escape, restoring nothing", async () => {
    const first = await opened(DRAFTS);
    await pointerPress(button("Close"));
    await settle();
    expect(shown()).toBeNull();
    await expect(first.result).resolves.toBeUndefined();

    const second = await opened(DRAFTS);
    await step(() => {
      press(openDialog(), "Escape");
    });
    await settle();

    expect(shown()).toBeNull();
    await expect(second.result).resolves.toBeUndefined();
    expect([...first.restored, ...second.restored]).toEqual([]);
  });

  test("closes as the signal aborts, as the next board opens", async () => {
    const { abort, result } = await opened(DRAFTS);

    await step(() => {
      abort.abort();
    });
    await settle();

    expect(shown()).toBeNull();
    await expect(result).resolves.toBeUndefined();
  });

  test("opens no dialog for a signal that aborted already", async () => {
    const abort = new AbortController();
    abort.abort();

    await expect(showDrafts(plugin(DRAFTS).choice, abort.signal)).resolves.toBeUndefined();
    expect(shown()).toBeNull();
  });
});
