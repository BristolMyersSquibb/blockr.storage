// The storage controls of Record storage, which every frontend draws, as The
// controls has them
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-controls):
// those of today's piece of the navbar, in today's order, each one of core's
// three kinds. They are the workflows menu, the save status, the Save menu and,
// for a user who is signed in, the avatar.
// A frontend may place each of them apart from the rest by its id, as a dock
// app places the avatar with navbar_storage("avatar").
//
// If the plugin reaches no backend, the controls save and open files instead,
// as core's own Save and Open do, and a status says why no records show. If
// the backend saves nothing, Save saves a file too
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#without-a-backend).
//
// The controls call a record a workflow, as today's do. Under the load lock,
// which fixes the app to its opening board, they leave out what opens a board.

import type { StorageControl } from "@blockr/core";
import type { Key, ListRecordsReply, Owner, RecordVersionsReply, Time, UserReply, Version } from "../client/index.ts";
import { ago, initials, otherApi, recordLabel, savedAgo, savedAt } from "./labels.ts";

/** A record of the listing, as `list_records` gives it. */
export type Listed = ListRecordsReply["records"][number];

/** A version of a record, as `record_versions` gives it. */
export type ListedVersion = RecordVersionsReply["versions"][number];

/**
 * What the plugin misses if it reaches no backend, although R named one: a
 * sign-in to the service, which refused the backend's user with
 * `unauthorized`, with the URL of the service's sign-in if the service gave
 * one, or a backend that speaks the version of the storage API that the client
 * speaks, with the version that the backend speaks instead.
 */
export type Missing = { readonly missing: "sign_in"; readonly signIn: string | undefined } | { readonly missing: "api"; readonly api: number };

/** The record that the plugin opened or saved last, with the version that is open. */
export interface OpenVersion {
  /** The record's owner. */
  readonly owner: Owner;
  /** The record's key. */
  readonly key: Key;
  /** The version that is open. */
  readonly version: Version;
  /** When that version was saved. */
  readonly saved: Time;
}

// What the controls show, as the plugin holds it as they are drawn.
export interface View {
  // Whether the load lock is on.
  readonly lock: boolean;
  // Whether the backend has answered the plugin's questions as it starts, its
  // capabilities and its user, which Save needs, since they say whether it
  // saves a record or a file.
  readonly ready: boolean;
  // What the plugin misses, if it reaches no backend although R named one.
  readonly missing: Missing | undefined;
  // What the plugin does, where it saves or opens a board.
  readonly busy: "saving" | "opening" | undefined;
  // The user whom the backend knows, once its reply has come.
  readonly user: UserReply | undefined;
  // Whether the user signed in to the backend, on Connect or to a service,
  // rather than being the account that R runs under.
  readonly signedIn: boolean;
  // The listing, once it has come, the latest save first, and undefined where
  // it failed.
  readonly records: readonly Listed[] | undefined;
  // The open record, or undefined where no record holds the board.
  readonly open: OpenVersion | undefined;
  // The versions of the open record, the latest first, once they have come.
  readonly versions: readonly ListedVersion[] | undefined;
  // Whether the backend keeps versions, which it does unless its capabilities
  // say otherwise.
  readonly versioning: boolean;
  // Whether the backend saves records, which it does unless its capabilities
  // say otherwise.
  readonly saving: boolean;
  // The time now.
  readonly now: Date;
}

// What the controls run.
export interface Actions {
  // Save: it adds a version to the open record, or asks for a key where no
  // record holds the board. If the plugin reaches no backend, or the backend
  // saves nothing, it downloads the board's file instead.
  readonly save: () => Promise<void>;
  // "Save as new workflow…": it asks for a key, and creates a record under it.
  readonly saveAs: () => Promise<void>;
  // Download: it downloads the open version.
  readonly download: () => Promise<void>;
  // Opens the record's version, or its latest where no version is given.
  readonly open: (owner: Owner, key: Key, version?: Version) => Promise<void>;
  // "New workflow": it opens the board that R sent.
  readonly newBoard: () => Promise<void>;
  // "New in a new tab": it opens the app's URL without a record in a new tab.
  readonly newTab: () => Promise<void>;
  // Open, which the controls give if the plugin reaches no backend: it opens
  // the board in a file that the user picks.
  readonly openFile: () => Promise<void>;
  // "Sign in": it opens the service's sign-in at the URL in a new tab.
  readonly signIn: (url: string) => Promise<void>;
}

// How many records the workflows menu holds, and how many versions the
// version history holds.
const RECORDS = 10;
const VERSIONS = 3;

// The storage controls, in the order in which a frontend draws them.
export function controlsOf(view: View, actions: Actions): StorageControl[] {
  if (view.missing !== undefined) return withoutBackend(view, view.missing, actions);
  const avatar = avatarOf(view);
  return [workflows(view, actions), saveStatus(view), saveMenu(view, actions), ...(avatar === undefined ? [] : [avatar])];
}

// The workflows menu, named after the open record, or "Untitled workflow"
// where no record holds the board. It holds the ten records of the latest
// saves, each of which opens its record in place, then "New workflow" and "New
// in a new tab". Until the listing comes, and where it fails, it holds those
// two rows alone. Under the load lock, a status with the same text takes its
// place, since all but its last row open a board, and that row leaves the
// app's opening board.
function workflows(view: View, actions: Actions): StorageControl {
  const label = view.open === undefined ? "Untitled workflow" : recordLabel(view.open, view.user?.owner);
  if (view.lock) return { kind: "status", id: "workflows", text: label };
  const opens = view.busy !== undefined;
  const records = (view.records ?? []).slice(0, RECORDS).map(
    (record, i): StorageControl => ({
      kind: "button",
      id: `open-${String(i + 1)}`,
      label: recordLabel(record, view.user?.owner),
      ...tooltip(savedAgo(record.saved, view.now)),
      disabled: opens,
      run: () => actions.open(record.owner, record.key),
    }),
  );
  return {
    kind: "menu",
    id: "workflows",
    label,
    items: [
      ...records,
      newWorkflow(view, actions),
      { kind: "button", id: "new-tab", label: "New in a new tab", run: actions.newTab },
    ],
  };
}

// "New workflow", which opens the board that R sent. It greys out while the
// plugin saves or opens a board.
function newWorkflow(view: View, actions: Actions): StorageControl {
  return { kind: "button", id: "new", label: "New workflow", disabled: view.busy !== undefined, run: actions.newBoard };
}

// The save status: "Read-only" if the backend saves nothing, "Saving…" while
// a save runs, "Not saved" if no record holds the board, and otherwise how
// long ago the open version was saved, with the time of the save as its
// tooltip.
function saveStatus(view: View): StorageControl {
  if (!view.saving) return { kind: "status", id: "status", text: "Read-only", tooltip: "You may open workflows here but not save them." };
  if (view.busy === "saving") return { kind: "status", id: "status", text: "Saving…" };
  if (view.open === undefined) return { kind: "status", id: "status", text: "Not saved" };
  return { kind: "status", id: "status", text: ago(view.open.saved, view.now), ...tooltip(savedAt(view.open.saved, view.now)) };
}

// The Save menu: "Save…" alone if no record holds the board, and otherwise
// Save, "Save as new workflow…", Download and the version history. If the
// backend saves nothing, Save downloads the board's file in place of both
// saves. Save and "Save as new workflow…" grey out while the plugin saves or
// opens a board, and until the backend has said whether it saves records.
function saveMenu(view: View, actions: Actions): StorageControl {
  const blocked = !view.ready || view.busy !== undefined;
  const { open } = view;
  const items: StorageControl[] = [];
  if (!view.saving) {
    items.push(saveFile(view, actions));
  } else if (open === undefined) {
    items.push({ kind: "button", id: "save", label: "Save…", shortcut: "Mod+S", disabled: blocked, run: actions.save });
  } else {
    items.push(
      { kind: "button", id: "save", label: "Save", shortcut: "Mod+S", disabled: blocked, run: actions.save },
      { kind: "button", id: "save-as", label: "Save as new workflow…", shortcut: "Mod+Shift+S", disabled: blocked, run: actions.saveAs },
    );
  }
  if (open !== undefined) {
    items.push({ kind: "button", id: "download", label: "Download", run: actions.download });
    if (!view.lock && view.versioning) items.push(versionHistory(open, view, actions));
  }
  return { kind: "menu", id: "save-menu", label: "Save", items };
}

// Save, if the plugin saves no record: it downloads the board's file, as
// core's Save does. It greys out while the plugin opens a board.
function saveFile(view: View, actions: Actions): StorageControl {
  return {
    kind: "button",
    id: "save",
    label: "Save",
    tooltip: "Download the workflow as a file",
    shortcut: "Mod+S",
    disabled: view.busy !== undefined,
    run: actions.save,
  };
}

// The controls if the plugin reaches no backend: "New workflow", Open,
// which opens the board in a file that the user picks, and Save, which
// downloads the board's file, then a status that says why no records show,
// with what is missing as its tooltip. If the service gave its sign-in, a
// button "Sign in" follows the status, since a status runs nothing. Under the
// load lock, the controls leave out New and Open, which open a board.
function withoutBackend(view: View, missing: Missing, actions: Actions): StorageControl[] {
  const opens = view.busy !== undefined;
  const controls: StorageControl[] = view.lock
    ? []
    : [
        newWorkflow(view, actions),
        { kind: "button", id: "open", label: "Open", tooltip: "Open a workflow from a file", disabled: opens, run: actions.openFile },
      ];
  controls.push(saveFile(view, actions));
  if (missing.missing === "api") {
    controls.push({ kind: "status", id: "status", text: "Storage unavailable", tooltip: otherApi(missing.api) });
    return controls;
  }
  controls.push({ kind: "status", id: "status", text: "Not signed in", tooltip: "Sign in to the storage service to open and save workflows." });
  const url = missing.signIn;
  if (url !== undefined) controls.push({ kind: "button", id: "sign-in", label: "Sign in", run: () => actions.signIn(url) });
  return controls;
}

// The version history: the last three versions of the open record, each
// labeled with how long ago it was saved and with the time of the save as its
// tooltip, each of which opens its version. The open version is marked
// "(Current)" and greyed out, since it opens nothing. Until the versions come,
// the menu holds the open version alone.
function versionHistory(open: OpenVersion, view: View, actions: Actions): StorageControl {
  const versions = view.versions ?? [{ version: open.version, saved: open.saved }];
  return {
    kind: "menu",
    id: "versions",
    label: "Version history",
    items: versions.slice(0, VERSIONS).map((version, i): StorageControl => {
      const current = version.version === open.version;
      const when = ago(version.saved, view.now);
      return {
        kind: "button",
        id: `version-${String(i + 1)}`,
        label: current ? `${when} (Current)` : when,
        ...tooltip(savedAt(version.saved, view.now)),
        disabled: current || view.busy !== undefined,
        run: () => actions.open(open.owner, open.key, version.version),
      };
    }),
  };
}

// The avatar, a status with the initials of the user whom the backend knows,
// and the user's name as its tooltip, for a user who signed in. The folder
// backend gives none, since its user is the account that R runs under.
function avatarOf(view: View): StorageControl | undefined {
  if (!view.signedIn || view.user === undefined) return undefined;
  const text = initials(view.user.name);
  return text === "" ? undefined : { kind: "status", id: "avatar", text, tooltip: view.user.name };
}

// The tooltip of a control, where it has one.
function tooltip(text: string | undefined): { readonly tooltip?: string } {
  return text === undefined ? {} : { tooltip: text };
}
