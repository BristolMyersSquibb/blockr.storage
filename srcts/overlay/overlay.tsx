// How the plugin's dialogs open: each draws itself at the end of the
// document's body, and resolves once it closes, with what it gives back, such
// as whether the key chooser created a record. A dialog closes as the user
// closes it, or as its signal aborts, as the plugin's start on a board aborts
// as the next board opens.

import type { ReactElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

/**
 * Draws what `render` gives at the end of the document's body, and resolves
 * once it closes, removing what it drew. It resolves with the value that the
 * dialog passes to the function that `render` takes, or with `aborted` as the
 * signal aborts, and at once, drawing nothing, if the signal has aborted
 * already.
 */
export function openOverlay<T>(render: (close: (value: T) => void) => ReactElement, aborted: T, signal?: AbortSignal, doc: Document = document): Promise<T> {
  return new Promise((resolve) => {
    if (signal?.aborted === true) {
      resolve(aborted);
      return;
    }
    const el = doc.createElement("div");
    doc.body.append(el);
    const root = createRoot(el);
    let open = true;
    const close = (value: T): void => {
      if (!open) return;
      open = false;
      signal?.removeEventListener("abort", abort);
      // React refuses to unmount a root while it renders, as when the drafts
      // dialog closes from an effect once no draft is left, so the root goes
      // once React is done.
      queueMicrotask(() => {
        root.unmount();
        el.remove();
        resolve(value);
      });
    };
    const abort = (): void => {
      close(aborted);
    };
    signal?.addEventListener("abort", abort);
    flushSync(() => {
      root.render(render(close));
    });
  });
}
