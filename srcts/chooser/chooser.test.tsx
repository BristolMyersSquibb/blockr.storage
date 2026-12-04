// The key chooser, as React draws it on the page: a modal dialog, "Choose a
// workflow ID", whose field "Workflow ID" starts from the key that suggest_key
// gives, which says where the user holds a record of the key, and which stays
// open with the failure's message where the backend refuses to create the
// record. It resolves with true once it created the record, and with false
// where it closed without one.

import { act } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { fieldError, find, openDialog, pointerPress, press, step, type } from "@blockr/ui/stubs";
import { chooseKey } from "./index.ts";
import type { KeyChoice } from "./index.ts";

// Waits for what React Aria scheduled, such as moving the focus.
async function settle(): Promise<void> {
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
}

// A promise and what resolves it.
function deferred<T>(): { readonly promise: Promise<T>; readonly resolve: (value: T) => void } {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

// What closes each chooser that a test left open, before the page's body
// empties.
const aborts: AbortController[] = [];

afterEach(async () => {
  await step(() => {
    for (const abort of aborts.splice(0)) abort.abort();
  });
});

// Opens the chooser with the choice that the test gives, over one whose
// suggestion is sales-review, which holds no key as taken, and whose submit
// takes every key, and waits until it shows. It gives the promise that the
// chooser resolves with, and the keys that the chooser submitted.
async function opened(given: Partial<KeyChoice> = {}) {
  const submitted: string[] = [];
  const choice: KeyChoice = {
    suggested: Promise.resolve("sales-review"),
    taken: () => false,
    submit: (key) => {
      submitted.push(key);
      return Promise.resolve(undefined);
    },
    ...given,
  };
  const abort = new AbortController();
  aborts.push(abort);
  let result: Promise<boolean> = Promise.resolve(false);
  await step(() => {
    result = chooseKey(choice, abort.signal);
  });
  await settle();
  return { result, submitted, abort };
}

const shown = (): Element | null => document.querySelector('[role="dialog"]');

const field = (): HTMLInputElement => find(openDialog(), "input", HTMLInputElement);

function button(label: string): HTMLButtonElement {
  const found = [...openDialog().querySelectorAll("button")].find((el) => el.textContent.trim() === label);
  if (found === undefined) throw new Error(`The dialog holds no button ${label}.`);
  return found;
}

describe("the key chooser", () => {
  test("is a modal dialog, Choose a workflow ID, whose field Workflow ID takes the key that suggest_key gives", async () => {
    await opened();

    const dialog = openDialog();
    const title = document.getElementById(dialog.getAttribute("aria-labelledby") ?? "");
    expect(title?.textContent).toBe("Choose a workflow ID");
    const label = document.getElementById(field().getAttribute("aria-labelledby")?.split(" ")[0] ?? "");
    expect(label?.textContent).toBe("Workflow ID");
    expect(field().value).toBe("sales-review");
    expect(fieldError(dialog)).toBeNull();
    expect(button("Save").disabled).toBe(false);
  });

  test("says why it opened, where the plugin gives a note", async () => {
    await opened({ note: "You may open the workflow jane/q3-cohorts but not save to it." });

    expect(openDialog().textContent).toContain("You may open the workflow jane/q3-cohorts but not save to it.");
  });

  test("keeps a key that the user types before the suggestion comes", async () => {
    const suggestion = deferred<string | undefined>();
    await opened({ suggested: suggestion.promise });
    expect(field().value).toBe("");

    await step(() => {
      type(field(), "my-key");
    });
    await step(() => {
      suggestion.resolve("sales-review");
    });
    await settle();

    expect(field().value).toBe("my-key");
  });

  test("leaves the field empty where the call fails, with Save greyed out, and submits nothing", async () => {
    const { submitted } = await opened({ suggested: Promise.resolve(undefined) });

    expect(field().value).toBe("");
    expect(button("Save").disabled).toBe(true);
    await step(() => {
      field().form?.requestSubmit();
    });
    expect(submitted).toEqual([]);
    expect(shown()).not.toBeNull();
  });

  test("takes no suggestion that rejects", async () => {
    await opened({ suggested: Promise.reject(new Error("The backend could not be reached.")) });

    expect(field().value).toBe("");
  });

  test("says where the user holds a record of the key, and greys Save out until the key is free", async () => {
    const { submitted } = await opened({ taken: (key) => key === "sales-review" });

    expect(fieldError(openDialog())).toBe("You already have a workflow with this ID.");
    expect(button("Save").disabled).toBe(true);
    await pointerPress(button("Save"));
    expect(submitted).toEqual([]);

    await step(() => {
      type(field(), "sales-review-2");
    });
    expect(fieldError(openDialog())).toBeNull();
    expect(button("Save").disabled).toBe(false);
  });

  test("creates the record on Save, closes, and resolves with true", async () => {
    const { result, submitted } = await opened();

    await pointerPress(button("Save"));
    await settle();

    expect(submitted).toEqual(["sales-review"]);
    expect(shown()).toBeNull();
    await expect(result).resolves.toBe(true);
  });

  // A browser submits the form as the user presses Enter in the field, which
  // happy-dom does not, so the test submits the form itself.
  test("creates the record under the key that the user typed, as its form submits", async () => {
    const { result, submitted } = await opened();

    await step(() => {
      type(field(), "my key");
    });
    await step(() => {
      field().form?.requestSubmit();
    });
    await settle();

    expect(submitted).toEqual(["my key"]);
    await expect(result).resolves.toBe(true);
  });

  test("greys Save out while it creates the record", async () => {
    const created = deferred<string | undefined>();
    const { result } = await opened({ submit: () => created.promise });

    await pointerPress(button("Save"));
    expect(button("Save").disabled).toBe(true);

    await step(() => {
      created.resolve(undefined);
    });
    await settle();
    await expect(result).resolves.toBe(true);
  });

  test("stays open and shows the failure's message where the backend refuses, until the user types again", async () => {
    const { submitted } = await opened({
      submit: (key) => {
        submitted.push(key);
        return Promise.resolve("Another page took the key sales-review in the meantime.");
      },
    });

    await pointerPress(button("Save"));
    await settle();

    expect(shown()).not.toBeNull();
    expect(fieldError(openDialog())).toBe("Another page took the key sales-review in the meantime.");
    expect(button("Save").disabled).toBe(false);

    await step(() => {
      type(field(), "sales-review-3");
    });
    expect(fieldError(openDialog())).toBeNull();
  });

  test("closes on Cancel, and resolves with false", async () => {
    const { result, submitted } = await opened();

    await pointerPress(button("Cancel"));
    await settle();

    expect(shown()).toBeNull();
    expect(submitted).toEqual([]);
    await expect(result).resolves.toBe(false);
  });

  test("closes on Escape, and resolves with false", async () => {
    const { result } = await opened();

    await step(() => {
      press(document.activeElement instanceof HTMLElement ? document.activeElement : openDialog(), "Escape");
    });
    await settle();

    expect(shown()).toBeNull();
    await expect(result).resolves.toBe(false);
  });

  test("closes as the signal aborts, and opens nowhere where it aborted already", async () => {
    const { result, abort } = await opened();

    await step(() => {
      abort.abort();
    });
    expect(shown()).toBeNull();
    await expect(result).resolves.toBe(false);

    await expect(chooseKey({ suggested: Promise.resolve("sales-review"), taken: () => false, submit: () => Promise.resolve(undefined) }, abort.signal)).resolves.toBe(false);
    expect(shown()).toBeNull();
  });
});
