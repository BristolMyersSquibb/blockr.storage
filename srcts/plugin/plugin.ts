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
// listing, the open record with its versions, and the board object and the
// board's text that the plugin opened or saved last.
//
// The plugin starts in these steps:
// 1. Its load() sends the request backend, which core lets through before any
//    board is open, and resolves at once, so that core opens the board that R
//    sent. Under the load lock, core calls no load(), so the plugin sends the
//    request as its start first runs.
// 2. Once R replies, the plugin makes the client of the storage API from the
//    reply.
// 3. It asks the backend's capabilities and user, and once both have come, it
//    lists the records. As each reply comes, it calls back through
//    subscribe(), so that the frontend draws its controls again.
// Where the request fails, core tells the user why, and the plugin sends the
// request again as the next board opens.
//
// The plugin reaches no backend if the backend speaks another version of the
// storage API than the client, or if a service refuses the user with
// unauthorized, since nobody is signed in to it. Its controls then save and
// open files, as core's own Save and Open do, and a status says why no records
// show (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#without-a-backend).
// While the service refuses the user, the plugin asks again as the user comes
// back to the page, as after signing in in another tab.
//
// The plugin saves or opens one board at a time. A board that opens without
// the plugin's call, as where another plugin calls core.store.open(), holds no
// record, so the plugin then drops the record.
//
// Each notification that the plugin raises holds until the plugin next does
// the same, such as the next save for a save's, so that a save that works
// takes back why the save before it failed
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#notifications).
// Core withdraws them all as the next board opens.

import type { Board, CoreApi, Json, PluginClass, PluginClassId, Raised } from "@blockr/core";
import { asError, download, errorMessage, pickFile } from "@blockr/core/util";
import { chooseKey } from "../chooser/index.ts";
import type { KeyChoice } from "../chooser/index.ts";
import { API_VERSION, createStorageClient, StorageError } from "../client/index.ts";
import type { Backend, CapabilitiesReply, Key, Owner, ReadVersionReply, StorageClient, UserReply, Version } from "../client/index.ts";
import { backendOf } from "./backend.ts";
import { controlsOf } from "./controls.ts";
import type { Actions, Listed, ListedVersion, Missing, OpenVersion } from "./controls.ts";
import { withoutRecord } from "./url.ts";
import { fileName, otherApi, recordLabel } from "./labels.ts";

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
   * The page's window, the page's unless given: "New in a new tab" and "Sign
   * in" open a tab in it, Save and Download download a file through its
   * document, and Open asks for a file there. Its focus tells the plugin that
   * the user came back to the page.
   */
  readonly window?: Window;
  /** The time now, as the clock gives it unless given. */
  readonly now?: () => Date;
}

/** The members of Record storage's plugin class that `recordStorage()` makes. */
export type RecordStorage = Required<Pick<PluginClass, "storage" | "start">>;

// What the plugin does, of which each notification that it raises holds one
// until the plugin next does the same.
type Doing = "capabilities" | "user" | "list" | "versions" | "save" | "open" | "download";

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
  // Whether the board that opens next is one that the plugin opens itself.
  let opening = false;

  // The request backend, from when the plugin sends it until it fails, and
  // the count of the board that it was sent for, so that a request that fails
  // goes out again as the next board opens, rather than again for the same
  // board.
  let asked: Promise<void> | undefined;
  let askedFor = 0;
  let backend: Backend | undefined;
  let client: StorageClient | undefined;
  let capabilities: CapabilitiesReply | undefined;
  let user: UserReply | undefined;
  // Whether the backend has answered the capabilities and the user that the
  // plugin asks for as it starts, and whether the plugin is asking them, as
  // the user comes back to the page.
  let reached = false;
  let reaching = false;
  // What the plugin misses, if it reaches no backend although R named one.
  let missing: Missing | undefined;
  // The listing, and the versions of the open record, each with a count of
  // the calls that ask for it, so that only the reply to the latest call
  // counts.
  let records: readonly Listed[] | undefined;
  let listings = 0;
  let versions: readonly ListedVersion[] | undefined;
  let versionings = 0;

  // The open record, and the board object and the board's text that the
  // plugin opened or saved last.
  let open: OpenVersion | undefined;
  let last: { readonly board: Board; readonly text: string } | undefined;
  // What the plugin does, where it saves or opens a board, and whether the
  // key chooser is open.
  let busy: "saving" | "opening" | undefined;
  let choosing = false;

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
    reach(client);
  }

  // Asks the backend's capabilities and user, as the plugin starts and as the
  // user comes back to the page while the service refuses the user, and lists
  // the records once both replies have come.
  // The plugin reaches no backend if the backend speaks another version of
  // the storage API than the client, which a notification says, or if the
  // service refuses the user with unauthorized, which the controls say instead.
  // If either call fails otherwise, the plugin tells the user why, and lists
  // the records still.
  function reach(made: StorageClient): void {
    reaching = true;
    void Promise.allSettled([made.capabilities(), made.user()]).then(([asked, who]) => {
      reaching = false;
      reached = true;
      if (asked.status === "fulfilled" && asked.value.api !== API_VERSION) {
        reachNone({ missing: "api", api: asked.value.api });
        notice("capabilities", { severity: "error", code: "unsupported_api", message: otherApi(asked.value.api) });
        notice("user");
        return;
      }
      if (who.status === "rejected" && unauthorized(who.reason)) {
        reachNone({ missing: "sign_in", signIn: who.reason.signIn });
        notice("capabilities", asked.status === "rejected" && !unauthorized(asked.reason) ? failure(asked.reason) : undefined);
        notice("user");
        return;
      }
      missing = undefined;
      capabilities = asked.status === "fulfilled" ? asked.value : undefined;
      notice("capabilities", asked.status === "rejected" ? failure(asked.reason) : undefined);
      if (who.status === "fulfilled") user = who.value;
      notice("user", who.status === "rejected" ? failure(who.reason) : undefined);
      emit();
      listRecords(made);
    });
  }

  // Holds that the plugin reaches no backend, with what it misses, so that it
  // shows no user and no records. It drops the capabilities too, since a
  // service answers them for the user who calls.
  function reachNone(why: Missing): void {
    missing = why;
    capabilities = undefined;
    user = undefined;
    records = undefined;
    listings += 1;
    emit();
  }

  // While the service refuses the user, the plugin asks the backend again as
  // the user comes back to the page, as after signing in in the tab that "Sign
  // in" opened, so that the records and the controls come back without a
  // reload. The window's focus and the page's turning visible each tell it.
  function comeBack(): void {
    if (missing?.missing !== "sign_in" || client === undefined || reaching) return;
    if (page().document.visibilityState === "hidden") return;
    reach(client);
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

  // Holds the record as open, with the board on the page as the one that the
  // plugin opened or saved last.
  function hold(record: OpenVersion, board: Board, text: string): void {
    if (open?.owner !== record.owner || open.key !== record.key) {
      versions = undefined;
      versionings += 1;
    }
    open = record;
    last = { board, text };
  }

  // Drops the open record, so that the board on the page is held by none.
  function drop(): void {
    if (open === undefined) return;
    open = undefined;
    last = undefined;
    versions = undefined;
    versionings += 1;
    emit();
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
  // If the plugin reaches no backend, or the backend saves nothing, Save
  // downloads the board's file instead, whichever record is open.
  async function save(): Promise<void> {
    if (missing !== undefined || capabilities?.saving === false) {
      saveFile();
      return;
    }
    const at = core;
    const made = client;
    const record = open;
    if (at === undefined || made === undefined || !reached || busy !== undefined || choosing) return;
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
      if (started === boards) hold({ ...record, version: reply.version, saved: reply.saved }, board, text);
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
    if (made === undefined || record === undefined || missing !== undefined || capabilities?.saving === false || busy !== undefined || choosing) return;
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
      if (started === boards) hold(record, board, text);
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
  // in place of the board on the page. A record that does not open leaves the
  // board as it was: where the backend fails, the plugin tells the user why,
  // and where the store refuses the board, core does.
  async function openRecord(owner: Owner, key: Key, version?: Version): Promise<void> {
    const at = core;
    const made = client;
    if (at === undefined || made === undefined || missing !== undefined || busy !== undefined || choosing) return;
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
      hold({ owner, key, version: reply.version, saved: reply.saved }, opened.store.board(), opened.store.save());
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
  // the plugin's own opening, and resolves with whether it opened.
  async function openBoard(at: CoreApi, text?: string): Promise<boolean> {
    opening = true;
    try {
      await at.store.open(text);
      return true;
    } catch {
      return false;
    } finally {
      opening = false;
    }
  }

  // "New in a new tab" opens the app's URL without a record in a new tab.
  function newTab(): Promise<void> {
    return openTab(withoutRecord(page().location.href));
  }

  // Save, if the plugin saves no record: it has the browser download the
  // board's file, as core's Save does, named by the board's id and the time.
  // If the store cannot write the board's text, or the browser cannot start
  // the download, no file downloads, and the plugin tells the user why through
  // an error of the code board_save_failed, as core's Save does, and logs it.
  function saveFile(): void {
    const at = core;
    if (at === undefined || busy !== undefined) return;
    notice("save");
    try {
      download(at.store.save(), fileName(at.store.board(), now()), page().document);
    } catch (error) {
      const failed = asError(error);
      at.log("blockr.storage").error(failed);
      notice("save", { severity: "error", code: "board_save_failed", message: failed.message });
    }
  }

  // Open, if the plugin reaches no backend: it asks the user for a file, and
  // opens the board that the file holds, as core's Open does. It asks before
  // it awaits anything, since a browser shows its file picker only within the
  // user's click. Nothing opens if the user picks no file.
  // If the file cannot be read, the plugin tells the user why through an error
  // of the code board_open_failed, and logs it. If the store refuses the
  // board, as it refuses a file of today's stack, core tells the user why.
  async function openFile(): Promise<void> {
    const at = core;
    if (at === undefined || busy !== undefined) return;
    const picked = pickFile(page().document);
    notice("open");
    let text: string | null;
    try {
      text = await picked;
    } catch (error) {
      const failed = asError(error);
      at.log("blockr.storage").error(failed);
      notice("open", { severity: "error", code: "board_open_failed", message: failed.message });
      return;
    }
    if (text === null) return;
    busy = "opening";
    emit();
    try {
      if (await openBoard(current(), text)) drop();
    } finally {
      busy = undefined;
      emit();
    }
  }

  // Opens the URL in a new tab, as "New in a new tab" and "Sign in" do. It
  // opens the tab before it awaits anything, since a browser opens a tab only
  // within the user's click.
  function openTab(url: string): Promise<void> {
    page().open(url, "_blank", "noopener");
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
    openFile,
    signIn: openTab,
  };

  return {
    storage: {
      controls: ({ core: at }) =>
        controlsOf(
          {
            lock: at.lock.load,
            ready: reached,
            missing,
            busy,
            user,
            signedIn: backend?.backend === "service" || backend?.backend === "connect",
            records,
            open,
            versions,
            versioning: capabilities?.versioning !== false,
            saving: capabilities?.saving !== false,
            now: now(),
          },
          actions,
        ),
      subscribe(listener) {
        listeners.add(listener);
        ticker ??= setInterval(emit, 60_000);
        return () => {
          listeners.delete(listener);
          if (listeners.size === 0 && ticker !== undefined) {
            clearInterval(ticker);
            ticker = undefined;
          }
        };
      },
      load({ core: at, plugin: id }) {
        core = at;
        plugin = id;
        ask(at, id, boards + 1);
        return Promise.resolve(undefined);
      },
    },
    start({ core: at, plugin: id, signal: aborts }) {
      core = at;
      plugin = id;
      signal = aborts;
      boards += 1;
      if (!opening) drop();
      ask(at, id, boards);
      const win = page();
      win.addEventListener("focus", comeBack, { signal: aborts });
      win.document.addEventListener("visibilitychange", comeBack, { signal: aborts });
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
