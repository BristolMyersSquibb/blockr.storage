// The notifications of Record storage, as its tests compare them with what
// they expect.
// The tests start Record storage beside other plugins, and core holds the
// notifications of the whole app.
// A notification is Record storage's if its source names the module of the
// plugin's class, whoever raised it: the plugin itself, core, or R in its
// reply to one of the plugin's requests
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.1.14#notifications).
// Core cannot tell which plugin calls the store.
// So a notification of such a call does not name a module, as for a board
// that the store refuses to open.
// A test of such a call looks for core's notification among all of core's.

import type { Notification, Severity } from "@blockr/core";
import type { Started } from "./started.ts";

/**
 * A notification of Record storage, as a test compares it: who raised it, its
 * code, what the user reads, and how serious it is.
 * R's conditions have no code.
 */
export type Notice =
  | {
      /** That the plugin or core raised it. */
      readonly kind: "module" | "core";
      /** The plugin's code or core's for what it is of. */
      readonly code: string;
      /** What the user reads. */
      readonly message: string;
      /** How serious it is. */
      readonly severity: Severity;
    }
  | {
      /** That R raised it. */
      readonly kind: "r";
      /** What the user reads. */
      readonly message: string;
      /** How serious it is. */
      readonly severity: Severity;
    };

/**
 * The notifications of Record storage that hold now, in the order that core
 * holds them.
 * Those of other plugins and of blocks do not count, and neither do those
 * that do not name a module.
 */
export function notices(of: Started): Notice[] {
  return of.stub.core.notifications.get().flatMap((n: Notification): Notice[] => {
    const module = n.source.module;
    if (module === undefined || !("plugin" in module.object) || module.object.plugin !== of.plugin) return [];
    if (n.source.kind === "r") return [{ kind: "r", message: n.message, severity: n.severity }];
    return [{ kind: n.source.kind, code: n.source.code, message: n.message, severity: n.severity }];
  });
}
