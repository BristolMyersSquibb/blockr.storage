// The look that the plugin's dialogs share, on happy-dom: the title of
// StorageDialog, and its width, with and without a table.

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

// The title that names the dialog.
function title(): HTMLElement {
  const found = document.getElementById(openDialog().getAttribute("aria-labelledby") ?? "");
  if (found === null) throw new Error("The dialog has no title.");
  return found;
}

// The largest width that the dialog gives blockr.ui's modal, which holds it,
// or "" where the modal keeps its own.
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

  test("keeps the width of blockr.ui's modal, unless it is wide", () => {
    open(
      <StorageDialog title="Share sales-review" onClose={() => undefined}>
        <p>Who can open it</p>
      </StorageDialog>,
    );

    expect(maxWidth()).toBe("");
  });

  test("may grow to 48rem if it is wide, for the columns of a table", () => {
    open(
      <StorageDialog title="All workflows" wide onClose={() => undefined}>
        <p>The table</p>
      </StorageDialog>,
    );

    expect(maxWidth()).toBe("48rem");
  });
});
