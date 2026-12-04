// How the plugin's dialogs open and close, on happy-dom.

import { step } from "@blockr/ui/stubs";
import { describe, expect, test } from "vitest";
import { openOverlay } from "./index.ts";

describe("openOverlay()", () => {
  test("draws at the end of the body, and resolves with the value that it closes with, once, removing what it drew", async () => {
    let close: ((value: string) => void) | undefined;
    let closed: Promise<string> = Promise.resolve("");
    await step(() => {
      closed = openOverlay<string>(
        (done) => {
          close = done;
          return <p>The dialog</p>;
        },
        "aborted",
      );
    });

    expect(document.body.lastElementChild?.textContent).toBe("The dialog");

    await step(() => {
      close?.("saved");
      close?.("saved again");
    });

    await expect(closed).resolves.toBe("saved");
    expect(document.body.textContent).not.toContain("The dialog");
  });

  test("resolves with the value given for an abort as the signal aborts", async () => {
    const aborts = new AbortController();
    let closed: Promise<string> = Promise.resolve("");
    await step(() => {
      closed = openOverlay<string>(() => <p>The dialog</p>, "aborted", aborts.signal);
    });

    await step(() => {
      aborts.abort();
    });

    await expect(closed).resolves.toBe("aborted");
    expect(document.body.textContent).not.toContain("The dialog");
  });

  test("draws nothing, and resolves at once, if the signal has aborted already", async () => {
    const aborts = new AbortController();
    aborts.abort();

    const closed = openOverlay<string>(() => <p>The dialog</p>, "aborted", aborts.signal);

    await expect(closed).resolves.toBe("aborted");
    expect(document.body.textContent).not.toContain("The dialog");
  });
});
