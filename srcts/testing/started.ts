// Record storage on blockr.core's CoreApi for tests, which starts core as the
// page of an app that runs Record storage in place of core's storage plugin
// would, with R played from the fixtures of core's wire protocol
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.1.12#testing).
// R answers the plugin's request backend, and the client of the storage API
// reaches a backend in memory (./backend.ts). The key chooser and the drafts
// dialog are stand-ins that the test drives, as the user would: the test picks
// a key or closes the chooser, and restores or discards a draft. The sharing
// settings are a stand-in too, which records what the plugin opened them with.
// The page's window is a stand-in as well, whose URL the test gives, and whose
// history records each URL that the plugin puts in its place.
// Its IndexedDB lives in memory, through fake-indexeddb, and its Web Locks API
// is a stand-in (./locks.ts).
// Each page gets an IndexedDB and a stand-in of its own, unless the test gives
// them, so that two pages can share theirs, as two pages of one origin do.

import type { Json, JsonBoard, PluginClassId, StorageControl } from "@blockr/core";
import { HELLO, stubCore } from "@blockr/core/stubs";
import type { StubCore } from "@blockr/core/stubs";
import { IDBFactory } from "fake-indexeddb";
import type { KeyChoice } from "../chooser/index.ts";
import type { CapabilitiesReply, StorageClient, Time, UserReply } from "../client/index.ts";
import type { DraftsChoice } from "../drafts/index.ts";
import { recordStorage } from "../plugin/index.ts";
import type { RecordStorage } from "../plugin/index.ts";
import type { Sharing } from "../sharing/index.ts";
import { memoryBackend } from "./backend.ts";
import type { MemoryBackend, StoredRecord } from "./backend.ts";
import { standInLocks } from "./locks.ts";
import type { StandInLocks } from "./locks.ts";

/** The time now, for the plugin: 09:24 on 6 November 2026, where the test runs. */
export const NOW = new Date(2026, 10, 6, 9, 24, 30);

/** The user whom the backend knows. */
export const USER: UserReply = { owner: "jane", name: "Jane Doe" };

/** The URL of the app's page, which names the dock's view and no record. */
export const PAGE = "https://example.com/app/?view=main";

/** The URL of R's endpoint, as R's reply to the request backend gives it. */
export const ENDPOINT = "session/0123abcd/dataobj/blockr-storage?w=&nonce=1f2e3d";

/** R's reply to the request backend for the folder backend. */
export const FOLDER: Json = { backend: ["folder"], url: [ENDPOINT] };

/** The time the given seconds before NOW, as a backend gives it. */
export function before(seconds: number): Time {
  return new Date(NOW.getTime() - seconds * 1000).toISOString();
}

/**
 * R's reply to hello in an app that runs Record storage in place of core's
 * storage plugin, beside core's basic frontend and its Edit board plugin,
 * with the load lock where `load` is true.
 * The entry of Record storage says `storage: true`, as R's reply does for a
 * plugin whose class extends `storage_plugin` in R. Core refuses the plugin
 * class without it.
 */
export function helloWith(load = false): typeof HELLO {
  return {
    ...HELLO,
    packages: { ...HELLO.packages, "blockr.storage": "0.2.0" },
    plugins: [
      ...HELLO.plugins.filter((plugin) => plugin.id !== "file_storage_plugin"),
      { package: "blockr.storage", id: "record_storage_plugin", name: "Record storage", version: 1, options: [], storage: true, module: "blockr.storage/js/record-storage.js" },
    ],
    lock: { ...HELLO.lock, load },
  };
}

/**
 * The text of the board of the fixture hello under another name, as a version
 * holds it, so that opening it shows which board opened.
 */
export function boardText(name: string): string {
  const board: JsonBoard = { ...HELLO.board, board: { ...HELLO.board.board, name } };
  return `${JSON.stringify(board, null, 2)}\n`;
}

/** A key chooser that is open, which the stand-in recorded. */
export interface Choosing {
  /** What the plugin asked of the chooser. */
  readonly choice: KeyChoice;
  /** The signal that closes the chooser. */
  readonly signal: AbortSignal;
  /** Closes the chooser, as it closes once it created the record or the user closes it. */
  readonly close: (saved: boolean) => void;
}

/** The stand-in for the key chooser. */
export interface Chooser {
  /** Each chooser that the plugin opened, in order. */
  readonly opened: readonly Choosing[];
  /** The chooser that the plugin opened last. It throws where it opened none. */
  readonly last: () => Choosing;
  /**
   * Picks the key in the chooser that opened last, as the user types it and
   * presses Save: it submits the key, and closes the chooser once the record
   * is created. It resolves with the failure's message where the backend
   * refused.
   */
  readonly pick: (key: string) => Promise<string | undefined>;
}

/** A drafts dialog that is open, which the stand-in recorded. */
export interface DraftsDialog {
  /** What the plugin asked of the dialog. */
  readonly choice: DraftsChoice;
  /** The signal that closes the dialog. */
  readonly signal: AbortSignal;
  /** Closes the dialog, as the user closes it. */
  readonly close: () => void;
}

/** The stand-in for the drafts dialog. */
export interface DraftsDialogs {
  /** Each dialog that the plugin opened, in order. */
  readonly opened: readonly DraftsDialog[];
  /** The dialog that the plugin opened last. It throws if the plugin opened none. */
  readonly last: () => DraftsDialog;
}

/** Sharing settings that are open, which the stand-in recorded. */
export interface OpenSharing {
  /** What the plugin opened the settings with. */
  readonly sharing: Sharing;
  /** The signal that closes the settings. */
  readonly signal: AbortSignal;
}

/** What `started()` takes. */
export interface StartedOptions {
  /** The records that the backend keeps, none unless given. */
  readonly records?: StoredRecord[];
  /**
   * R's reply to the request backend, FOLDER unless given, or what answers
   * the request: a function that returns the reply, or a promise of it, or
   * throws, so that R replies with an error.
   */
  readonly backend?: Json | (() => Json | Promise<Json>);
  /**
   * Whether `started()` waits for R's reply to the request backend and for
   * what the backend answers then, true unless given.
   */
  readonly wait?: boolean;
  /** Whether the load lock is on, false unless given. */
  readonly load?: boolean;
  /** The user whom the backend knows, USER unless given. */
  readonly user?: UserReply;
  /**
   * The backend's capabilities that differ from those of the backend in
   * memory, which gives saving and versioning.
   */
  readonly capabilities?: Partial<CapabilitiesReply>;
  /** The client that the plugin makes, the backend's own unless given. */
  readonly client?: (backend: MemoryBackend) => StorageClient;
  /** The URL of the page as it starts, PAGE unless given. */
  readonly url?: string;
  /** The values that R holds of blockr options, by name, none unless given. */
  readonly blockrOptions?: Readonly<Record<string, Json>>;
  /**
   * The page's IndexedDB, one in memory of its own unless given, or null for
   * a page that has none.
   */
  readonly indexedDB?: IDBFactory | null;
  /**
   * The page's Web Locks API, a stand-in of its own unless given, or null for
   * a page that lacks it, as a page outside a secure context does.
   */
  readonly locks?: StandInLocks | null;
}

/** What `started()` resolves with. */
export interface Started {
  /** Core's stub, whose CoreApi is that of the board that is open. */
  readonly stub: StubCore;
  /** The backend in memory. */
  readonly backend: MemoryBackend;
  /** The stand-in for the key chooser. */
  readonly chooser: Chooser;
  /** The stand-in for the drafts dialog. */
  readonly draftsDialogs: DraftsDialogs;
  /** The page's IndexedDB, or undefined if it has none. */
  readonly indexedDB: IDBFactory | undefined;
  /** Each time the plugin opened the sharing settings, in order. */
  readonly sharings: readonly OpenSharing[];
  /** The plugin's class without its id, as its module gives it. */
  readonly made: RecordStorage;
  /** The id of the plugin's class. */
  readonly plugin: PluginClassId;
  /** The window in which "New in a new tab" opens a tab, with the URLs that it opened. */
  readonly opened: readonly string[];
  /** The page's window, the stand-in that the plugin was given. */
  readonly window: Window;
  /** The page's URL now. */
  readonly url: () => string;
  /**
   * Each URL that the plugin put in the place of the page's URL, in order,
   * through `history.replaceState()`, which the page's history offers alone,
   * so that the plugin pushes none.
   */
  readonly replaced: readonly string[];
  /** The storage controls, as a frontend draws them now. */
  readonly controls: () => readonly StorageControl[];
  /**
   * The control at the path of ids given, through the menus that hold it. It
   * throws where the controls hold none.
   */
  readonly control: (...ids: readonly string[]) => StorageControl;
  /** Whether the controls hold a control at the path of ids given. */
  readonly has: (...ids: readonly string[]) => boolean;
  /**
   * Runs the button at the path of ids given, as a frontend runs it, and gives
   * what run() returns, which the test awaits where the button ends at once.
   */
  readonly run: (...ids: readonly string[]) => Promise<void>;
  /** Waits for what R and the backend answer, and what the plugin does with it. */
  readonly settle: () => Promise<void>;
}

/**
 * The lines that blockr.storage logged at error, each by its message and the
 * cause of the Error that it logged, as `logFault()` logs a fault of code with
 * the fault as the cause.
 */
export function errorsLogged(s: Started): { readonly message: string; readonly cause: unknown }[] {
  return s.stub.logged.filter((line) => line.level === "error" && line.package === "blockr.storage").map((line) => ({ message: line.message, cause: line.error?.cause }));
}

// What a test started, which stopAll() stops.
const running: StubCore[] = [];

/** Stops every stub that `started()` started. */
export function stopAll(): void {
  for (const stub of running.splice(0)) stub.stop();
}

/**
 * Starts core with Record storage as the app's storage plugin, and waits
 * until R has answered the request backend and the backend has answered the
 * plugin.
 */
export async function started(options: StartedOptions = {}): Promise<Started> {
  const backend = memoryBackend(options.user ?? USER, NOW.toISOString(), options.records ?? [], options.capabilities);
  const client = options.client?.(backend) ?? backend.client;
  const chooser = standIn();
  const draftsDialogs = dialogStandIn();
  const indexedDB = options.indexedDB === undefined ? new IDBFactory() : (options.indexedDB ?? undefined);
  const locks = options.locks === undefined ? standInLocks() : (options.locks ?? undefined);
  const sharings: OpenSharing[] = [];
  const opened: string[] = [];
  const replaced: string[] = [];
  const location = { href: options.url ?? PAGE };
  const page = {
    location,
    history: {
      state: null,
      replaceState(_state: unknown, _unused: string, url: string) {
        location.href = new URL(url, location.href).href;
        replaced.push(location.href);
      },
    },
    document,
    indexedDB,
    navigator: { locks },
    open(url: string) {
      opened.push(url);
      return null;
    },
  } as unknown as Window;
  const made = recordStorage({
    client: () => client,
    chooseKey: chooser.chooseKey,
    showDrafts: draftsDialogs.showDrafts,
    openSharing: (sharing, signal) =>
      new Promise(() => {
        sharings.push({ sharing, signal });
      }),
    window: page,
    now: () => NOW,
  });
  const reply = options.backend ?? FOLDER;
  const stub = await stubCore({
    hello: helloWith(options.load),
    ...(options.blockrOptions === undefined ? {} : { blockrOptions: options.blockrOptions }),
    offered: { "blockr.storage": { record_storage_plugin: { api: 1, default: made } } },
    answer: (request) => (request.kind === "request" && request.type === "plugin" && request.name === "backend" ? (typeof reply === "function" ? reply() : reply) : undefined),
  });
  running.push(stub);
  const plugin = stub.core.id("blockr.storage", "record_storage_plugin");

  const controls = (): readonly StorageControl[] => {
    const app = stub.core.plugins.storage();
    if (app === undefined) throw new Error("The app runs no storage plugin.");
    return app.storage.controls({ core: stub.core, plugin: app.plugin });
  };
  const find = (ids: readonly string[]): StorageControl | undefined => {
    let list: readonly StorageControl[] = controls();
    let found: StorageControl | undefined;
    for (const id of ids) {
      found = list.find((control) => control.id === id);
      list = found?.kind === "menu" ? found.items : [];
    }
    return found;
  };
  const control = (...ids: readonly string[]): StorageControl => {
    const found = find(ids);
    if (found === undefined) throw new Error(`The controls hold no ${ids.join(" > ")}.`);
    return found;
  };
  const settle = async (): Promise<void> => {
    await stub.settled();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  const started: Started = {
    stub,
    backend,
    chooser,
    draftsDialogs,
    indexedDB,
    sharings,
    made,
    plugin,
    opened,
    window: page,
    url: () => location.href,
    replaced,
    controls,
    control,
    has: (...ids) => find(ids) !== undefined,
    run: (...ids) => {
      const button = control(...ids);
      if (button.kind !== "button") throw new Error(`${ids.join(" > ")} is no button.`);
      return button.run();
    },
    settle,
  };
  if (options.wait !== false) await settle();
  return started;
}

// The stand-in for the key chooser, with the chooseKey() that the plugin
// calls.
function standIn(): Chooser & { readonly chooseKey: (choice: KeyChoice, signal: AbortSignal) => Promise<boolean> } {
  const opened: Choosing[] = [];
  const last = (): Choosing => {
    const choosing = opened.at(-1);
    if (choosing === undefined) throw new Error("The plugin opened no key chooser.");
    return choosing;
  };
  return {
    opened,
    last,
    chooseKey: (choice, signal) =>
      new Promise((resolve) => {
        opened.push({ choice, signal, close: resolve });
      }),
    pick: async (key) => {
      const choosing = last();
      const failed = await choosing.choice.submit(key);
      if (failed === undefined) choosing.close(true);
      return failed;
    },
  };
}

// The stand-in for the drafts dialog, with the showDrafts() that the plugin
// calls.
function dialogStandIn(): DraftsDialogs & { readonly showDrafts: (choice: DraftsChoice, signal: AbortSignal) => Promise<void> } {
  const opened: DraftsDialog[] = [];
  return {
    opened,
    last: () => {
      const dialog = opened.at(-1);
      if (dialog === undefined) throw new Error("The plugin opened no drafts dialog.");
      return dialog;
    },
    showDrafts: (choice, signal) =>
      new Promise((resolve) => {
        opened.push({
          choice,
          signal,
          close: () => {
            resolve();
          },
        });
        signal.addEventListener("abort", () => {
          resolve();
        });
      }),
  };
}
