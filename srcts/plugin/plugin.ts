// Record storage, the storage plugin of blockr.storage: the `storage` of its
// plugin class, whose controls save the board as a record and open records,
// and its `start`
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3).
//
// Opening a board starts core again, and the plugin's start with it
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.1.8#opening-a-board).
// So what has to outlive an opening lives in what recordStorage() makes, which
// the module of the plugin's class makes once per page: the backend with the
// client of the storage API, the backend's capabilities and user, the
// listing, the open record with its versions, the board object and the
// board's text that the plugin opened or saved last, and the drafts of
// unsaved work (./drafting.ts).
// The drafts work without a backend.
// "All workflows…" opens the dialog of records, and "All versions…" the
// dialog of versions. Through them the plugin opens, downloads, deletes and
// uploads records too.
//
// The plugin starts in these steps:
// 1. Its load() sends the request backend, which core lets through before any
//    board is open. Under the load lock, core calls no load(), so the plugin
//    sends the request as its start first runs.
// 2. Once R replies, the plugin makes the client of the storage API from the
//    reply.
// 3. It asks the backend's capabilities and user, and once both have come, it
//    lists the records. As each reply comes, it calls back through
//    subscribe(), so that the frontend draws its controls again.
// Where the request fails, core tells the user why, and the plugin sends the
// request again as the next board opens.
//
// The plugin does not use a backend that speaks another version of the
// storage API than the client, or that refuses the user with unauthorized as
// the plugin starts. Either is a fault of the deployment, so the plugin does
// not save and open files in the backend's place
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#without-a-backend).
// It tells the user why, lists no records and greys out Save, as if the
// request had failed. It sends the request again as the next board opens.
//
// If the page's URL names no record, load() resolves at once, and core opens
// the board that R sent. If the URL names a record, load() takes these
// steps, as Opening has them
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#opening):
// 1. It waits for R's reply to the request backend, and for the backend's
//    capabilities and user.
// 2. It reads the record's version through read_version, with the owner from
//    `user`, or else the user whom the backend's user gives, and the version
//    from `version`, or else the latest.
// 3. It resolves with the board's text, which core opens in place of the
//    board that R sent, and with loaded().
// If a step fails, load() rejects with the reason, and core opens the board
// that R sent and tells the user why. The first step fails if the plugin does
// not use the backend, and load() then rejects with what the plugin tells the
// user. If the store refuses the version's board, core opens the board that R
// sent too, and tells the user why. Once a board has opened, core calls
// loaded() with true if that board came from load(), and with false otherwise.
// The plugin holds the record as open only if core passes true. Otherwise the
// plugin holds no record open, and the URL keeps naming the record, so that a
// reload tries it again.
//
// The plugin saves or opens one board at a time. A board that opens without
// the plugin's call, as where another plugin calls core.store.open(), holds no
// record, so the plugin then drops the record. Before the plugin opens a board
// itself, it checks the board that is open, so that the board's draft holds
// all of its work.
//
// The drafts button opens the drafts dialog, whose Restore opens the draft's
// board in place, with no reload, and makes the draft's record the open
// record, with the URL moved to it
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.4#the-drafts-button-and-its-dialog).
// The plugin does not keep the text of the restored board, so Save then adds
// a version.
// The plugin checks the restored board at once, so that the board's own draft
// holds the work.
// Once that write has worked, the plugin deletes the draft that it restored,
// so that the work stays in a draft throughout.
//
// The URL follows the open record
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-url).
// As a record opens, and as a save adds a version, the plugin replaces the URL
// in place through history.replaceState(), so that Back leaves the app rather
// than opening the record before.
// The URL names the record's key in `id` and its owner in `user`.
// It names the record's version in `version` only if the user picked that
// version, in the version history or in a link, and only until the next save.
// Since the URL names the owner, it opens the record for every user who may
// open the record.
// If a URL does not name an owner, it names a record that the user owns.
// Once that record opens, the plugin replaces the URL with one that names the
// owner.
// Whenever the plugin drops the record, it drops `id`, `user` and `version`
// from the URL.
// Under the load lock, the page opens its opening board
// whatever the URL names, so the plugin leaves the URL as it is, and takes no
// record from it as open.
//
// Each notification that the plugin raises holds until the plugin next does
// the same, such as the next save for a save's, so that a save that works
// takes back why the save before it failed
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#notifications).
// A failure that concerns one record, one version of a record, one file or
// one draft holds until the plugin next does the same to that record,
// version, file or draft.
// So deleting one record does not take back why another was not deleted.
// Deleting a record also takes back why one of its versions was not deleted.
// What the plugin does to several records or files at once, such as an
// upload, raises a notification for each that failed.
// Core withdraws them all as the next board opens.
//
// The client rejects with a StorageError whenever a call fails, so any other
// error that a call rejects with is a fault of code. When the plugin catches
// such a fault, it logs the fault at error, through logFault(), and otherwise
// treats the fault as a failure of the call. The plugin does not catch a
// fault of read_version in load(): core logs what load() rejects with, at
// error.

import type { Board, CoreApi, Json, PluginClass, PluginClassId, Raised } from "@blockr/core";
import { asError, download, errorMessage } from "@blockr/core/util";
import { chooseKey } from "../chooser/index.ts";
import type { KeyChoice } from "../chooser/index.ts";
import { API_VERSION, createStorageClient, StorageError } from "../client/index.ts";
import type { AddVersionReply, Backend, CapabilitiesReply, CreateRecordReply, Key, Owner, ReadVersionReply, StorageClient, UserReply, Version } from "../client/index.ts";
import { showDrafts } from "../drafts/index.ts";
import type { Draft, DraftsChoice } from "../drafts/index.ts";
import { logFault } from "../faults/index.ts";
import { ago, otherApi, recordLabel } from "../labels/index.ts";
import { openRecords, openVersions, sameRecord } from "../records/index.ts";
import type { Listed, ListedVersion, RecordName, RecordsSource, RecordsState } from "../records/index.ts";
import { openSharing } from "../sharing/index.ts";
import type { Sharing } from "../sharing/index.ts";
import { zip } from "../zip/index.ts";
import type { ZipEntry } from "../zip/index.ts";
import { backendOf } from "./backend.ts";
import { controlsOf } from "./controls.ts";
import type { Actions, OpenVersion } from "./controls.ts";
import { drafting, logDraftFailure } from "./drafting.ts";
import { namedRecord, withoutRecord, withRecord } from "./url.ts";
import type { NamedRecord } from "./url.ts";

/**
 * What `recordStorage()` takes, so that a test puts stand-ins in the place of
 * what the page gives.
 */
export interface RecordStorageOptions {
  /**
   * Makes the client of the storage API from the backend that R's reply to the
   * request `backend` names, `createStorageClient()` unless given.
   */
  readonly client?: (backend: Backend) => StorageClient;
  /**
   * Opens the key chooser, until the signal aborts, as the next board opens.
   * It resolves with whether the chooser created a record.
   * The key chooser of blockr.storage unless given.
   */
  readonly chooseKey?: (choice: KeyChoice, signal: AbortSignal) => Promise<boolean>;
  /**
   * Opens the drafts dialog, until the signal aborts, as the next board opens.
   * It resolves once the dialog closes.
   * The drafts dialog of blockr.storage unless given.
   */
  readonly showDrafts?: (choice: DraftsChoice, signal: AbortSignal) => Promise<void>;
  /**
   * Opens the sharing settings of a record, until the signal aborts, as the
   * next board opens.
   * The sharing settings of blockr.storage unless given.
   */
  readonly openSharing?: (sharing: Sharing, signal: AbortSignal) => Promise<void>;
  /**
   * The page's window, the page's unless given: its URL names the record that
   * opens as the page starts, its history keeps the URL in step with the open
   * record, the links of the dialogs open its URL with their own record in it,
   * "New in a new tab" opens a tab in it, Download downloads a file through
   * its document, and the dialogs draw in that document. Its IndexedDB keeps
   * the drafts, its Web Locks tell which page writes each, and its document
   * says when the page hides and shows.
   */
  readonly window?: Window;
  /** The time now, as the clock gives it unless given. */
  readonly now?: () => Date;
}

/** The members of Record storage's plugin class that `recordStorage()` makes. */
export type RecordStorage = Required<Pick<PluginClass, "storage" | "start">>;

// What the plugin does, of which the notifications that it raises hold until
// the plugin next does the same.
type Doing = "capabilities" | "user" | "list" | "versions" | "save" | "open" | "download" | "delete" | "upload" | "share" | "drafts" | "discard";

// What notifications hold for: what the plugin did, and the record, the
// version of a record or the file that it did it to, if they concern one, as
// heldFor() writes it.
type Held = Doing | `${Doing} ${string}`;

// What the plugin reports as a save adds no version.
const NO_CHANGES: Raised = { severity: "message", code: "no_changes", message: "No changes to save" };

/**
 * Makes the storage and the start of Record storage's class, with what has to
 * outlive the opening of a board, which the module of the class makes once per
 * page.
 */
export function recordStorage(options: RecordStorageOptions = {}): RecordStorage {
  const makeClient = options.client ?? createStorageClient;
  const choose = options.chooseKey ?? ((choice: KeyChoice, signal: AbortSignal) => chooseKey(choice, signal));
  const show = options.showDrafts ?? ((choice: DraftsChoice, signal: AbortSignal) => showDrafts(choice, signal));
  const openSettings = options.openSharing ?? ((sharing: Sharing, signal: AbortSignal) => openSharing(sharing, signal));
  const page = (): Window => options.window ?? window;
  const now = options.now ?? (() => new Date());

  // The CoreApi of the board that is open, the id of the plugin's class, and
  // the signal of the plugin's start on that board.
  let core: CoreApi | undefined;
  let plugin: PluginClassId | undefined;
  let signal: AbortSignal | undefined;
  // How many boards have opened, so that what a call to the backend gives
  // back applies only to the board on which the call started.
  let boards = 0;
  // Whether the board that opens next is one that the plugin opens itself,
  // and whether it is a draft that the plugin restores.
  let opening = false;
  let restoring = false;

  // The request backend, from when the plugin sends it until it fails or the
  // plugin does not use the backend that R named, and the count of the board
  // that it was sent for. So the request goes out again as the next board
  // opens, rather than again for the same board.
  let asked: Promise<void> | undefined;
  let askedFor = 0;
  let backend: Backend | undefined;
  let client: StorageClient | undefined;
  let capabilities: CapabilitiesReply | undefined;
  let user: UserReply | undefined;
  // Whether the backend has answered the capabilities and the user that the
  // plugin asks for as it starts, and the plugin uses it.
  let reached = false;
  // Whether the plugin waits for the backend as it starts: from when it sends
  // the request backend until the backend has answered the capabilities and
  // the user, or the plugin knows that it reaches no backend.
  let starting = false;
  // The calls of the capabilities and the user, from when R has named the
  // backend until both replies have come, which load() waits for. They resolve
  // with why the plugin does not use the backend, if it does not.
  let reaching: Promise<Raised | undefined> | undefined;
  // The listing, and the versions of the open record, each with a count of
  // the calls that ask for it, so that only the reply to the latest call
  // counts, and whether the plugin waits for that reply.
  // Without a listing, the plugin keeps why: the message of the listing's
  // failure, or of why the plugin reaches no backend.
  let records: readonly Listed[] | undefined;
  let listings = 0;
  let listing = false;
  let failed: string | undefined;
  let versions: readonly ListedVersion[] | undefined;
  let versionings = 0;
  let listingVersions = false;

  // The open record, whether the user picked its version, and the board
  // object and the board's text that the plugin opened or saved last.
  let open: OpenVersion | undefined;
  let picked = false;
  let last: { readonly board: Board; readonly text: string } | undefined;
  // What the plugin does, where it saves or opens a board, and whether the
  // key chooser is open.
  let busy: "saving" | "opening" | undefined;
  let choosing = false;

  // Whether the dialog of records, the dialog of versions or the drafts
  // dialog is open, and what the dialog of records and the dialog of versions
  // show, which the plugin makes anew as it calls back through subscribe().
  let browsing = false;
  let shown: RecordsState | undefined;

  // What draws the controls and the dialogs again, and what calls it back
  // each minute, while a frontend or a dialog listens, so that they say how
  // long ago anew.
  const listeners = new Set<() => void>();
  let ticker: ReturnType<typeof setInterval> | undefined;
  // What withdraws the notifications that hold for what the plugin did.
  const held = new Map<Held, readonly (() => void)[]>();

  function emit(): void {
    shown = undefined;
    for (const listener of [...listeners]) listener();
  }

  // Calls the listener back as what the controls show changes, and each
  // minute, until the function that it returns runs.
  function listen(listener: () => void): () => void {
    listeners.add(listener);
    ticker ??= setInterval(emit, 60_000);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && ticker !== undefined) {
        clearInterval(ticker);
        ticker = undefined;
      }
    };
  }

  // The drafts of unsaved work, which name the open record.
  const drafts = drafting({
    page,
    now,
    record: () => open ?? null,
    emit,
    notify: (why) => {
      notice("drafts", ...(why === undefined ? [] : [why]));
    },
  });

  // Withdraws the notifications that hold for what the plugin did, and raises
  // those given, which then hold until the plugin next does the same.
  function notice(what: Held, ...raised: readonly Raised[]): void {
    withdraw(what);
    for (const one of raised) raise(what, one);
  }

  function withdraw(what: Held): void {
    for (const one of held.get(what) ?? []) one();
    held.delete(what);
  }

  // Raises the notification beside those that hold for what the plugin did.
  function raise(what: Held, raised: Raised): void {
    const at = core;
    const id = plugin;
    if (at === undefined || id === undefined) return;
    held.set(what, [...(held.get(what) ?? []), at.notifications.notify(id, raised)]);
  }

  // Sends the request backend for the board of the count given, unless it
  // went out and has not failed, or went out for that board already.
  function ask(at: CoreApi, id: PluginClassId, board: number): void {
    if (asked !== undefined || askedFor === board) return;
    askedFor = board;
    starting = true;
    asked = at.request(id, "backend").then(connect, (error: unknown) => {
      asked = undefined;
      at.log("blockr.storage").warn(`The request backend failed, so the plugin reaches no backend until the next board opens: ${errorMessage(error)}`);
      unreached(errorMessage(error));
    });
    emit();
  }

  // Makes the client from R's reply to the request backend, and asks the
  // backend what the controls show.
  function connect(reply: Json | Blob): void {
    try {
      const named = backendOf(reply);
      client = makeClient(named);
      backend = named;
    } catch (error) {
      core?.log("blockr.storage").error(asError(error));
      unreached(errorMessage(error));
      return;
    }
    emit();
    reaching = reach(client);
  }

  // Ends the plugin's wait for the backend as it starts, since it reaches no
  // backend, for the reason given.
  function unreached(why: string): void {
    starting = false;
    failed = why;
    emit();
  }

  // Asks the backend's capabilities and user as the plugin starts, and lists
  // the records once both replies have come. It resolves with why the plugin
  // does not use the backend, if it does not.
  // If the backend speaks another version of the storage API than the client,
  // or refuses the user with unauthorized, the plugin does not use it. If
  // either call fails otherwise, the plugin tells the user why, and lists the
  // records still. It logs a fault of either call whether or not it uses the
  // backend.
  function reach(made: StorageClient): Promise<Raised | undefined> {
    return Promise.allSettled([made.capabilities(), made.user()]).then(([capable, who]) => {
      if (capable.status === "rejected") logFault(current().log("blockr.storage"), capable.reason, "Record storage could not read the backend's capabilities");
      if (who.status === "rejected") logFault(current().log("blockr.storage"), who.reason, "Record storage could not read who the user is");
      if (capable.status === "fulfilled" && capable.value.api !== API_VERSION) {
        return refuse("capabilities", { severity: "error", code: "api_mismatch", message: otherApi(capable.value.api) });
      }
      if (who.status === "rejected" && unauthorized(who.reason)) {
        return refuse("user", failure(who.reason));
      }
      reached = true;
      starting = false;
      capabilities = capable.status === "fulfilled" ? capable.value : undefined;
      notice("capabilities", ...(capable.status === "rejected" ? [failure(capable.reason)] : []));
      if (who.status === "fulfilled") user = who.value;
      notice("user", ...(who.status === "rejected" ? [failure(who.reason)] : []));
      emit();
      listRecords(made);
      return undefined;
    });
  }

  // Drops the client of a backend that the plugin does not use, tells the user
  // why, and returns that reason. The plugin then lists no records, and Save
  // stays greyed out, as if the request backend had failed. The request goes
  // out again as the next board opens, so the plugin tells the user again after
  // core has withdrawn the notification.
  function refuse(doing: Doing, why: Raised): Raised {
    client = undefined;
    asked = undefined;
    notice(doing, why);
    unreached(why.message);
    return why;
  }

  // Lists the records, as the plugin starts, after each save, upload or delete
  // of its own, and as the dialog of records opens. If the listing fails, the
  // controls show no record, and the dialog of records says why.
  function listRecords(made: StorageClient): void {
    const call = ++listings;
    listing = true;
    emit();
    made.listRecords().then(
      (reply) => {
        if (call !== listings) return;
        listing = false;
        records = reply.records;
        failed = undefined;
        notice("list");
        emit();
      },
      (error: unknown) => {
        logFault(current().log("blockr.storage"), error, "Record storage could not list the records");
        if (call !== listings) return;
        listing = false;
        records = undefined;
        failed = errorMessage(error);
        notice("list", failure(error));
        emit();
      },
    );
  }

  // Lists the versions of the open record, when it opens, after each save,
  // and when the dialog of versions opens. If the listing fails, the versions
  // that came before stay.
  function listVersions(): void {
    const record = open;
    if (client === undefined || record === undefined || capabilities?.versioning === false) return;
    const call = ++versionings;
    listingVersions = true;
    emit();
    client.recordVersions({ owner: record.owner, key: record.key }).then(
      (reply) => {
        if (call !== versionings) return;
        listingVersions = false;
        versions = reply.versions;
        notice(heldFor("versions", record.owner, record.key));
        emit();
      },
      (error: unknown) => {
        logFault(current().log("blockr.storage"), error, `Record storage could not list the versions of ${labelOf(record)}`);
        if (call !== versionings) return;
        listingVersions = false;
        notice(heldFor("versions", record.owner, record.key), failure(error));
        emit();
      },
    );
  }

  // Holds the record as open, and has the URL name it.
  // With the record, the plugin keeps whether the user picked its version, and
  // the board object and the board's text that it opened or saved last, or
  // none for a restored draft.
  function hold(record: OpenVersion, kept: { readonly board: Board; readonly text: string } | undefined, chosen = false): void {
    if (open?.owner !== record.owner || open.key !== record.key) {
      versions = undefined;
      versionings += 1;
      listingVersions = false;
    }
    open = record;
    picked = chosen;
    last = kept;
    follow();
  }

  // Drops the open record, so that the board on the page is held by none, and
  // drops the record from the URL, which may name one that did not load.
  function drop(): void {
    const held = open !== undefined;
    open = undefined;
    picked = false;
    last = undefined;
    versions = undefined;
    versionings += 1;
    listingVersions = false;
    follow();
    if (held) emit();
  }

  // Replaces the page's URL in place with one that names the open record, or
  // none, keeping every other parameter. Under the load lock, the page opens
  // its opening board whatever the URL names, so the URL stays as it is.
  function follow(): void {
    if (core === undefined || core.lock.load) return;
    const win = page();
    const href = withRecord(win.location.href, open === undefined ? undefined : asNamed(open, picked ? open.version : undefined));
    if (href !== win.location.href) win.history.replaceState(win.history.state, "", href);
  }

  function asNamed(record: RecordName, version?: Version): NamedRecord {
    return {
      key: record.key,
      owner: record.owner,
      ...(version === undefined ? {} : { version }),
    };
  }

  // Whether the user may add versions to the record: the listing says so of
  // each record, and until it comes, or where it lacks the record, the plugin
  // tries.
  function writable(record: OpenVersion): boolean {
    return records?.find((listed) => listed.owner === record.owner && listed.key === record.key)?.writable !== false;
  }

  // The label of a record, by its key and, where another user owns it, its
  // owner.
  function labelOf(record: { readonly owner: Owner; readonly key: Key }): string {
    return recordLabel(record, user?.owner);
  }

  // Save adds a version to the open record, unless the board is the one that
  // the plugin opened or saved last. It tells that first by the board object,
  // which the store replaces at every step, and then, where the object is
  // new, by the board's text, which catches an edit that an undo took back.
  // Once a save lands, and when the text tells that nothing changed, the
  // drafts record the number of the undo list's last step that Save read
  // with the board, since the board then holds no unsaved work.
  // A board that no record holds asks for a key, and so does Save where the
  // user may only open the record, or where the record no longer exists.
  // Save does nothing before the backend has answered as the plugin starts,
  // or if the backend saves nothing. Its control is greyed out then, but its
  // shortcut may still run it.
  // A save fails only if add_version fails. If the plugin's own code fails
  // after add_version has stored the version, save() rejects with the fault,
  // and the frontend that ran Save logs it.
  async function save(): Promise<void> {
    const at = core;
    const made = client;
    const record = open;
    if (at === undefined || made === undefined || !reached || capabilities?.saving === false || busy !== undefined || choosing) return;
    notice("save");
    if (record === undefined) {
      await chooseFor(made, at.store.board().name);
      return;
    }
    const board = at.store.board();
    const step = at.store.lastUndoStep();
    if (last?.board === board) {
      notice("save", NO_CHANGES);
      return;
    }
    const text = at.store.save();
    if (last?.text === text) {
      last = { board, text };
      drafts.saved(step);
      notice("save", NO_CHANGES);
      return;
    }
    if (!writable(record)) {
      await chooseFor(made, `${record.key}-copy`, readOnly(record));
      return;
    }
    const started = boards;
    let reply: AddVersionReply | undefined;
    let refused: "forbidden" | "not_found" | undefined;
    busy = "saving";
    emit();
    try {
      try {
        reply = await made.addVersion({ owner: record.owner, key: record.key, name: board.name, board: text });
      } catch (error) {
        if (error instanceof StorageError && (error.code === "forbidden" || error.code === "not_found")) {
          refused = error.code;
        } else {
          logFault(at.log("blockr.storage"), error, `Record storage could not add a version to ${labelOf(record)}`);
          notice("save", failure(error));
        }
      }
      if (reply !== undefined) {
        if (started === boards) {
          hold({ ...record, version: reply.version, saved: reply.saved }, { board, text });
          drafts.saved(step);
        }
        notice("save", saved(record));
      }
    } finally {
      busy = undefined;
      emit();
    }
    if (refused === "forbidden") {
      await chooseFor(made, `${record.key}-copy`, readOnly(record));
    } else if (refused === "not_found") {
      drop();
      await chooseFor(made, record.key, `The workflow ${labelOf(record)} no longer exists.`);
    } else {
      listVersions();
      listRecords(made);
    }
  }

  // "Save as new workflow…" creates a record under a key that the user picks,
  // starting from the open record's key with -copy, and opens nothing, since
  // the board on the page is the one that the new record holds.
  async function saveAs(): Promise<void> {
    const made = client;
    const record = open;
    if (made === undefined || record === undefined || capabilities?.saving === false || busy !== undefined || choosing) return;
    notice("save");
    await chooseFor(made, `${record.key}-copy`);
  }

  // What the key chooser says where the user may open the record but not save
  // to it.
  function readOnly(record: OpenVersion): string {
    return `You may open the workflow ${labelOf(record)} but not save to it.`;
  }

  // The notification of a save that worked, which names the record.
  function saved(record: { readonly owner: Owner; readonly key: Key }): Raised {
    return { severity: "message", code: "saved", message: `Saved workflow ${labelOf(record)}` };
  }

  // Opens the key chooser, whose field starts from the key that suggest_key
  // makes from the name, with the note where one is given, and which creates
  // the record under the key that the user picks.
  // The chooser closes as the next board opens, so the board that it saves is
  // the one of the CoreApi on which it opened.
  async function chooseFor(made: StorageClient, name: string, note?: string): Promise<void> {
    const at = core;
    if (at === undefined || signal === undefined || choosing) return;
    choosing = true;
    try {
      await choose(
        {
          ...(note === undefined ? {} : { note }),
          suggested: made.suggestKey({ name }).then(
            (reply) => reply.key,
            (error: unknown) => {
              logFault(at.log("blockr.storage"), error, `Record storage could not suggest a key for the name ${JSON.stringify(name)}`);
              return undefined;
            },
          ),
          taken: (key) => user !== undefined && (records ?? []).some((listed) => listed.owner === user?.owner && listed.key === key),
          submit: (key) => create(made, at, key),
        },
        signal,
      );
    } finally {
      choosing = false;
    }
  }

  // Creates a record under the key, with the board on the page as its first
  // version, and holds it as open. If create_record fails, it resolves with the
  // failure's message, which the key chooser shows, so that it raises no
  // notification. If the plugin's own code fails after create_record has
  // created the record, create() logs the fault and resolves with undefined.
  // The chooser then closes, since the record exists.
  async function create(made: StorageClient, at: CoreApi, key: Key): Promise<string | undefined> {
    const board = at.store.board();
    const step = at.store.lastUndoStep();
    const text = at.store.save();
    const started = boards;
    busy = "saving";
    emit();
    try {
      let reply: CreateRecordReply;
      try {
        reply = await made.createRecord({ key, name: board.name, board: text });
      } catch (error) {
        logFault(at.log("blockr.storage"), error, `Record storage could not create the record ${key}`);
        return errorMessage(error);
      }
      try {
        const record = { owner: reply.owner, key: reply.key, version: reply.version, saved: reply.saved };
        if (started === boards) {
          hold(record, { board, text });
          drafts.saved(step);
        }
        notice("save", saved(record));
      } catch (error) {
        logFault(at.log("blockr.storage"), error, `Record storage created the record ${key}, but could not hold it as the open record`);
      }
    } finally {
      busy = undefined;
      emit();
    }
    listVersions();
    listRecords(made);
    return undefined;
  }

  // Opens the version of the record, or its latest where no version is given,
  // in place of the board on the page. A version given is one that the user
  // picked, which the URL then names. A record that does not open leaves the
  // board as it was: where the backend fails, the plugin tells the user why,
  // and where the store refuses the board, core does.
  async function openRecord(owner: Owner, key: Key, version?: Version): Promise<void> {
    const at = core;
    const made = client;
    if (at === undefined || made === undefined || busy !== undefined || choosing) return;
    busy = "opening";
    emit();
    try {
      notice("open");
      let reply: ReadVersionReply;
      try {
        reply = await made.readVersion({ owner, key, ...(version === undefined ? {} : { version }) });
      } catch (error) {
        logFault(at.log("blockr.storage"), error, `Record storage could not open ${labelOf({ owner, key })}`);
        notice("open", { severity: "error", code: "board_open_failed", message: errorMessage(error) });
        return;
      }
      if (!(await openBoard(at, reply.board))) return;
      const opened = current();
      hold({ owner, key, version: reply.version, saved: reply.saved }, { board: opened.store.board(), text: opened.store.save() }, version !== undefined);
      listVersions();
    } finally {
      busy = undefined;
      emit();
    }
  }

  // "New workflow" opens the board that R sent, and drops the record.
  // Opening a board drops the requests that R still holds for the board
  // before, so New waits for R's reply to the request backend first.
  async function newBoard(): Promise<void> {
    if (core === undefined || busy !== undefined || choosing) return;
    busy = "opening";
    emit();
    try {
      notice("open");
      await asked;
      if (await openBoard(current())) drop();
    } finally {
      busy = undefined;
      emit();
    }
  }

  // Opens the board in the text, or without text the board that R sent, as
  // the plugin's own opening, and resolves with whether it opened. It checks
  // the board that is open first, so that its draft holds all of its work.
  async function openBoard(at: CoreApi, text?: string, restored = false): Promise<boolean> {
    await drafts.beforeOpening();
    opening = true;
    restoring = restored;
    try {
      await at.store.open(text);
      return true;
    } catch {
      return false;
    } finally {
      opening = false;
      restoring = false;
    }
  }

  // The drafts button opens the drafts dialog, once it has read the drafts
  // and the locks again, as one of the dialogs that browse() opens one at a
  // time. It does not open the dialog if the browser did not read them, and
  // the plugin then raises the warning about the read again. It does not
  // open the dialog either if no draft waits by then. The dialog closes when
  // the next board opens.
  function openDraftsDialog(): Promise<void> {
    return browse(async (closes) => {
      if (!(await drafts.refresh({ asked: true })) || drafts.waiting().length === 0 || closes.aborted) return;
      await show(
        {
          rows: () =>
            drafts.waiting().map((draft) => ({
              id: draft.id,
              label: draftLabel(draft),
              ago: ago(draft.written, now()),
            })),
          busy: () => busy !== undefined || choosing,
          subscribe: listen,
          restore: (id) => {
            void restore(id);
          },
          discard: (id) => {
            void discard(id);
          },
        },
        closes,
      );
    });
  }

  // The label of a draft's row in the drafts dialog: the label of the draft's
  // record, or the board's name if no record holds the draft.
  function draftLabel(draft: Draft): string {
    return draft.record === null ? draft.name : labelOf(draft.record);
  }

  // The draft of the id as the drafts dialog names it, by the label of its
  // row, or as "the draft" alone if the drafts that wait no longer hold it.
  function theDraft(id: string): string {
    const draft = drafts.waiting().find((each) => each.id === id);
    return draft === undefined ? "the draft" : `the draft ${draftLabel(draft)}`;
  }

  // Restore opens the draft's board in place of the board on the page, and
  // makes the draft's record the open record, or drops the record if the
  // draft names none. A draft that does not open leaves the board as it was.
  // If the browser does not read the draft, or no longer holds it, the plugin
  // tells the user why. If the store refuses the board, core does.
  async function restore(id: string): Promise<void> {
    const at = core;
    if (at === undefined || busy !== undefined || choosing) return;
    busy = "opening";
    emit();
    try {
      notice("open");
      let draft: Draft | undefined;
      try {
        draft = await drafts.read(id);
      } catch (error) {
        const message = `The browser did not read ${theDraft(id)}, so the board on the page stays as it was.`;
        logDraftFailure(at, message, error, id);
        notice("open", { severity: "error", code: "board_open_failed", message });
        return;
      }
      if (draft === undefined) {
        notice("open", { severity: "error", code: "board_open_failed", message: "The draft no longer exists, since another page restored or discarded it." });
        void drafts.refresh();
        return;
      }
      if (!(await openBoard(at, draft.board, true))) return;
      if (draft.record === null) {
        drop();
      } else {
        hold(draft.record, undefined);
        listVersions();
      }
      if (await drafts.check()) await discard(draft.id);
    } finally {
      busy = undefined;
      emit();
    }
  }

  // Discard deletes the draft. If the browser does not delete it, the draft
  // stays in the dialog, and the plugin tells the user.
  async function discard(id: string): Promise<void> {
    const at = core;
    if (at === undefined) return;
    const named = theDraft(id);
    const what = heldFor("discard", id);
    try {
      await drafts.discard(id);
      notice(what);
    } catch (error) {
      const message = `The browser did not delete ${named}, which stays in the list.`;
      logDraftFailure(at, message, error, id);
      notice(what, { severity: "error", code: "draft_discard_failed", message });
    }
  }

  // "New in a new tab" opens the app's URL without a record in a new tab. It
  // opens the tab before it awaits anything, since a browser opens a tab only
  // within the user's click.
  function newTab(): Promise<void> {
    const win = page();
    win.open(withoutRecord(win.location.href), "_blank", "noopener");
    return Promise.resolve();
  }

  // Download gives the open version as the backend stores it, named after the
  // record's key.
  async function downloadOpen(): Promise<void> {
    const made = client;
    const record = open;
    if (made === undefined || record === undefined) return;
    const what = heldFor("download", record.owner, record.key, record.version);
    let reply: ReadVersionReply;
    try {
      reply = await made.readVersion({ owner: record.owner, key: record.key, version: record.version });
    } catch (error) {
      logFault(current().log("blockr.storage"), error, `Record storage could not download version ${record.version} of ${labelOf(record)}`);
      notice(what, failure(error));
      return;
    }
    notice(what);
    download(reply.board, `${record.key}.json`, page().document);
  }

  // "Share…" opens the sharing settings of the open record, which the user
  // owns, through the client, with the capabilities of the backend and the
  // log of blockr.storage. They
  // close as the next board opens. A change that fails after the user closed
  // them raises a notification, which holds until the user opens them again.
  async function share(): Promise<void> {
    const made = client;
    const record = open;
    const given = capabilities;
    const at = core;
    if (made === undefined || record === undefined || given === undefined || at === undefined || signal === undefined || record.owner !== user?.owner) return;
    notice("share");
    await openSettings(
      {
        owner: record.owner,
        key: record.key,
        capabilities: given,
        client: made,
        log: at.log("blockr.storage"),
        onFailureAfterClose: (error) => {
          notice("share", failure(error, `Your change to the sharing settings of ${record.key} failed.`));
        },
      },
      signal,
    );
  }

  // Reads the version of the record that the page's URL names, and resolves
  // with the text of its board and with loaded(), which core calls with whether
  // that board opened. It first waits for R to name the backend, and for the
  // backend's capabilities and user.
  // If the URL does not name an owner, the record is one that the user owns.
  // The record is open only if its board opened, with its version as one that
  // the user picked if the URL names it.
  // Core calls loaded() before the frontend draws the board, so the controls
  // show the record from their first draw. It rejects with the reason if the
  // record does not load. If the plugin does not use the backend, the reason is
  // the one that the plugin tells the user.
  async function loadNamed(named: NamedRecord): Promise<{ readonly text: string; loaded(opened: boolean): void }> {
    await asked;
    const refused = await reaching;
    const made = client;
    if (made === undefined) throw new Error(refused?.message ?? "The plugin reaches no backend.");
    const owner = named.owner ?? user?.owner;
    if (owner === undefined) throw new Error("The backend did not say who the user is.");
    const reply = await made.readVersion({ owner, key: named.key, ...(named.version === undefined ? {} : { version: named.version }) });
    const record: OpenVersion = { owner, key: named.key, version: reply.version, saved: reply.saved };
    return {
      text: reply.board,
      loaded(opened) {
        if (!opened) return;
        open = record;
        picked = named.version !== undefined;
        emit();
      },
    };
  }

  // The CoreApi of the board that is open.
  function current(): CoreApi {
    if (core === undefined) throw new Error("No board is open.");
    return core;
  }

  // "All workflows…" opens the dialog of records, "All versions…" the dialog
  // of versions, and the drafts button the drafts dialog, one dialog at a
  // time. The plugin lists the records, the versions of the open record or
  // the drafts again when the dialog opens. Each dialog closes when the next
  // board opens, as the signal given to `opens` aborts.
  async function browse(opens: (aborts: AbortSignal) => Promise<void>): Promise<void> {
    if (signal === undefined || browsing) return;
    browsing = true;
    try {
      await opens(signal);
    } finally {
      browsing = false;
    }
  }

  // The versions of a record, which the dialog of records shows when the
  // record's row expands.
  async function recordVersions(record: RecordName): Promise<readonly ListedVersion[]> {
    const made = client;
    if (made === undefined) throw new Error("The plugin reaches no backend.");
    const what = heldFor("versions", record.owner, record.key);
    try {
      const reply = await made.recordVersions({ owner: record.owner, key: record.key });
      notice(what);
      return reply.versions;
    } catch (error) {
      logFault(current().log("blockr.storage"), error, `Record storage could not list the versions of ${labelOf(record)}`);
      notice(what, failure(error));
      throw error;
    }
  }

  // Download of the dialog of records gives the latest version of each record
  // as the backend stores it: one record in a file named after its key, and
  // several in a zip file, workflows.zip. In the zip file, a record's file is
  // named as its row names the record, so that a record that another user
  // owns sits in a folder named after the owner, as john/q3-cohorts.json, and
  // no two files share a name. The plugin reads one record at a time, and
  // leaves out those that fail, with a notification of why for each.
  async function downloadRecords(listed: readonly RecordName[]): Promise<void> {
    const made = client;
    if (made === undefined || listed.length === 0) return;
    const files: (ZipEntry & { readonly key: Key })[] = [];
    for (const record of listed) {
      const what = heldFor("download", record.owner, record.key);
      let reply: ReadVersionReply;
      try {
        reply = await made.readVersion({ owner: record.owner, key: record.key });
      } catch (error) {
        logFault(current().log("blockr.storage"), error, `Record storage could not download ${labelOf(record)}`);
        notice(what, failure(error, `The workflow ${labelOf(record)} did not download.`));
        continue;
      }
      notice(what);
      files.push({ key: record.key, name: `${labelOf(record)}.json`, text: reply.board, modified: new Date(reply.saved) });
    }
    const [only] = files;
    if (listed.length === 1 && only !== undefined) {
      download(only.text, `${only.key}.json`, page().document);
    } else if (files.length > 0) {
      download(zip(files), "workflows.zip", page().document);
    }
  }

  // Download of a version in a dialog gives it as the backend stores it, in a
  // file named after the key and the version.
  async function downloadVersion(record: RecordName, version: Version): Promise<void> {
    const made = client;
    if (made === undefined) return;
    const what = heldFor("download", record.owner, record.key, version);
    let reply: ReadVersionReply;
    try {
      reply = await made.readVersion({ owner: record.owner, key: record.key, version });
    } catch (error) {
      logFault(current().log("blockr.storage"), error, `Record storage could not download version ${version} of ${labelOf(record)}`);
      notice(what, failure(error, `Version ${version} of ${labelOf(record)} did not download.`));
      return;
    }
    notice(what);
    download(reply.board, `${record.key}_v${version}.json`, page().document);
  }

  // Deletes each record in turn, with every version. Deleting the open record
  // leaves its board on the page, and the plugin drops the record, so that the
  // next save asks for a key.
  async function deleteRecords(listed: readonly RecordName[]): Promise<void> {
    const made = client;
    if (made === undefined || listed.length === 0) return;
    const failures: (readonly [Held, Raised])[] = [];
    const deleted: RecordName[] = [];
    for (const record of listed) {
      try {
        await made.deleteRecord({ owner: record.owner, key: record.key });
      } catch (error) {
        logFault(current().log("blockr.storage"), error, `Record storage could not delete ${labelOf(record)}`);
        failures.push([heldFor("delete", record.owner, record.key), failure(error, `The workflow ${labelOf(record)} was not deleted.`)]);
        continue;
      }
      deleted.push(record);
      if (sameRecord(open, record)) drop();
    }
    const [one] = deleted;
    if (one === undefined) {
      notice("delete");
    } else {
      const said = deleted.length === 1 ? `Deleted workflow ${labelOf(one)}` : `Deleted ${String(deleted.length)} workflows`;
      notice("delete", { severity: "message", code: "deleted", message: said });
    }
    for (const [what] of failures) withdraw(what);
    // A record that is gone takes back why it, or one of its versions, was
    // not deleted.
    for (const record of deleted) {
      const what = heldFor("delete", record.owner, record.key);
      for (const was of [...held.keys()]) if (was === what || was.startsWith(`${what} `)) withdraw(was);
    }
    for (const [what, raised] of failures) raise(what, raised);
    listRecords(made);
  }

  // Deletes a version of a record, which is neither the open version nor the
  // latest, and resolves with whether it did.
  async function deleteVersion(record: RecordName, version: Version): Promise<boolean> {
    const made = client;
    if (made === undefined) return false;
    const what = heldFor("delete", record.owner, record.key, version);
    try {
      await made.deleteVersion({ owner: record.owner, key: record.key, version });
    } catch (error) {
      logFault(current().log("blockr.storage"), error, `Record storage could not delete version ${version} of ${labelOf(record)}`);
      notice("delete");
      notice(what, failure(error, `Version ${version} of ${labelOf(record)} was not deleted.`));
      return false;
    }
    notice("delete", { severity: "message", code: "deleted", message: `Deleted version ${version} of ${labelOf(record)}` });
    notice(what);
    if (sameRecord(open, record)) listVersions();
    return true;
  }

  // Upload stores each file in turn as a new record, under the key that
  // suggest_key makes from the file's name without .json, so that an upload
  // never adds a version to another record. It stores a file only once
  // core.store.read() reads the board in it, and skips any other, a file of
  // today's stack among them, with a notification that names the file and
  // why. It skips a file whose key the backend still refuses, as when another
  // page took the key in the meantime, in the same way.
  // Each record takes the name of the board that read() gives. The record
  // keeps the whole file, so the upload drops the notification of what this
  // app would leave out of the board.
  async function upload(files: readonly File[]): Promise<void> {
    const made = client;
    if (made === undefined || files.length === 0) return;
    const failures: (readonly [Held, Raised])[] = [];
    const uploaded: { readonly file: string; readonly key: Key }[] = [];
    for (const file of files) {
      const what = heldFor("upload", file.name);
      const skipped = `The file ${file.name} was not uploaded.`;
      let text: string;
      try {
        text = await file.text();
      } catch (error) {
        failures.push([what, failure(error, skipped)]);
        continue;
      }
      let name: string;
      try {
        ({ name } = (await current().store.read(text, { notifier: () => undefined })).board);
      } catch (error) {
        // The store refuses a board with a StoreError, which @blockr/core
        // exports as a type alone. Anything else is a fault, which only the
        // log keeps with its stack.
        if (!(error instanceof Error && error.name === "StoreError")) {
          current()
            .log("blockr.storage")
            .error(new Error(`The check of the board in the file ${file.name} failed: ${errorMessage(error)}`, { cause: error }));
        }
        failures.push([what, { severity: "error", code: "board_open_failed", message: `${skipped} ${errorMessage(error)}` }]);
        continue;
      }
      let stored: Key;
      try {
        const { key } = await made.suggestKey({ name: file.name.replace(/\.json$/i, "") });
        stored = (await made.createRecord({ key, name, board: text })).key;
      } catch (error) {
        logFault(current().log("blockr.storage"), error, `Record storage could not upload the file ${file.name}`);
        failures.push([what, failure(error, skipped)]);
        continue;
      }
      uploaded.push({ file: file.name, key: stored });
    }
    const [one] = uploaded;
    if (one === undefined) {
      notice("upload");
    } else {
      const said = uploaded.length === 1 ? `Uploaded ${one.file} as ${one.key}` : `Uploaded ${String(uploaded.length)} workflows`;
      notice("upload", { severity: "message", code: "uploaded", message: said });
    }
    for (const file of files) withdraw(heldFor("upload", file.name));
    for (const [what, raised] of failures) raise(what, raised);
    if (one !== undefined) listRecords(made);
  }

  // What the dialogs ask of the plugin.
  const dialogs: RecordsSource = {
    state: () =>
      (shown ??= {
        records,
        listing: listing || starting,
        failed,
        user: user?.owner,
        open,
        versions,
        listingVersions,
        busy: busy !== undefined,
        saving: reached && capabilities?.saving !== false,
        versioning: capabilities?.versioning !== false,
        now: now(),
      }),
    subscribe: listen,
    recordVersions,
    load: (record, version) => {
      void openRecord(record.owner, record.key, version);
    },
    link: (record, version) => withRecord(page().location.href, asNamed(record, version)),
    downloadRecords,
    downloadVersion,
    deleteRecords,
    deleteVersion,
    upload,
  };

  const actions: Actions = {
    save,
    saveAs,
    download: downloadOpen,
    open: openRecord,
    newBoard,
    newTab,
    all: () =>
      browse((aborts) => {
        if (reached && client !== undefined) listRecords(client);
        return openRecords(dialogs, aborts, page().document);
      }),
    allVersions: () =>
      browse((aborts) => {
        listVersions();
        return openVersions(dialogs, aborts, page().document);
      }),
    share,
    drafts: openDraftsDialog,
  };

  return {
    storage: {
      controls: ({ core: at }) =>
        controlsOf(
          {
            lock: at.lock.load,
            ready: reached,
            busy,
            user,
            signedIn: backend?.backend === "service" || backend?.backend === "connect",
            records,
            open,
            versions,
            versioning: capabilities?.versioning !== false,
            saving: capabilities?.saving !== false,
            sharing: capabilities?.sharing === true,
            visibility: capabilities?.visibility === true,
            drafts: drafts.waiting().length,
            draft: drafts.status(),
            now: now(),
          },
          actions,
        ),
      subscribe: listen,
      load({ core: at, plugin: id }) {
        core = at;
        plugin = id;
        ask(at, id, boards + 1);
        const named = namedRecord(page().location.href);
        return named === undefined ? Promise.resolve(undefined) : loadNamed(named);
      },
    },
    start({ core: at, plugin: id, signal: aborts }) {
      core = at;
      plugin = id;
      signal = aborts;
      boards += 1;
      if (boards === 1) {
        // The page's first board: the version that load() read for the
        // record that the URL names, if core said through loaded() that its
        // board opened. The plugin keeps the board's text only now, since
        // core adds the board options that the plugins require after
        // loaded().
        if (open !== undefined) {
          hold(open, { board: at.store.board(), text: at.store.save() }, picked);
          listVersions();
        }
      } else if (!opening) {
        drop();
      }
      drafts.start(at, aborts, restoring);
      ask(at, id, boards);
      return undefined;
    },
  };
}

// The notification of a failure of the backend, with the failure's code, or
// `failed` for a failure that the backend did not report, and its message,
// after a sentence that says what failed where one is given.
function failure(error: unknown, said?: string): Raised {
  const message = errorMessage(error);
  return {
    severity: "error",
    code: error instanceof StorageError ? error.code : "failed",
    message: said === undefined ? message : `${said} ${message}`,
  };
}

// What notifications hold for: what the plugin did, and the parts of the
// record, the version of a record, the file or the draft that it did it to,
// if they concern one, as a record's owner and key, and a version's too.
// Each part is quoted, so that no two parts make the same text.
function heldFor(doing: Doing, ...to: readonly string[]): Held {
  return to.length === 0 ? doing : `${doing} ${to.map((part) => JSON.stringify(part)).join(" ")}`;
}

// Whether the backend refused a call with unauthorized, since nobody is signed
// in to it.
function unauthorized(error: unknown): error is StorageError {
  return error instanceof StorageError && error.code === "unauthorized";
}
