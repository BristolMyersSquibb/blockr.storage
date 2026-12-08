// The drafts of unsaved work that Record storage writes in the browser's own
// storage, as Drafts in the browser has them
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.4).
// The plugin writes a draft without calling a backend, so drafts work with
// every backend and without one: the plugin reads its two blockr options through
// `core.blockrOption()`, and nothing else in drafts waits for the request
// backend.
//
// As each board opens, the plugin mints the id of the board's draft, and holds
// the draft's lock until the next board opens or the page ends. Once every
// plugin's `start` has run on the board, the plugin keeps the board object and
// its text, which hold no unsaved work, and does so again once a save lands.
// It does not keep the text of a restored draft, since the work that the draft
// holds is saved nowhere else. The plugin stops following the board once the
// blockr options turn drafts off, or hold a value that the plugin does not
// take.
//
// A step that undo does not take back does not count as unsaved work. A switch
// of the dock's view is such a step, and so are the DAG's layout of a board
// that holds no positions and a message of the assistant. If the board held
// no unsaved work before such a step, the plugin keeps the board after it:
// - If the timer below does not run, the plugin keeps the board once the task
//   that took the step ends, and starts the timer.
// - Otherwise, it keeps the board as it next checks the board.
// So for such steps, the plugin calls `core.store.save()` at most twice per run
// of the timer, however many come, as in a long conversation with the
// assistant. The plugin does not write a draft of a board that only such steps
// changed.
// A step that undo takes back is unsaved work, and so is every step after it
// until the board is back where the plugin kept it. One case leaves a draft
// of a board that holds no unsaved work: a step that undo does not take back,
// then, before the timer runs out, a step that undo takes back, and its undo.
// The plugin kept the board before the first step, so the board's text after
// the undo is not the text that the plugin kept.
//
// The first change of unsaved work since the plugin last checked the board
// starts a timer of the seconds that `storage_drafts` gives, and later changes
// do not restart it. The plugin checks the board once the timer runs out, as
// the page hides or shows, and before it opens another board. A check tells
// whether the board changed as Save does, first by the board object and then by
// its text, and then:
// - If the board is back where the plugin kept it, or only steps that undo
//   does not take back changed it since, the plugin keeps the board, and
//   deletes the board's draft.
// - If the board holds no block, it deletes the board's draft.
// - If the draft holds the board's text already, it only checks that the
//   draft is still in the browser, and writes it again if another page
//   deleted it.
// - Otherwise it writes the board's text as the board's draft.
// The checks of a board run one after the other.
//
// The drafts button counts the drafts of the app whose lock no page holds, or,
// without the Web Locks API, every draft of the app but the page's own. The
// plugin reads them when each board opens, when the page shows, and before the
// dialog opens. If the browser does not read them, the plugin keeps the drafts
// that it read last, and raises a warning, which holds until a later read
// works:
// - A later read that fails keeps the warning rather than raising it again, so
//   that a frontend does not show it anew each time the page shows.
// - If the user pressed the drafts button for the read, the plugin raises the
//   warning again, so that the user sees why the dialog does not open.
// - Core withdraws the warning with every other notification when the next
//   board opens, so the plugin raises it again if that board's read fails.
// When the page's first board opens, the plugin deletes the drafts of its app
// that were written longer ago than `storage_draft_ttl` gives, but for those
// whose lock a page holds.
//
// The plugin logs each failure of the browser that it catches at error, with
// what the browser threw as the cause.

import type { Board, Change, CoreApi, Json, Raised } from "@blockr/core";
import { asLogical, asNumber, errorMessage } from "@blockr/core/util";
import { draftStore, holdLock, lockedDrafts, mintDraftId } from "../drafts/index.ts";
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
  /** The page's window, whose IndexedDB, Web Locks, document and URL the drafts use. */
  readonly page: () => Window;
  /** The time now. */
  readonly now: () => Date;
  /** The record that the plugin holds as open, or null if it holds none. */
  readonly record: () => DraftRecord | null;
  /** Draws the controls again. */
  readonly emit: () => void;
  /**
   * Tells the user what keeps drafts from working: a blockr option that holds
   * a value that the plugin does not take, or a read of the drafts that the
   * browser did not do. Called without a notification, it withdraws the one
   * that it raised.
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
   * and the plugin does not keep its text.
   */
  start(core: CoreApi, signal: AbortSignal, restored: boolean): void;
  /**
   * Checks the board now, after the checks that run, and resolves with whether
   * the board's draft holds the board's work.
   */
  check(): Promise<boolean>;
  /**
   * Checks the board before the plugin opens another, so that the board's
   * draft holds all of its work. It waits for the check 2 seconds at most, and
   * the save status then says that the write failed.
   */
  beforeOpening(): Promise<void>;
  /** Keeps the board object and its text that a save landed, and checks the board. */
  saved(board: Board, text: string): void;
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
  // The draft's id, which the page minted as the board opened.
  readonly id: string;
  // The board object and its text that the plugin kept as the board opened, as
  // a save landed, or after steps that undo does not take back, which hold no
  // unsaved work. Undefined for a restored draft.
  kept: Kept | undefined;
  // Whether the board holds no unsaved work, since only steps that undo does
  // not take back changed it after the plugin kept it.
  clean: boolean;
  // Whether the plugin keeps the board once the task ends, after a step that
  // undo does not take back came on a clean board while the timer did not run.
  moving: boolean;
  // The timer that runs from the first change since the last check, and
  // whether the plugin waits for its options to start it.
  timer: ReturnType<typeof setTimeout> | undefined;
  timing: boolean;
  // The board object that the last check read, with its text.
  checked: Kept | undefined;
  // The text that the board's draft holds, as this page wrote it, or
  // undefined if the browser holds no draft of this page's.
  written: string | undefined;
  // The checks, which run one after the other.
  queue: Promise<unknown>;
}

// The checks after a change, 5 seconds after it by default.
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
  let status: DraftStatus;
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

  function settingsOf(core: CoreApi): Promise<DraftSettings> {
    settings ??= readSettings(core).then((read) => {
      known = read;
      return read;
    });
    return settings;
  }

  function start(core: CoreApi, signal: AbortSignal, restored: boolean): void {
    current = undefined;
    // Core withdrew the warning with every other notification of the board
    // before.
    warned = undefined;
    if (status?.kind === "drafted") status = undefined;
    if (core.lock.load || known?.seconds === false) return;
    const tracker: Tracker = {
      core,
      id: mintDraftId(),
      kept: undefined,
      clean: false,
      moving: false,
      timer: undefined,
      timing: false,
      checked: undefined,
      written: undefined,
      queue: Promise.resolve(),
    };
    current = tracker;
    const release = holdLock(locks(), tracker.id, (error) => {
      logDraftFailure(core, "The browser did not give the page a lock on its draft, so other pages count the draft as waiting.", error, tracker.id);
    });
    const doc = page().document;
    // The plugin checks the board as the page hides, since the browser may end
    // a hidden page without warning, and as it shows. As the page shows, the
    // plugin reads the drafts again too, since another page may have closed.
    const visibilityChanged = (): void => {
      void check(tracker);
      if (doc.visibilityState === "visible") void refresh();
    };
    doc.addEventListener("visibilitychange", visibilityChanged);
    let unsubscribe = (): void => undefined;
    // Every plugin's start runs on the board before this task ends, so the
    // board that the plugin keeps is the one that they leave.
    queueMicrotask(() => {
      if (current !== tracker) return;
      if (!restored) {
        tracker.kept = { board: core.store.board(), text: core.store.save() };
        tracker.clean = true;
      }
      unsubscribe = core.store.subscribe((change) => {
        changed(tracker, change);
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
      release();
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

  // Follows a change of the board. After a step that undo does not take back,
  // on a board that holds no unsaved work, the plugin keeps the board: once
  // the task ends if the timer does not run, and otherwise as it next checks
  // the board. Any other change starts the timer.
  function changed(tracker: Tracker, change: Change): void {
    if (!("delta" in change)) return;
    if (tracker.clean && change.delta.undo === false) {
      if (tracker.moving || tracker.timer !== undefined || tracker.timing) return;
      tracker.moving = true;
      queueMicrotask(() => {
        move(tracker);
      });
      return;
    }
    tracker.clean = false;
    tracker.moving = false;
    schedule(tracker);
  }

  // Keeps the board after the steps that undo does not take back, unless a
  // step that undo takes back came in the same task. It then starts the timer,
  // so that the plugin keeps the board after later such steps as it checks the
  // board.
  function move(tracker: Tracker): void {
    if (!tracker.moving) return;
    tracker.moving = false;
    if (!tracker.clean || current !== tracker) return;
    tracker.kept = { board: tracker.core.store.board(), text: tracker.core.store.save() };
    schedule(tracker);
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
    const board = boards.board();
    if (board === tracker.kept?.board) {
      tracker.clean = true;
      return clear(tracker);
    }
    const text = board === tracker.checked?.board ? tracker.checked.text : boards.save();
    tracker.checked = { board, text };
    if (tracker.clean || text === tracker.kept?.text) {
      tracker.kept = { board, text };
      tracker.clean = true;
      return clear(tracker);
    }
    if (Object.keys(board.blocks).length === 0) return clear(tracker);
    if (text === tracker.written && (await holds(tracker))) return true;
    return write(tracker, board, text);
  }

  // Whether the browser still holds the board's draft, which another page
  // without the Web Locks API may have deleted. A read that fails counts as
  // none, so that the plugin writes the draft again.
  async function holds(tracker: Tracker): Promise<boolean> {
    try {
      return await drafts().has(tracker.id);
    } catch {
      return false;
    }
  }

  // Writes the board's text as its draft, and resolves with whether the write
  // worked, which the save status then says, with why if it did not.
  async function write(tracker: Tracker, board: Board, text: string): Promise<boolean> {
    const draft: Draft = { id: tracker.id, app: app(), record: record(), name: board.name, board: text, written: now().toISOString() };
    let failed: string | undefined;
    try {
      await drafts().put(draft);
      tracker.written = text;
    } catch (error) {
      failed = unwritten(error);
      logDraftFailure(tracker.core, "The plugin did not write the board's draft.", error, tracker.id);
    }
    if (current === tracker) {
      status = failed === undefined ? { kind: "drafted" } : { kind: "failed", why: failed };
      emit();
    }
    return failed === undefined;
  }

  // Why the browser did not write a draft, in a sentence for the user, which
  // the save status gives as its tooltip.
  function unwritten(error: unknown): string {
    if (factory() === undefined) return NO_STORAGE;
    if (error instanceof DOMException && error.name === "QuotaExceededError") return "The browser's storage for this site is full.";
    return "The browser did not write the board's draft.";
  }

  // Deletes the board's draft, if the page wrote one, since the board holds
  // no unsaved work, and has the save status say again how long ago the open
  // version was saved. It resolves with false, since no draft holds the board.
  async function clear(tracker: Tracker): Promise<boolean> {
    if (current === tracker && status !== undefined) {
      status = undefined;
      emit();
    }
    if (tracker.written === undefined) return false;
    try {
      await drafts().remove(tracker.id);
      tracker.written = undefined;
    } catch (error) {
      logDraftFailure(tracker.core, "The plugin did not delete the board's draft.", error, tracker.id);
    }
    return false;
  }

  async function beforeOpening(): Promise<void> {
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
    if (outcome !== "late") return;
    const seconds = String(WAIT / 1000);
    tracker.core.log("blockr.storage").warn(`The browser did not write the board's draft within ${seconds} seconds, so the plugin opens the next board without it.`);
    if (current === tracker) {
      status = { kind: "failed", why: `The browser did not write the draft of the previous board within ${seconds} seconds.` };
      emit();
    }
  }

  function saved(board: Board, text: string): void {
    const tracker = current;
    if (tracker === undefined) return;
    tracker.kept = { board, text };
    tracker.clean = tracker.core.store.board() === board;
    void check(tracker);
  }

  async function refresh(options: { readonly asked?: boolean } = {}): Promise<boolean> {
    const tracker = current;
    if (tracker === undefined || !active()) return false;
    const call = ++reads;
    let found: readonly Draft[];
    try {
      const [listed, locked] = await Promise.all([drafts().list(app()), lockedDrafts(locks())]);
      found = listed.filter((draft) => draft.id !== current?.id && locked?.has(draft.id) !== true);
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
      await drafts().expire(app(), before, (id) => id === current?.id || locked?.has(id) === true);
    } catch (error) {
      logDraftFailure(tracker.core, "The plugin did not delete the drafts that expired.", error);
    }
  }

  return {
    start,
    check: () => check(),
    beforeOpening,
    saved,
    status: () => (active() ? status : undefined),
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

// The blockr option storage_drafts: TRUE, its default, checks the board 5
// seconds after a change, a number of 0 or more gives those seconds, and FALSE
// turns drafts off. A string, as an environment variable gives, reads as R's
// as.logical() reads it, or else as the number that it holds.
function draftSeconds(sent: Json | undefined): number | false {
  if (sent === undefined) return SECONDS;
  const value = typeof sent === "string" ? (asLogical(sent) ?? asNumber(sent)) : sent;
  if (value === true) return SECONDS;
  if (value === false) return false;
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  throw new RangeError(`The blockr option storage_drafts is ${JSON.stringify(sent)}, where it takes TRUE, FALSE or a number of seconds of 0 or more.`);
}

// The blockr option storage_draft_ttl: the days that a draft lives after its
// last write, 7 by default, a finite number above 0. A string reads as the
// number that it holds.
function draftTtl(sent: Json | undefined): number {
  if (sent === undefined) return TTL;
  const value = typeof sent === "string" ? asNumber(sent) : sent;
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  throw new RangeError(`The blockr option storage_draft_ttl is ${JSON.stringify(sent)}, where it takes a number of days above 0.`);
}
