// Draws an overlay of the plugin, the key chooser or the drafts dialog, in a
// React root of its own at the end of the document's body, until the overlay
// closes or the signal aborts.

import type { ReactElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

/**
 * Draws what `render` gives at the end of the document's body, and resolves
 * with the value that the overlay closes with, or with `aborted` once the
 * signal aborts first. Where the signal aborted already, it draws nothing.
 */
export function showOverlay<T>(render: (close: (value: T) => void) => ReactElement, aborted: T, signal?: AbortSignal, doc: Document = document): Promise<T> {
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
      // React refuses to unmount a root while it renders, as where an overlay
      // closes from an effect, so the root goes once React is done.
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
