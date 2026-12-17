// Record storage's own notifications, as its tests compare them with what
// they expect.
// The tests start Record storage beside other plugins, and core holds the
// notifications of the whole app.
// A notification is Record storage's own if its source names the module of
// the plugin's class.
// That holds whoever raised it: the plugin itself, core, or R in its reply to
// one of the plugin's requests
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.1.14#notifications).
// Some of core's notifications do not name a module.
// Core cannot tell which plugin calls the store, so its notification of a
// board that the store refuses to open does not name one.
// Its notification of what the store leaves out of a board concerns the
// whole board, and does not name one either.
// A test that checks such a notification looks for it among the
// notifications that core raised during one step of the test.

import type { Notification, Severity } from "@blockr/core";
import type { Started } from "./started.ts";

/**
 * One of Record storage's own notifications, as a test compares it: who
 * raised it, its code, what the user reads, and how serious it is.
 * R's conditions have no code.
 */
export type OwnNotification =
  | {
      /** That Record storage itself or core raised it. */
      readonly kind: "module" | "core";
      /** Record storage's code or core's for what it is of. */
      readonly code: string;
      readonly message: string;
      readonly severity: Severity;
    }
  | {
      /** That R raised it, in its reply to one of Record storage's requests. */
      readonly kind: "r";
      readonly message: string;
      readonly severity: Severity;
    };

/**
 * Record storage's own notifications that hold now, in the order that core
 * holds them.
 * Those of other plugins and of blocks do not count, and neither do those
 * that do not name a module.
 */
export function ownNotifications(of: Started): OwnNotification[] {
  return of.stub.core.notifications.get().flatMap((n: Notification): OwnNotification[] => {
    const module = n.source.module;
    if (module === undefined || !("plugin" in module.object) || module.object.plugin !== of.plugin) return [];
    if (n.source.kind === "r") return [{ kind: "r", message: n.message, severity: n.severity }];
    return [{ kind: n.source.kind, code: n.source.code, message: n.message, severity: n.severity }];
  });
}
