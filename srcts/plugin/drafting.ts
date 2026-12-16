// The drafts of unsaved work that Record storage writes in the browser's own
// storage, as Drafts in the browser has them
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.4).
// The plugin writes a draft without calling a backend, so drafts work with
// every backend and without one: the plugin reads its two blockr options through
// `core.blockrOption()`, and nothing else in drafts waits for the request
// backend.
//
// Unsaved work is what undo can take back. Once every plugin's `start` has run
// on a board, the plugin records the number that `core.store.lastUndoStep()`
// gives, the number of the undo list's last step. When a save lands, the
// plugin records the number that the save read with the board. The board
// holds unsaved work while the store gives another number than the one that
// the plugin recorded. A step that undo does not take back leaves the number
// as it is.
// The dock takes such a step when it switches the view, the DAG when it lays
// out a board that holds no positions, and the assistant when it adds a
// message.
// After an undo back to where the plugin recorded the number, the two numbers
// are the same again.
// The plugin does not record a number for a restored draft, since the work
// that the draft holds is saved nowhere else.
// It stops following the board once the blockr options turn drafts off, or
// hold a value that the plugin does not take.
//
// The first change since the plugin last checked the board starts a timer of
// the seconds that `storage_drafts` gives, and later changes do not restart
// it. The plugin checks the board once the timer runs out, as the page hides
// or shows, and before it opens another board.
// When the plugin checks the board, it compares the numbers first.
// So it calls `core.store.save()` only for a board that holds unsaved work,
// even after many steps that undo does not take back, as in a long
// conversation with the assistant.
// Then:
// - If the board holds no unsaved work, or no block, the plugin deletes the
//   board's draft.
// - If the draft holds the board's text already, the plugin only checks that
//   the draft is still in the browser.
//   It writes the draft again if another page deleted it, or if the browser
//   does not say whether the draft is still there.
// - Otherwise the plugin writes the board's text as the board's draft.
// The checks of a board run one after the other.
//
// The plugin mints the id of the board's draft through `core.mintId()` when it
// first writes the draft, so that the id takes the shape that the blockr
// option rand_id names, as the app's other ids do. The id is one that no
// draft in the browser holds, those of every app on the server included.
// Before the first write, the page takes the draft's lock, and holds it until
// the next board opens or the page ends. If another page holds the lock of the
// id, as when that page minted the same id and has not written its draft yet,
// the plugin mints another id.
//
// The drafts button counts the app's drafts whose locks no page holds, or,
// without the Web Locks API, every draft of the app but the page's own. The
// plugin reads them when each board opens, when the page shows, and before the
// dialog opens. If the browser does not read them, the plugin keeps the drafts
// that it read last, and raises a warning, which holds until a later read
// works:
// - If a later read fails too, the plugin does not raise the warning again,
//   so that a frontend does not show it anew each time the page shows.
// - If the user pressed the drafts button for the read, the plugin raises the
//   warning again, so that the user sees why the dialog does not open.
// - Core withdraws the warning with every other notification when the next
//   board opens, so the plugin raises it again if that board's read fails.
// When the page's first board opens, the plugin deletes the drafts of its app
// that were written longer ago than `storage_draft_ttl` gives, but for those
// whose lock a page holds.
//
// When the plugin catches a failure of the browser, it logs the failure at
// error, with what the browser threw as the cause.

import type { Board, CoreApi, Json, Raised } from "@blockr/core";
import { asLogical, asNumber, errorMessage } from "@blockr/core/util";
import { draftStore, holdLock, lockedDrafts } from "../drafts/index.ts";
import type { Draft, DraftRecord, DraftStore } from "../drafts/index.ts";

/** The blockr options of drafts, as the plugin reads them. */
export interface DraftSettings {
  /**
   * The seconds after a change at which the plugin checks the board, from
   * `storage_drafts`, or false if the app turns drafts off.
   */
  readonly seconds: number | false;
  /** How many days a draft lives after its last write, from `storage_draft_ttl`. */
  readonly ttl: number;
}

/** What `drafting()` takes from the plugin. */
export interface DraftingOptions {
  /** The page's window. The drafts use its IndexedDB, Web Locks, document and URL. */
  readonly page: () => Window;
  /** The time now. */
  readonly now: () => Date;
  /** The record that the plugin holds as open, or null if it holds none. */
  readonly record: () => DraftRecord | null;
  /** Draws the controls again. */
  readonly emit: () => void;
  /**
   * Tells the user what keeps drafts from working: that a blockr option holds
   * a value that the plugin does not take, that R did not send the values of
   * the blockr options, or that the browser did not read the drafts.
   * Called without a notification, it withdraws the one that it raised.
   */
  readonly notify: (why?: Raised) => void;
}

/**
 * What the save status says of the board's draft: that the plugin wrote it,
 * or that a write failed, with why in a sentence for the user.
 */
export type DraftStatus = { readonly kind: "drafted" } | { readonly kind: "failed"; readonly why: string } | undefined;

/** The drafts of a page, which `drafting()` makes once per page. */
export interface Drafting {
  /**
   * Drafts the board of the CoreApi until the signal aborts, as the next board
   * opens. A board that `restored` marks is a draft that the plugin restored,
   * and it holds unsaved work until a save lands.
   */
  start(core: CoreApi, signal: AbortSignal, restored: boolean): void;
  /**
   * Checks the board now, after the checks that run, and resolves with whether
   * the board's draft holds the board's work.
   */
  check(): Promise<boolean>;
  /**
   * Checks the board before the plugin opens another, so that the board's
   * draft holds all of its work. It waits for the check 2 seconds at most.
   * If the check fails or takes longer, the save status of the next board
   * says that the browser did not write the draft of the previous board,
   * until the plugin checks the next board. If the check takes longer and the
   * board stays, as when the store refuses the next board, the board's own
   * save status says so.
   */
  beforeOpening(): Promise<void>;
  /**
   * Records the number of the undo list's last step that a save read with the
   * board, once the save lands or Save finds the board unchanged, and checks
   * the board.
   */
  saved(step: number): void;
  /** What the save status says of the board's draft. */
  status(): DraftStatus;
  /**
   * The drafts that wait, the latest first: none under the load lock, if the
   * app turns drafts off, or before the plugin has read its options.
   */
  waiting(): readonly Draft[];
  /**
   * Reads the drafts and the locks again, and draws the controls again. It
   * resolves with whether the browser read them. If it did not, the plugin
   * keeps the drafts that it read last, and raises a warning, unless the
   * warning holds already. If `asked` says that the user asked for the read,
   * as by pressing the drafts button, the plugin raises the warning again.
   */
  refresh(options?: { readonly asked?: boolean }): Promise<boolean>;
  /** The draft of the id, or undefined if the browser holds none. */
  read(id: string): Promise<Draft | undefined>;
  /** Deletes the draft of the id, and reads the drafts again. */
  discard(id: string): Promise<void>;
}

// A board object and its text.
interface Kept {
  readonly board: Board;
  readonly text: string;
}

// What the plugin holds for the draft of the board that is open. The tracker
// that `current` holds is the one that follows the board.
interface Tracker {
  readonly core: CoreApi;
  // The draft's id, which the plugin mints as it first writes the draft, and
  // the function that releases the draft's lock.
  id: string | undefined;
  release: () => void;
  // The number of the undo list's last step that the plugin recorded as the
  // board opened or as a save landed, when the board held no unsaved work.
  // Undefined for a restored draft.
  step: number | undefined;
  // The timer that runs from the first change since the last check, and
  // whether the plugin waits for its options to start it.
  timer: ReturnType<typeof setTimeout> | undefined;
  timing: boolean;
  // The board object that the last check read, with its text.
  checked: Kept | undefined;
  // The text that this page last wrote as the board's draft, or undefined if
  // it has written none since it last deleted the draft. Another page may
  // have deleted the draft since, which holds() checks.
  written: string | undefined;
  // What the save status says of the board's draft.
  status: DraftStatus;
  // The checks, which run one after the other.
  queue: Promise<unknown>;
}

// By default, the plugin checks the board 5 seconds after a change.
const SECONDS = 5;
// How many days a draft lives after its last write by default.
const TTL = 7;
const DAY = 86_400_000;
// How long the plugin waits for the check before it opens another board, in
// milliseconds. A browser whose IndexedDB hangs, as some have, would otherwise
// keep the plugin from opening any board.
const WAIT = 2000;
// What the plugin tells the user if the page has no IndexedDB.
const NO_STORAGE = "The browser does not let this page store drafts.";

/**
 * Makes the drafts of a page, which the plugin makes once per page, beside
 * what outlives the opening of a board.
 */
export function drafting(options: DraftingOptions): Drafting {
  const { page, now, record, emit, notify } = options;

  let store: DraftStore | undefined;
  // The blockr options, which the plugin reads once per page, and their
  // values once they have come.
  let settings: Promise<DraftSettings> | undefined;
  let known: DraftSettings | undefined;
  let expired = false;
  let current: Tracker | undefined;
  // Why the browser did not write the draft of the board that was open before
  // the plugin last opened another board.
  // The next board's save status says why.
  let previous: string | undefined;
  let waiting: readonly Draft[] = [];
  // The count of the reads of the drafts, so that only the latest counts.
  let reads = 0;
  // The message of the warning that a failed read raised, while it holds.
  let warned: string | undefined;

  const factory = (): IDBFactory | undefined => (page() as Partial<Window>).indexedDB;
  const drafts = (): DraftStore => (store ??= draftStore(factory()));
  const locks = (): LockManager | undefined => (page().navigator as Partial<Navigator> | undefined)?.locks;
  const app = (): string => new URL(page().location.href).pathname;
  const active = (): boolean => current !== undefined && known !== undefined && known.seconds !== false;

  // A value that the plugin does not take is the app's to change, and the
  // plugin's notification names the value.
  // If R did not send the values, the plugin logs the failure as well, and
  // reads the values again as the next board opens.
  function settingsOf(core: CoreApi): Promise<DraftSettings> {
    settings ??= readSettings(core).then(
      (read) => {
        known = read;
        return read;
      },
      (error: unknown) => {
        if (!(error instanceof RangeError)) {
          settings = undefined;
          core.log("blockr.storage").error(new Error("The plugin did not read its blockr options, so it does not write drafts.", { cause: error }));
        }
        throw error;
      },
    );
    return settings;
  }

  function start(core: CoreApi, signal: AbortSignal, restored: boolean): void {
    current = undefined;
    // Core withdrew the warning with every other notification of the board
    // before.
    warned = undefined;
    const failed = previous;
    previous = undefined;
    if (core.lock.load || known?.seconds === false) return;
    const tracker: Tracker = {
      core,
      id: undefined,
      release: () => undefined,
      step: undefined,
      timer: undefined,
      timing: false,
      checked: undefined,
      written: undefined,
      status: failed === undefined ? undefined : { kind: "failed", why: failed },
      queue: Promise.resolve(),
    };
    current = tracker;
    const doc = page().document;
    // The plugin checks the board as the page hides, since the browser may end
    // a hidden page without warning.
    // It also checks the board as the page shows, and reads the drafts again
    // then, since another page may have closed.
    const visibilityChanged = (): void => {
      void check(tracker);
      if (doc.visibilityState === "visible") void refresh();
    };
    doc.addEventListener("visibilitychange", visibilityChanged);
    let unsubscribe = (): void => undefined;
    // Every plugin's start runs on the board before this task ends, so the
    // number that the plugin records is that of the board once every start
    // has run on it.
    // A change that opens a board is not one of this board's, since the next
    // board's start follows that one.
    queueMicrotask(() => {
      if (current !== tracker) return;
      if (!restored) tracker.step = core.store.lastUndoStep();
      unsubscribe = core.store.subscribe((change) => {
        if ("delta" in change) schedule(tracker);
      });
    });
    // Stops following the board: as the next board opens, and once the blockr
    // options turn drafts off or hold a value that the plugin does not take.
    const stop = (): void => {
      if (current === tracker) current = undefined;
      clearTimeout(tracker.timer);
      tracker.timer = undefined;
      unsubscribe();
      doc.removeEventListener("visibilitychange", visibilityChanged);
      tracker.release();
    };
    signal.addEventListener("abort", stop, { once: true });
    settingsOf(core).then(
      async (read) => {
        if (current !== tracker) return;
        if (read.seconds === false) {
          stop();
          return;
        }
        if (!expired) {
          expired = true;
          await expire(tracker, read);
        }
        await refresh();
      },
      (error: unknown) => {
        if (current !== tracker) return;
        stop();
        notify({ severity: "error", code: "blockr_option_invalid", message: errorMessage(error) });
      },
    );
  }

  // Starts the timer, unless it runs.
  function schedule(tracker: Tracker): void {
    if (tracker.timer !== undefined || tracker.timing) return;
    tracker.timing = true;
    settingsOf(tracker.core).then(
      (read) => {
        tracker.timing = false;
        if (read.seconds === false || current !== tracker || tracker.timer !== undefined) return;
        tracker.timer = setTimeout(() => {
          tracker.timer = undefined;
          void check(tracker);
        }, read.seconds * 1000);
      },
      () => {
        tracker.timing = false;
      },
    );
  }

  function check(tracker: Tracker | undefined = current): Promise<boolean> {
    if (tracker === undefined) return Promise.resolve(false);
    const run = tracker.queue.then(() => checkNow(tracker));
    tracker.queue = run.catch(() => undefined);
    return run;
  }

  async function checkNow(tracker: Tracker): Promise<boolean> {
    clearTimeout(tracker.timer);
    tracker.timer = undefined;
    let read: DraftSettings;
    try {
      read = await settingsOf(tracker.core);
    } catch {
      return false;
    }
    if (read.seconds === false || current !== tracker) return false;
    const { store: boards } = tracker.core;
    if (boards.lastUndoStep() === tracker.step) return clear(tracker);
    const board = boards.board();
    if (Object.keys(board.blocks).length === 0) return clear(tracker);
    const text = board === tracker.checked?.board ? tracker.checked.text : boards.save();
    tracker.checked = { board, text };
    if (text === tracker.written && (await holds(tracker))) {
      setStatus(tracker, { kind: "drafted" });
      return true;
    }
    return write(tracker, board, text);
  }

  // Whether the browser still holds the board's draft, which another page
  // without the Web Locks API may have deleted. A read that fails counts as
  // none, so that the plugin writes the draft again, and the plugin logs it.
  async function holds(tracker: Tracker): Promise<boolean> {
    if (tracker.id === undefined) return false;
    try {
      return await drafts().has(tracker.id);
    } catch (error) {
      logDraftFailure(tracker.core, "The plugin did not read whether the browser still holds the board's draft, so it writes the draft again.", error, tracker.id);
      return false;
    }
  }

  // Sets what the save status says of the board's draft, and draws the
  // controls again if that changed and the board is the one on the page.
  function setStatus(tracker: Tracker, status: DraftStatus): void {
    const changed = JSON.stringify(tracker.status) !== JSON.stringify(status);
    tracker.status = status;
    if (changed && current === tracker) emit();
  }

  // Writes the board's text as its draft, and resolves with whether the write
  // worked, which the save status then says, with why if it did not. The
  // draft names the record that was open when the check read the board.
  async function write(tracker: Tracker, board: Board, text: string): Promise<boolean> {
    const fields: Omit<Draft, "id" | "written"> = { app: app(), record: record(), name: board.name, board: text };
    let failed: string | undefined;
    try {
      const id = tracker.id ?? (await claim(tracker));
      if (id === undefined) return false;
      await drafts().put({ id, ...fields, written: now().toISOString() });
      tracker.written = text;
    } catch (error) {
      failed = unwritten(error);
      logDraftFailure(tracker.core, "The plugin did not write the board's draft.", error, tracker.id);
    }
    setStatus(tracker, failed === undefined ? { kind: "drafted" } : { kind: "failed", why: failed });
    return failed === undefined;
  }

  // Mints the id of the board's draft through core.mintId(), as one that no
  // draft in the browser holds, and takes the draft's lock. If another page
  // holds the lock of the id, the plugin mints another. It resolves with the
  // id. If the plugin stopped following the board meanwhile, it releases the
  // lock and resolves with undefined.
  async function claim(tracker: Tracker): Promise<string | undefined> {
    const taken = new Set(await drafts().ids());
    for (;;) {
      const id = tracker.core.mintId((minted) => taken.has(minted));
      const release = await holdLock(locks(), id, (error) => {
        logDraftFailure(tracker.core, "The browser did not give the page a lock on its draft, so other pages count the draft as waiting.", error, id);
      });
      if (release === undefined) {
        taken.add(id);
      } else if (current !== tracker) {
        release();
        return undefined;
      } else {
        tracker.id = id;
        tracker.release = release;
        return id;
      }
    }
  }

  // Why the browser did not write a draft, in a sentence for the user, which
  // the save status gives as its tooltip.
  function unwritten(error: unknown): string {
    if (factory() === undefined) return NO_STORAGE;
    if (error instanceof DOMException && error.name === "QuotaExceededError") return "The browser's storage for this site is full.";
    return "The browser did not write the board's draft.";
  }

  // Deletes the board's draft, if the page wrote one, since the board holds
  // no unsaved work, or no block, which leaves nothing to restore. It has the
  // save status say again how long ago the open version was saved, and
  // resolves with false, since no draft holds the board.
  async function clear(tracker: Tracker): Promise<boolean> {
    setStatus(tracker, undefined);
    if (tracker.written === undefined || tracker.id === undefined) return false;
    try {
      await drafts().remove(tracker.id);
      tracker.written = undefined;
    } catch (error) {
      logDraftFailure(tracker.core, "The plugin did not delete the board's draft.", error, tracker.id);
    }
    return false;
  }

  async function beforeOpening(): Promise<void> {
    previous = undefined;
    const tracker = current;
    if (tracker === undefined) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<"late">((resolve) => {
      timer = setTimeout(() => {
        resolve("late");
      }, WAIT);
    });
    const outcome = await Promise.race([check(tracker), late]);
    clearTimeout(timer);
    if (outcome !== "late") {
      if (tracker.status?.kind === "failed") previous = "The browser did not write the draft of the previous board.";
      return;
    }
    const seconds = String(WAIT / 1000);
    tracker.core.log("blockr.storage").warn(`The browser did not write the board's draft within ${seconds} seconds, so the plugin opens the next board without it.`);
    previous = `The browser did not write the draft of the previous board within ${seconds} seconds.`;
    setStatus(tracker, { kind: "failed", why: `The browser did not write the board's draft within ${seconds} seconds.` });
  }

  function saved(step: number): void {
    const tracker = current;
    if (tracker === undefined) return;
    tracker.step = step;
    void check(tracker);
  }

  async function refresh(options: { readonly asked?: boolean } = {}): Promise<boolean> {
    const tracker = current;
    if (tracker === undefined || !active()) return false;
    const call = ++reads;
    let found: readonly Draft[];
    try {
      const [listed, locked] = await Promise.all([drafts().list(app()), lockedDrafts(locks())]);
      found = listed.filter((draft) => draft.id !== current?.id && !locked.has(draft.id));
    } catch (error) {
      logDraftFailure(tracker.core, "The plugin did not read the drafts.", error);
      if (call === reads) {
        const message = factory() === undefined ? NO_STORAGE : "The browser did not read the drafts, so the drafts button may be out of date.";
        if (options.asked === true || warned !== message) notify({ severity: "warning", code: "drafts_read_failed", message });
        warned = message;
      }
      return false;
    }
    if (call !== reads) return true;
    waiting = found;
    warned = undefined;
    notify();
    emit();
    return true;
  }

  // Deletes the drafts of the app that were last written longer ago than the
  // days that `storage_draft_ttl` gives, but for those whose lock a page holds.
  async function expire(tracker: Tracker, read: DraftSettings): Promise<void> {
    const before = new Date(now().getTime() - read.ttl * DAY).toISOString();
    try {
      const locked = await lockedDrafts(locks());
      await drafts().expire(app(), before, (id) => id === current?.id || locked.has(id));
    } catch (error) {
      logDraftFailure(tracker.core, "The plugin did not delete the drafts that expired.", error);
    }
  }

  return {
    start,
    check: () => check(),
    beforeOpening,
    saved,
    status: () => (active() ? current?.status : undefined),
    waiting: () => (active() ? waiting : []),
    refresh,
    read: (id) => drafts().get(id),
    async discard(id) {
      await drafts().remove(id);
      await refresh();
    },
  };
}

/**
 * Logs a failure of the browser that the plugin caught, at error, as an Error
 * that says what the plugin did not do, with what the browser threw as its
 * cause, and with the draft's id if the failure concerns one draft.
 */
export function logDraftFailure(core: CoreApi, what: string, error: unknown, id?: string): void {
  core.log("blockr.storage").error(new Error(what, { cause: error }), id === undefined ? {} : { "blockr.draft.id": id });
}

/**
 * Reads the blockr options of drafts through `core.blockrOption()`, both in
 * one request to R, and rejects with a message that names a value that the
 * plugin does not take, as R sent it.
 */
export async function readSettings(core: Pick<CoreApi, "blockrOption">): Promise<DraftSettings> {
  const [drafts, ttl] = await Promise.all([core.blockrOption("storage_drafts"), core.blockrOption("storage_draft_ttl")]);
  return { seconds: draftSeconds(drafts), ttl: draftTtl(ttl) };
}

// The blockr option storage_drafts.
// With TRUE, its default, the plugin checks the board 5 seconds after a
// change.
// A finite number of 0 or more gives the seconds instead, and FALSE turns
// drafts off.
// A string, as an environment variable gives, reads as R's as.logical() reads
// it, or else as the number that it holds.
function draftSeconds(sent: Json | undefined): number | false {
  if (sent === undefined) return SECONDS;
  const value = typeof sent === "string" ? (asLogical(sent) ?? asNumber(sent)) : sent;
  if (value === true) return SECONDS;
  if (value === false) return false;
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  throw new RangeError(`The blockr option storage_drafts is ${shown(sent)}, but it takes TRUE, FALSE or a finite number of seconds of 0 or more.`);
}

// The blockr option storage_draft_ttl: the days that a draft lives after its
// last write, 7 by default, a finite number above 0. A string reads as the
// number that it holds.
function draftTtl(sent: Json | undefined): number {
  if (sent === undefined) return TTL;
  const value = typeof sent === "string" ? asNumber(sent) : sent;
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  throw new RangeError(`The blockr option storage_draft_ttl is ${shown(sent)}, but it takes a finite number of days above 0.`);
}

// A value of a blockr option as R sent it, for a message to the user. R sends
// NA, NaN and Inf as null.
function shown(sent: Json): string {
  return sent === null ? "NA, NaN or infinite" : JSON.stringify(sent);
}
