// The storage controls of Record storage, which every frontend draws, as The
// controls has them
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-controls):
// those of today's piece of the navbar, in today's order, each one of core's
// three kinds. They are the workflows menu, the drafts button while any draft
// waits, the save status, the Save menu and, for a user who is signed in, the
// avatar.
// A frontend may place each of them apart from the rest by its id, as a dock
// app places the avatar with navbar_storage("avatar").
// "All workflows…" opens the dialog of records, which holds what a menu
// cannot, such as the search. "All versions…" opens the dialog of versions,
// which lists every version of the open record.
//
// If the backend saves nothing, both saves grey out, and the save status says
// that the user may open workflows but not save them
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#without-a-backend).
//
// "Share…" opens the sharing settings of the open record. It shows where the
// backend's capabilities give sharing or visibility, and the user owns the
// record.
//
// The controls call a record a workflow, as today's do. Under the load lock,
// which fixes the app to its opening board, they leave out what opens a board.

import type { StorageControl } from "@blockr/core";
import type { Key, Owner, Time, UserReply, Version } from "../client/index.ts";
import { ago, initials, recordLabel, savedAgo, savedAt } from "../labels/index.ts";
import { sameRecord } from "../records/index.ts";
import type { Listed, ListedVersion } from "../records/index.ts";
import type { DraftStatus } from "./drafting.ts";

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
  // capabilities and its user, and the plugin uses the backend. Saving needs
  // both answers, since the capabilities say whether the backend saves records.
  readonly ready: boolean;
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
  // Whether the backend shares records with users and groups, and whether it
  // sets who may open them, which it does only where its capabilities say so.
  readonly sharing: boolean;
  readonly visibility: boolean;
  // How many drafts wait to be restored, which the drafts button counts.
  readonly drafts: number;
  // What the save status says of the board's draft: that the plugin wrote it,
  // or that a write failed, and why.
  readonly draft: DraftStatus;
  // The time now.
  readonly now: Date;
}

// What the controls run.
export interface Actions {
  // Save: it adds a version to the open record, or asks for a key where no
  // record holds the board.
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
  // "All workflows…": it opens the dialog of records.
  readonly all: () => Promise<void>;
  // "All versions…": it opens the dialog of versions.
  readonly allVersions: () => Promise<void>;
  // "Share…": it opens the sharing settings of the open record.
  readonly share: () => Promise<void>;
  // The drafts button: it opens the drafts dialog.
  readonly drafts: () => Promise<void>;
}

// How many records the workflows menu holds, and how many versions the
// version history holds.
const RECORDS = 10;
const VERSIONS = 3;

// The storage controls, in the order in which a frontend draws them. Under the
// load lock, they leave out the workflows menu, since each of its rows opens
// another board or leaves the app's opening board.
export function controlsOf(view: View, actions: Actions): StorageControl[] {
  const menu = view.lock ? [] : [workflows(view, actions)];
  const drafts = draftsOf(view, actions);
  const avatar = avatarOf(view);
  return [
    ...menu,
    ...(drafts === undefined ? [] : [drafts]),
    saveStatus(view),
    saveMenu(view, actions),
    ...(avatar === undefined ? [] : [avatar]),
  ];
}

// The workflows menu, labeled "Open", since each of its rows opens something.
// It holds the ten records of the latest saves other than the open one, each
// of which opens its record in place, then "All workflows…", "New workflow"
// and "New in a new tab". A record's row says the record's name from the
// listing, or the record's key if the listing gives no name, as for a pin that
// another tool created. Two records may hold boards of the same name, so the
// row's tooltip gives the record's key, with how long ago the record was
// saved. Until the listing comes, and if it fails, the menu holds its last
// three rows alone. The tooltip of the save status names the open record.
function workflows(view: View, actions: Actions): StorageControl {
  const { open } = view;
  const opens = view.busy !== undefined;
  const others = (view.records ?? []).filter((record) => !sameRecord(open, record));
  const records = others.slice(0, RECORDS).map(
    (record, i): StorageControl => ({
      kind: "button",
      id: `open-${String(i + 1)}`,
      label: record.name ?? recordLabel(record, view.user?.owner),
      tooltip: recordTooltip(record, savedAgo(record.saved, view.now), view),
      disabled: opens,
      run: () => actions.open(record.owner, record.key),
    }),
  );
  return {
    kind: "menu",
    id: "workflows",
    label: "Open",
    items: [
      ...records,
      { kind: "button", id: "all", label: "All workflows…", run: actions.all },
      { kind: "button", id: "new", label: "New workflow", disabled: opens, run: actions.newBoard },
      { kind: "button", id: "new-tab", label: "New in a new tab", run: actions.newTab },
    ],
  };
}

// The tooltip that names a record by its label, then says when the record was
// saved, as "jane/q3-cohorts · Saved 2 days ago". It is the label alone if
// `saved` is undefined, as it is if the record's time is no time.
function recordTooltip(record: { readonly owner: Owner; readonly key: Key }, saved: string | undefined, view: View): string {
  const label = recordLabel(record, view.user?.owner);
  return saved === undefined ? label : `${label} · ${saved}`;
}

// The drafts button, such as "2 drafts", which shows while any draft waits and
// opens the drafts dialog. Under the load lock, and if the app turns drafts off, no
// draft waits.
function draftsOf(view: View, actions: Actions): StorageControl | undefined {
  if (view.drafts === 0) return undefined;
  const label = view.drafts === 1 ? "1 draft" : `${String(view.drafts)} drafts`;
  return { kind: "button", id: "drafts", label, tooltip: "Unsaved work from an earlier session", run: actions.drafts };
}

// The save status: "Saving…" while a save runs, "Saved as draft" once the
// plugin wrote the board's draft, "Autosave failed" once a write failed, with
// why as its tooltip, "Read-only" if the backend saves nothing, "Not saved" if
// no record holds the board, and otherwise how long ago the open version was
// saved.
// While a record is open, the tooltip of that time, of "Saved as draft" and of
// "Read-only" names the record, as the rows of the workflows menu name theirs,
// and gives the time when the open version was saved, as
// "sales-review · Saved at 14:32".
// So the user sees which record is open, also while the edits since that
// version sit in a draft, and if the backend saves nothing.
// The tooltip of "Read-only" then says that the user may not save here.
function saveStatus(view: View): StorageControl {
  const { open } = view;
  const record = open === undefined ? undefined : recordTooltip(open, savedAt(open.saved, view.now), view);
  const named = record === undefined ? {} : { tooltip: record };
  if (view.busy === "saving") return { kind: "status", id: "status", text: "Saving…" };
  if (view.draft?.kind === "drafted") return { kind: "status", id: "status", text: "Saved as draft", ...named };
  if (view.draft?.kind === "failed") return { kind: "status", id: "status", text: "Autosave failed", tooltip: view.draft.why };
  if (!view.saving) {
    const why = "You may open workflows here but not save them.";
    return { kind: "status", id: "status", text: "Read-only", tooltip: record === undefined ? why : `${record}. ${why}` };
  }
  if (open === undefined) return { kind: "status", id: "status", text: "Not saved" };
  return { kind: "status", id: "status", text: ago(open.saved, view.now), ...named };
}

// The Save menu: "Save…" alone if no record holds the board, and otherwise
// Save, "Save as new workflow…", Download, the version history and "Share…".
// Save and "Save as new workflow…" grey out while the plugin saves or opens a
// board, until the backend has answered as the plugin starts, and if the
// backend saves nothing.
function saveMenu(view: View, actions: Actions): StorageControl {
  const blocked = !view.ready || !view.saving || view.busy !== undefined;
  const { open } = view;
  if (open === undefined) {
    return {
      kind: "menu",
      id: "save-menu",
      label: "Save",
      items: [{ kind: "button", id: "save", label: "Save…", shortcut: "Mod+S", disabled: blocked, run: actions.save }],
    };
  }
  const items: StorageControl[] = [
    { kind: "button", id: "save", label: "Save", shortcut: "Mod+S", disabled: blocked, run: actions.save },
    { kind: "button", id: "save-as", label: "Save as new workflow…", shortcut: "Mod+Shift+S", disabled: blocked, run: actions.saveAs },
    { kind: "button", id: "download", label: "Download", run: actions.download },
  ];
  if (!view.lock && view.versioning) items.push(versionHistory(open, view, actions));
  if ((view.sharing || view.visibility) && open.owner === view.user?.owner) {
    items.push({ kind: "button", id: "share", label: "Share…", run: actions.share });
  }
  return { kind: "menu", id: "save-menu", label: "Save", items };
}

// The version history: the last three versions of the open record, each
// labeled with how long ago it was saved and with the time of the save as its
// tooltip, each of which opens its version, then "All versions…". The open
// version is marked "(Current)" and greyed out, since it opens nothing. Until
// the versions come, the menu holds the open version alone before "All
// versions…".
function versionHistory(open: OpenVersion, view: View, actions: Actions): StorageControl {
  const versions = view.versions ?? [{ version: open.version, saved: open.saved }];
  return {
    kind: "menu",
    id: "versions",
    label: "Version history",
    items: [
      ...versions.slice(0, VERSIONS).map((version, i): StorageControl => {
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
      { kind: "button", id: "all-versions", label: "All versions…", run: actions.allVersions },
    ],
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
