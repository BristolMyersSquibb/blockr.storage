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
// unsaved work, which work without a backend (./drafting.ts).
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
// a version. It checks the restored board at once, which writes the board's own
// draft, and deletes the draft that it restored once that write has worked,
// so that the work stays in a draft throughout.
//
// The URL follows the open record
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-url).
// As a record opens, and as a save adds a version, the plugin replaces the URL
// in place through history.replaceState(), so that Back leaves the app rather
// than opening the record before. The URL names the record's key in `id`, its
// owner in `user` only if another user owns it, and its version in
// `version` only if the user picked it, in the version history or in a
// link, until the next save. Wherever the plugin drops the record, the URL
// drops all three. Under the load lock, the page opens its opening board
// whatever the URL names, so the plugin leaves the URL as it is, and takes no
// record from it as open.
//
// Each notification that the plugin raises holds until the plugin next does
// the same, such as the next save for a save's, so that a save that works
// takes back why the save before it failed
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#notifications).
// Core withdraws them all as the next board opens.

import type { Board, CoreApi, Json, PluginClass, PluginClassId, Raised } from "@blockr/core";
import { asError, download, errorMessage } from "@blockr/core/util";
import { chooseKey } from "../chooser/index.ts";
import type { KeyChoice } from "../chooser/index.ts";
import { API_VERSION, createStorageClient, StorageError } from "../client/index.ts";
import type { Backend, CapabilitiesReply, Key, Owner, ReadVersionReply, StorageClient, UserReply, Version } from "../client/index.ts";
import { showDrafts } from "../drafts/index.ts";
import type { Draft, DraftsChoice } from "../drafts/index.ts";
import { backendOf } from "./backend.ts";
import { controlsOf } from "./controls.ts";
import type { Actions, Listed, ListedVersion, OpenVersion } from "./controls.ts";
import { drafting, logDraftFailure } from "./drafting.ts";
import { namedRecord, withoutRecord, withRecord } from "./url.ts";
import type { NamedRecord } from "./url.ts";
import { ago, otherApi, recordLabel } from "./labels.ts";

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
   * The page's window, the page's unless given: its URL names the record that
   * opens as the page starts, its history keeps the URL in step with the open
   * record, "New in a new tab" opens a tab in it, and Download downloads a
   * file through its document. Its IndexedDB keeps the drafts, its Web Locks
   * tell which page writes each, and its document says as the page hides and
   * shows.
   */
  readonly window?: Window;
  /** The time now, as the clock gives it unless given. */
  readonly now?: () => Date;
}

/** The members of Record storage's plugin class that `recordStorage()` makes. */
export type RecordStorage = Required<Pick<PluginClass, "storage" | "start">>;

// What the plugin does, of which each notification that it raises holds one
// until the plugin next does the same.
type Doing = "capabilities" | "user" | "list" | "versions" | "save" | "open" | "download" | "drafts" | "discard";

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
  // The calls of the capabilities and the user, from when R has named the
  // backend until both replies have come, which load() waits for. They resolve
  // with why the plugin does not use the backend, if it does not.
  let reaching: Promise<Raised | undefined> | undefined;
  // The listing, and the versions of the open record, each with a count of
  // the calls that ask for it, so that only the reply to the latest call
  // counts.
  let records: readonly Listed[] | undefined;
  let listings = 0;
  let versions: readonly ListedVersion[] | undefined;
  let versionings = 0;

  // The open record, whether the user picked its version, and the board
  // object and the board's text that the plugin opened or saved last.
  let open: OpenVersion | undefined;
  let picked = false;
  let last: { readonly board: Board; readonly text: string } | undefined;
  // What the plugin does, where it saves or opens a board, and whether the
  // key chooser or the drafts dialog is open.
  let busy: "saving" | "opening" | undefined;
  let choosing = false;
  let draftsDialogOpen = false;

  // What draws the controls again, and what calls it back each minute, while
  // a frontend listens, so that the save status says how long ago anew.
  const listeners = new Set<() => void>();
  let ticker: ReturnType<typeof setInterval> | undefined;
  // What withdraws the notification that holds for each kind of what the
  // plugin does.
  const held = new Map<Doing, () => void>();

  function emit(): void {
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
      notice("drafts", why);
    },
  });

  // Withdraws the notification that holds for what the plugin did, and raises
  // the one given, which then holds until the plugin next does the same.
  function notice(doing: Doing, raised?: Raised): void {
    held.get(doing)?.();
    held.delete(doing);
    if (raised === undefined || core === undefined || plugin === undefined) return;
    held.set(doing, core.notifications.notify(plugin, raised));
  }

  // Sends the request backend for the board of the count given, unless it
  // went out and has not failed, or went out for that board already.
  function ask(at: CoreApi, id: PluginClassId, board: number): void {
    if (asked !== undefined || askedFor === board) return;
    askedFor = board;
    asked = at.request(id, "backend").then(connect, (error: unknown) => {
      asked = undefined;
      at.log("blockr.storage").warn(`The request backend failed, so the plugin reaches no backend until the next board opens: ${errorMessage(error)}`);
    });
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
      return;
    }
    emit();
    reaching = reach(client);
  }

  // Asks the backend's capabilities and user as the plugin starts, and lists
  // the records once both replies have come. It resolves with why the plugin
  // does not use the backend, if it does not.
  // If the backend speaks another version of the storage API than the client,
  // or refuses the user with unauthorized, the plugin does not use it. If
  // either call fails otherwise, the plugin tells the user why, and lists the
  // records still.
  function reach(made: StorageClient): Promise<Raised | undefined> {
    return Promise.allSettled([made.capabilities(), made.user()]).then(([capable, who]) => {
      if (capable.status === "fulfilled" && capable.value.api !== API_VERSION) {
        return refuse("capabilities", { severity: "error", code: "api_mismatch", message: otherApi(capable.value.api) });
      }
      if (who.status === "rejected" && unauthorized(who.reason)) {
        return refuse("user", failure(who.reason));
      }
      reached = true;
      capabilities = capable.status === "fulfilled" ? capable.value : undefined;
      notice("capabilities", capable.status === "rejected" ? failure(capable.reason) : undefined);
      if (who.status === "fulfilled") user = who.value;
      notice("user", who.status === "rejected" ? failure(who.reason) : undefined);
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
    return why;
  }

  // Lists the records, as the plugin starts and after each save of its own.
  // Where the listing fails, the controls show no record.
  function listRecords(made: StorageClient): void {
    const call = ++listings;
    made.listRecords().then(
      (reply) => {
        if (call !== listings) return;
        records = reply.records;
        notice("list");
        emit();
      },
      (error: unknown) => {
        if (call !== listings) return;
        records = undefined;
        notice("list", failure(error));
        emit();
      },
    );
  }

  // Lists the versions of the open record, as it opens and after each save.
  function listVersions(): void {
    const record = open;
    if (client === undefined || record === undefined || capabilities?.versioning === false) return;
    const call = ++versionings;
    client.recordVersions({ owner: record.owner, key: record.key }).then(
      (reply) => {
        if (call !== versionings) return;
        versions = reply.versions;
        notice("versions");
        emit();
      },
      (error: unknown) => {
        if (call !== versionings) return;
        notice("versions", failure(error));
      },
    );
  }

  // Holds the record as open, with the board object and the board's text that
  // the plugin opened or saved last, or none for a restored draft, and whether
  // the user picked its version, and has the URL name it.
  function hold(record: OpenVersion, kept: { readonly board: Board; readonly text: string } | undefined, chosen = false): void {
    if (open?.owner !== record.owner || open.key !== record.key) {
      versions = undefined;
      versionings += 1;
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
    follow();
    if (held) emit();
  }

  // Replaces the page's URL in place with one that names the open record, or
  // none, keeping every other parameter. Under the load lock, the page opens
  // its opening board whatever the URL names, so the URL stays as it is.
  function follow(): void {
    if (core === undefined || core.lock.load) return;
    const win = page();
    const named: NamedRecord | undefined =
      open === undefined
        ? undefined
        : {
            key: open.key,
            ...(open.owner === user?.owner ? {} : { owner: open.owner }),
            ...(picked ? { version: open.version } : {}),
          };
    const href = withRecord(win.location.href, named);
    if (href !== win.location.href) win.history.replaceState(win.history.state, "", href);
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
  // A board that no record holds asks for a key, and so does Save where the
  // user may only open the record, or where the record no longer exists.
  // Save does nothing before the backend has answered as the plugin starts,
  // or if the backend saves nothing. Its control is greyed out then, but its
  // shortcut may still run it.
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
    if (last?.board === board) {
      notice("save", NO_CHANGES);
      return;
    }
    const text = at.store.save();
    if (last?.text === text) {
      last = { board, text };
      notice("save", NO_CHANGES);
      return;
    }
    if (!writable(record)) {
      await chooseFor(made, `${record.key}-copy`, readOnly(record));
      return;
    }
    const started = boards;
    let refused: "forbidden" | "not_found" | undefined;
    busy = "saving";
    emit();
    try {
      const reply = await made.addVersion({ owner: record.owner, key: record.key, board: text });
      if (started === boards) {
        hold({ ...record, version: reply.version, saved: reply.saved }, { board, text });
        drafts.saved(board, text);
      }
      notice("save", saved(record));
    } catch (error) {
      if (error instanceof StorageError && (error.code === "forbidden" || error.code === "not_found")) {
        refused = error.code;
      } else {
        notice("save", failure(error));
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
            () => undefined,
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
  // version, and holds it as open. It resolves with the failure's message where
  // the backend refuses, which the key chooser shows, so that it raises no
  // notification.
  async function create(made: StorageClient, at: CoreApi, key: Key): Promise<string | undefined> {
    const board = at.store.board();
    const text = at.store.save();
    const started = boards;
    busy = "saving";
    emit();
    try {
      const reply = await made.createRecord({ key, board: text });
      const record = { owner: reply.owner, key: reply.key, version: reply.version, saved: reply.saved };
      if (started === boards) {
        hold(record, { board, text });
        drafts.saved(board, text);
      }
      notice("save", saved(record));
    } catch (error) {
      return errorMessage(error);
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
  // and the locks again. It does not open the dialog if the browser did not
  // read them, and the plugin then raises the warning about the read again.
  // It does not open the dialog either if no draft waits by then. The dialog
  // closes when the next board opens.
  async function openDraftsDialog(): Promise<void> {
    if (signal === undefined || draftsDialogOpen) return;
    const closes = signal;
    draftsDialogOpen = true;
    try {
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
    } finally {
      draftsDialogOpen = false;
    }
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
    try {
      await drafts.discard(id);
      notice("discard");
    } catch (error) {
      const message = `The browser did not delete ${named}, which stays in the list.`;
      logDraftFailure(at, message, error, id);
      notice("discard", { severity: "error", code: "draft_discard_failed", message });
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
    try {
      const reply = await made.readVersion({ owner: record.owner, key: record.key, version: record.version });
      download(reply.board, `${record.key}.json`, page().document);
      notice("download");
    } catch (error) {
      notice("download", failure(error));
    }
  }

  // Reads the version of the record that the page's URL names, and resolves
  // with the text of its board and with loaded(), which core calls with whether
  // that board opened. It first waits for R to name the backend, and for the
  // backend's capabilities and user. The record is open only if its board
  // opened, with its version as one that the user picked if the URL names it.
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

  const actions: Actions = {
    save,
    saveAs,
    download: downloadOpen,
    open: openRecord,
    newBoard,
    newTab,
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
// `failed` for a failure that the backend did not report.
function failure(error: unknown): Raised {
  return { severity: "error", code: error instanceof StorageError ? error.code : "failed", message: errorMessage(error) };
}

// Whether the backend refused a call with unauthorized, since nobody is signed
// in to it.
function unauthorized(error: unknown): error is StorageError {
  return error instanceof StorageError && error.code === "unauthorized";
}
