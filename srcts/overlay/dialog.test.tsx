// The look that the plugin's dialogs share, on happy-dom: the title of
// StorageDialog, the room below it, and the dialog's width, with and without
// `wide`.

import type { ReactElement } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { draw, openDialog } from "@blockr/ui/stubs";
import { StorageDialog } from "./index.ts";

// What unmounts each dialog that a test drew, before the page's body empties.
const drawn: (() => void)[] = [];

afterEach(() => {
  for (const unmount of drawn.splice(0)) unmount();
});

function open(dialog: ReactElement): void {
  drawn.push(draw(dialog).unmount);
}

function title(): HTMLElement {
  const found = document.getElementById(openDialog().getAttribute("aria-labelledby") ?? "");
  if (found === null) throw new Error("The dialog has no title.");
  return found;
}

// The largest width that the dialog gives the modal of blockr.ui around it,
// or "" if the modal keeps its own.
const maxWidth = (): string => openDialog().parentElement?.style.maxWidth ?? "";

describe("StorageDialog", () => {
  test("is named by its title, in the size of the theme variable --bk-text-lg", () => {
    open(
      <StorageDialog title="Share sales-review" onClose={() => undefined}>
        <p>Who can open it</p>
      </StorageDialog>,
    );

    expect(title().textContent).toBe("Share sales-review");
    expect(title().style.fontSize).toBe("var(--bk-text-lg)");
  });

  test("keeps 0.75rem below its title, so that its first part does not need a top margin", () => {
    open(
      <StorageDialog title="Share sales-review" onClose={() => undefined}>
        <p>Who can open it</p>
      </StorageDialog>,
    );

    expect(title().style.marginTop).toBe("0px");
    expect(title().style.marginBottom).toBe("0.75rem");
  });

  test("keeps the width of blockr.ui's modal, unless it is wide", () => {
    open(
      <StorageDialog title="Share sales-review" onClose={() => undefined}>
        <p>Who can open it</p>
      </StorageDialog>,
    );

    expect(maxWidth()).toBe("");
  });

  test("may grow a third wider than blockr.ui's modal if it is wide, for the columns of a table", () => {
    open(
      <StorageDialog title="All workflows" wide onClose={() => undefined}>
        <p>The table</p>
      </StorageDialog>,
    );

    expect(maxWidth()).toBe("calc(var(--bk-spacing) * 192)");
  });
});
