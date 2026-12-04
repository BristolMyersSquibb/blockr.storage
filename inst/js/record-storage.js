// srcts/plugin/plugin.ts
import { asError, download, errorMessage as errorMessage2, pickFile } from "@blockr/core/util";

// srcts/chooser/chooser.tsx
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button, Dialog, Form, Heading, Modal, Text, TextField } from "@blockr/ui";
import { jsx, jsxs } from "react/jsx-runtime";
function chooseKey(choice, signal, doc = document) {
  return new Promise((resolve) => {
    if (signal?.aborted === true) {
      resolve(false);
      return;
    }
    const el = doc.createElement("div");
    doc.body.append(el);
    const root = createRoot(el);
    let open = true;
    const close = (saved) => {
      if (!open) return;
      open = false;
      signal?.removeEventListener("abort", aborted);
      root.unmount();
      el.remove();
      resolve(saved);
    };
    const aborted = () => {
      close(false);
    };
    signal?.addEventListener("abort", aborted);
    flushSync(() => {
      root.render(/* @__PURE__ */ jsx(KeyChooser, { choice, onClose: close }));
    });
  });
}
var TAKEN = "You already have a workflow with this ID.";
function KeyChooser({ choice, onClose }) {
  const [key, setKey] = useState("");
  const [refusal, setRefusal] = useState(void 0);
  const [pending, setPending] = useState(false);
  const typed = useRef(false);
  useEffect(() => {
    let live = true;
    choice.suggested.then(
      (suggested) => {
        if (live && suggested !== void 0 && !typed.current) setKey(suggested);
      },
      () => void 0
    );
    return () => {
      live = false;
    };
  }, [choice]);
  const taken = key !== "" && choice.taken(key);
  const error = refusal ?? (taken ? TAKEN : void 0);
  const disabled = key === "" || taken || pending;
  async function save() {
    if (disabled) return;
    setPending(true);
    const failed = await choice.submit(key);
    if (failed === void 0) {
      onClose(true);
      return;
    }
    setPending(false);
    setRefusal(failed);
  }
  return /* @__PURE__ */ jsx(
    Modal,
    {
      isOpen: true,
      onOpenChange: (isOpen) => {
        if (!isOpen) onClose(false);
      },
      children: /* @__PURE__ */ jsx(Dialog, { children: /* @__PURE__ */ jsxs(
        Form,
        {
          validationBehavior: "aria",
          onSubmit: (event) => {
            event.preventDefault();
            void save();
          },
          children: [
            /* @__PURE__ */ jsx(Heading, { slot: "title", style: TITLE, children: "Choose a workflow ID" }),
            choice.note === void 0 ? null : /* @__PURE__ */ jsx(Text, { elementType: "p", children: choice.note }),
            /* @__PURE__ */ jsx(
              TextField,
              {
                label: "Workflow ID",
                value: key,
                autoFocus: true,
                isInvalid: error !== void 0,
                errorMessage: error,
                onChange: (value) => {
                  typed.current = true;
                  setKey(value);
                  setRefusal(void 0);
                }
              }
            ),
            /* @__PURE__ */ jsxs("div", { style: BUTTONS, children: [
              /* @__PURE__ */ jsx(
                Button,
                {
                  variant: "secondary",
                  onPress: () => {
                    onClose(false);
                  },
                  children: "Cancel"
                }
              ),
              /* @__PURE__ */ jsx(Button, { type: "submit", isDisabled: disabled, children: "Save" })
            ] })
          ]
        }
      ) })
    }
  );
}
var TITLE = { margin: 0, fontSize: "1.125rem", fontWeight: 600 };
var BUTTONS = { display: "flex", justifyContent: "flex-end", gap: "0.5rem" };

// srcts/client/errors.ts
var StorageError = class extends Error {
  /** The name of the error's class, `StorageError`. */
  name = "StorageError";
  /** The code of the backend's failure, or `failed`. */
  code;
  /**
   * The URL of the service's sign-in, which a failure of the code
   * `unauthorized` may carry, and the plugin links in place of the records.
   */
  signIn;
  /**
   * An error of the code, with the message, and the URL of the service's
   * sign-in where a failure of the code `unauthorized` carries one.
   */
  constructor(code, message, signIn) {
    super(message);
    this.code = code;
    this.signIn = signIn;
  }
};

// srcts/client/reply.ts
var STATUS = {
  not_found: 404,
  key_taken: 409,
  invalid_key: 422,
  forbidden: 403,
  unauthorized: 401,
  unsupported: 501,
  invalid: 400
};
function isJsonObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parsed(text) {
  try {
    return JSON.parse(text);
  } catch {
    return void 0;
  }
}
function codeOf(status) {
  return Object.keys(STATUS).find((code) => STATUS[code] === status);
}
function failure(json) {
  if (!isJsonObject(json) || !isJsonObject(json.error)) return void 0;
  const { code, message, sign_in: signIn } = json.error;
  if (typeof code !== "string" || !Object.hasOwn(STATUS, code) || typeof message !== "string") return void 0;
  if (signIn !== void 0 && (code !== "unauthorized" || typeof signIn !== "string")) return void 0;
  return new StorageError(code, message, signIn);
}
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

// srcts/client/service.ts
function serviceSender(url) {
  let base;
  try {
    base = new URL(url, document.baseURI);
  } catch {
    throw new TypeError(`The URL of the storage service, ${JSON.stringify(url)}, is no URL.`);
  }
  return async (operation, args, board) => {
    const endpoint = new URL(base);
    endpoint.pathname = `${base.pathname.replace(/\/$/, "")}/${operation}`;
    if (board !== void 0) {
      for (const [name, value] of Object.entries(args)) {
        endpoint.searchParams.set(name, typeof value === "string" ? value : JSON.stringify(value));
      }
    }
    let response;
    let text;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: board ?? JSON.stringify(args)
      });
      text = await response.text();
    } catch (error) {
      throw new StorageError("failed", `The storage service at ${base.href} could not be reached: ${errorMessage(error)}`);
    }
    const json = parsed(text);
    if (response.status === 200) {
      if (isJsonObject(json)) return json;
      throw new StorageError("failed", `The storage service replied to ${operation} with no JSON object.`);
    }
    const code = codeOf(response.status);
    const failed = failure(json);
    if (code !== void 0 && failed?.code === code) throw failed;
    if (code === "unauthorized" && failed === void 0) {
      throw new StorageError("unauthorized", "Sign in to open and save workflows (401: unauthorized).");
    }
    throw new StorageError(
      "failed",
      code === void 0 ? `The storage service replied to ${operation} with the status ${String(response.status)}.` : `The storage service replied to ${operation} with the status ${String(response.status)}, but with no failure of the code ${code}.`
    );
  };
}

// srcts/client/client.ts
var API_VERSION = 1;
function createStorageClient(backend) {
  const send = sender(backend);
  async function call(url, args) {
    const operation = url.slice(1);
    if (!isJsonObject(args)) {
      throw new TypeError(`The args of ${operation} are an object.`);
    }
    const { board, ...rest } = args;
    if (board !== void 0 && typeof board !== "string") {
      throw new TypeError(`The board of ${operation} is the text of a JSON board, as core.store.save() writes it.`);
    }
    const given = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== void 0));
    return boardText(operation, await send(operation, given, board));
  }
  return {
    capabilities: () => call("/capabilities", {}),
    user: () => call("/user", {}),
    listRecords: () => call("/list_records", {}),
    recordVersions: (args) => call("/record_versions", args),
    readVersion: (args) => call("/read_version", args),
    suggestKey: (args) => call("/suggest_key", args),
    createRecord: (args) => call("/create_record", args),
    addVersion: (args) => call("/add_version", args),
    deleteVersion: (args) => call("/delete_version", args),
    deleteRecord: (args) => call("/delete_record", args),
    access: (args) => call("/access", args),
    setAccess: (args) => call("/set_access", args),
    share: (args) => call("/share", args),
    unshare: (args) => call("/unshare", args),
    findUsers: (args) => call("/find_users", args),
    findGroups: (args) => call("/find_groups", args)
  };
}
function sender(backend) {
  const kind = backend.backend;
  if (kind === "service" || kind === "connect" || kind === "folder") return serviceSender(backend.url);
  throw new TypeError(`R's reply to the request backend names the backend ${JSON.stringify(kind)}, for which the plugin makes no client.`);
}
function boardText(operation, reply) {
  if (!Object.hasOwn(reply, "board")) return reply;
  if (!isJsonObject(reply.board)) {
    throw new StorageError("failed", `The backend replied to ${operation} with a board that is no JSON object.`);
  }
  return { ...reply, board: JSON.stringify(reply.board) };
}

// srcts/plugin/backend.ts
import { isObject } from "@blockr/core/util";
var KINDS = ["service", "connect", "folder"];
function backendOf(reply) {
  if (!(reply instanceof Blob) && isObject(reply)) {
    const kind = only(reply.backend);
    const url = only(reply.url);
    if (kind !== void 0 && url !== void 0 && KINDS.includes(kind)) {
      return { backend: kind, url };
    }
  }
  const said = reply instanceof Blob ? "a file" : JSON.stringify(reply);
  throw new TypeError(`R's reply to the request backend, ${said}, names no backend that the plugin reaches.`);
}
function only(value) {
  return Array.isArray(value) && value.length === 1 && typeof value[0] === "string" ? value[0] : void 0;
}

// srcts/plugin/labels.ts
var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var UNITS = [
  ["min", 60, 3600],
  ["hour", 3600, 86400],
  ["day", 86400, 604800],
  ["week", 604800, 2592e3]
];
function ago(time, now) {
  const at = new Date(time);
  if (Number.isNaN(at.getTime())) return "";
  const seconds = (now.getTime() - at.getTime()) / 1e3;
  if (seconds < 60) return "Just now";
  for (const [unit, length, below] of UNITS) {
    if (seconds < below) {
      const n = Math.floor(seconds / length);
      return `${String(n)} ${unit}${n > 1 ? "s" : ""} ago`;
    }
  }
  return dateText(at);
}
function savedAgo(time, now) {
  const said = ago(time, now);
  if (said === "") return void 0;
  if (said === "Just now") return "Saved just now";
  return said.endsWith(" ago") ? `Saved ${said}` : `Saved on ${said}`;
}
function savedAt(time, now) {
  const at = new Date(time);
  if (Number.isNaN(at.getTime())) return void 0;
  const clock = `${two(at.getHours())}:${two(at.getMinutes())}`;
  return dateText(at) === dateText(now) ? `Saved at ${clock}` : `Saved at ${clock} on ${dateText(at)}`;
}
function recordLabel(record, user) {
  return record.owner === user ? record.key : `${record.owner}/${record.key}`;
}
function initials(name) {
  const words = name.split(/[._@ -]/).filter((word) => word !== "");
  const [first, second] = words;
  const letters = first !== void 0 && second !== void 0 ? [firstLetter(first), firstLetter(second)] : Array.from(name).slice(0, 2);
  return letters.join("").toUpperCase();
}
function fileName(board, now) {
  const date = `${String(now.getFullYear())}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const time = `${two(now.getHours())}-${two(now.getMinutes())}-${two(now.getSeconds())}`;
  return `${board.id}_${date}_${time}.json`;
}
function otherApi(api2) {
  return `The storage service speaks version ${String(api2)} of the storage API, but this app speaks version ${String(API_VERSION)}.`;
}
function firstLetter(word) {
  return Array.from(word)[0] ?? "";
}
function dateText(at) {
  return `${MONTHS[at.getMonth()] ?? ""} ${two(at.getDate())}, ${String(at.getFullYear())}`;
}
function two(n) {
  return String(n).padStart(2, "0");
}

// srcts/plugin/controls.ts
var RECORDS = 10;
var VERSIONS = 3;
function controlsOf(view, actions) {
  if (view.missing !== void 0) return withoutBackend(view, view.missing, actions);
  const avatar = avatarOf(view);
  return [workflows(view, actions), saveStatus(view), saveMenu(view, actions), ...avatar === void 0 ? [] : [avatar]];
}
function workflows(view, actions) {
  const label = view.open === void 0 ? "Untitled workflow" : recordLabel(view.open, view.user?.owner);
  if (view.lock) return { kind: "status", id: "workflows", text: label };
  const opens = view.busy !== void 0;
  const records = (view.records ?? []).slice(0, RECORDS).map(
    (record, i) => ({
      kind: "button",
      id: `open-${String(i + 1)}`,
      label: recordLabel(record, view.user?.owner),
      ...tooltip(savedAgo(record.saved, view.now)),
      disabled: opens,
      run: () => actions.open(record.owner, record.key)
    })
  );
  return {
    kind: "menu",
    id: "workflows",
    label,
    items: [
      ...records,
      newWorkflow(view, actions),
      { kind: "button", id: "new-tab", label: "New in a new tab", run: actions.newTab }
    ]
  };
}
function newWorkflow(view, actions) {
  return { kind: "button", id: "new", label: "New workflow", disabled: view.busy !== void 0, run: actions.newBoard };
}
function saveStatus(view) {
  if (!view.saving) return { kind: "status", id: "status", text: "Read-only", tooltip: "You may open workflows here but not save them." };
  if (view.busy === "saving") return { kind: "status", id: "status", text: "Saving\u2026" };
  if (view.open === void 0) return { kind: "status", id: "status", text: "Not saved" };
  return { kind: "status", id: "status", text: ago(view.open.saved, view.now), ...tooltip(savedAt(view.open.saved, view.now)) };
}
function saveMenu(view, actions) {
  const blocked = !view.ready || view.busy !== void 0;
  const { open } = view;
  const items = [];
  if (!view.saving) {
    items.push(saveFile(view, actions));
  } else if (open === void 0) {
    items.push({ kind: "button", id: "save", label: "Save\u2026", shortcut: "Mod+S", disabled: blocked, run: actions.save });
  } else {
    items.push(
      { kind: "button", id: "save", label: "Save", shortcut: "Mod+S", disabled: blocked, run: actions.save },
      { kind: "button", id: "save-as", label: "Save as new workflow\u2026", shortcut: "Mod+Shift+S", disabled: blocked, run: actions.saveAs }
    );
  }
  if (open !== void 0) {
    items.push({ kind: "button", id: "download", label: "Download", run: actions.download });
    if (!view.lock && view.versioning) items.push(versionHistory(open, view, actions));
  }
  return { kind: "menu", id: "save-menu", label: "Save", items };
}
function saveFile(view, actions) {
  return {
    kind: "button",
    id: "save",
    label: "Save",
    tooltip: "Download the workflow as a file",
    shortcut: "Mod+S",
    disabled: view.busy !== void 0,
    run: actions.save
  };
}
function withoutBackend(view, missing, actions) {
  const opens = view.busy !== void 0;
  const controls = view.lock ? [] : [
    newWorkflow(view, actions),
    { kind: "button", id: "open", label: "Open", tooltip: "Open a workflow from a file", disabled: opens, run: actions.openFile }
  ];
  controls.push(saveFile(view, actions));
  if (missing.missing === "api") {
    controls.push({ kind: "status", id: "status", text: "Storage unavailable", tooltip: otherApi(missing.api) });
    return controls;
  }
  controls.push({ kind: "status", id: "status", text: "Not signed in", tooltip: "Sign in to the storage service to open and save workflows." });
  const url = missing.signIn;
  if (url !== void 0) controls.push({ kind: "button", id: "sign-in", label: "Sign in", run: () => actions.signIn(url) });
  return controls;
}
function versionHistory(open, view, actions) {
  const versions = view.versions ?? [{ version: open.version, saved: open.saved }];
  return {
    kind: "menu",
    id: "versions",
    label: "Version history",
    items: versions.slice(0, VERSIONS).map((version, i) => {
      const current = version.version === open.version;
      const when = ago(version.saved, view.now);
      return {
        kind: "button",
        id: `version-${String(i + 1)}`,
        label: current ? `${when} (Current)` : when,
        ...tooltip(savedAt(version.saved, view.now)),
        disabled: current || view.busy !== void 0,
        run: () => actions.open(open.owner, open.key, version.version)
      };
    })
  };
}
function avatarOf(view) {
  if (!view.signedIn || view.user === void 0) return void 0;
  const text = initials(view.user.name);
  return text === "" ? void 0 : { kind: "status", id: "avatar", text, tooltip: view.user.name };
}
function tooltip(text) {
  return text === void 0 ? {} : { tooltip: text };
}

// srcts/plugin/url.ts
var RECORD_PARAMS = ["id", "user", "version"];
function withoutRecord(href) {
  const url = new URL(href);
  for (const name of RECORD_PARAMS) url.searchParams.delete(name);
  return url.href;
}

// srcts/plugin/plugin.ts
var NO_CHANGES = { severity: "message", code: "no_changes", message: "No changes to save" };
function recordStorage(options = {}) {
  const makeClient = options.client ?? createStorageClient;
  const choose = options.chooseKey ?? ((choice, signal2) => chooseKey(choice, signal2));
  const page = () => options.window ?? window;
  const now = options.now ?? (() => /* @__PURE__ */ new Date());
  let core;
  let plugin;
  let signal;
  let boards = 0;
  let opening = false;
  let asked;
  let askedFor = 0;
  let backend;
  let client;
  let capabilities;
  let user;
  let reached = false;
  let reaching = false;
  let missing;
  let records;
  let listings = 0;
  let versions;
  let versionings = 0;
  let open;
  let last;
  let busy;
  let choosing = false;
  const listeners = /* @__PURE__ */ new Set();
  let ticker;
  const held = /* @__PURE__ */ new Map();
  function emit() {
    for (const listener of [...listeners]) listener();
  }
  function notice(doing, raised) {
    held.get(doing)?.();
    held.delete(doing);
    if (raised === void 0 || core === void 0 || plugin === void 0) return;
    held.set(doing, core.notifications.notify(plugin, raised));
  }
  function ask(at, id, board) {
    if (asked !== void 0 || askedFor === board) return;
    askedFor = board;
    asked = at.request(id, "backend").then(connect, (error) => {
      asked = void 0;
      at.log("blockr.storage").warn(`The request backend failed, so the plugin reaches no backend until the next board opens: ${errorMessage2(error)}`);
    });
  }
  function connect(reply) {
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
  function reach(made) {
    reaching = true;
    void Promise.allSettled([made.capabilities(), made.user()]).then(([asked2, who]) => {
      reaching = false;
      reached = true;
      if (asked2.status === "fulfilled" && asked2.value.api !== API_VERSION) {
        reachNone({ missing: "api", api: asked2.value.api });
        notice("capabilities", { severity: "error", code: "unsupported_api", message: otherApi(asked2.value.api) });
        notice("user");
        return;
      }
      if (who.status === "rejected" && unauthorized(who.reason)) {
        reachNone({ missing: "sign_in", signIn: who.reason.signIn });
        notice("capabilities", asked2.status === "rejected" && !unauthorized(asked2.reason) ? failure2(asked2.reason) : void 0);
        notice("user");
        return;
      }
      missing = void 0;
      capabilities = asked2.status === "fulfilled" ? asked2.value : void 0;
      notice("capabilities", asked2.status === "rejected" ? failure2(asked2.reason) : void 0);
      if (who.status === "fulfilled") user = who.value;
      notice("user", who.status === "rejected" ? failure2(who.reason) : void 0);
      emit();
      listRecords(made);
    });
  }
  function reachNone(why) {
    missing = why;
    capabilities = void 0;
    user = void 0;
    records = void 0;
    listings += 1;
    emit();
  }
  function comeBack() {
    if (missing?.missing !== "sign_in" || client === void 0 || reaching) return;
    if (page().document.visibilityState === "hidden") return;
    reach(client);
  }
  function listRecords(made) {
    const call = ++listings;
    made.listRecords().then(
      (reply) => {
        if (call !== listings) return;
        records = reply.records;
        notice("list");
        emit();
      },
      (error) => {
        if (call !== listings) return;
        records = void 0;
        notice("list", failure2(error));
        emit();
      }
    );
  }
  function listVersions() {
    const record = open;
    if (client === void 0 || record === void 0 || capabilities?.versioning === false) return;
    const call = ++versionings;
    client.recordVersions({ owner: record.owner, key: record.key }).then(
      (reply) => {
        if (call !== versionings) return;
        versions = reply.versions;
        notice("versions");
        emit();
      },
      (error) => {
        if (call !== versionings) return;
        notice("versions", failure2(error));
      }
    );
  }
  function hold(record, board, text) {
    if (open?.owner !== record.owner || open.key !== record.key) {
      versions = void 0;
      versionings += 1;
    }
    open = record;
    last = { board, text };
  }
  function drop() {
    if (open === void 0) return;
    open = void 0;
    last = void 0;
    versions = void 0;
    versionings += 1;
    emit();
  }
  function writable(record) {
    return records?.find((listed) => listed.owner === record.owner && listed.key === record.key)?.writable !== false;
  }
  function labelOf(record) {
    return recordLabel(record, user?.owner);
  }
  async function save() {
    if (missing !== void 0 || capabilities?.saving === false) {
      saveFile2();
      return;
    }
    const at = core;
    const made = client;
    const record = open;
    if (at === void 0 || made === void 0 || !reached || busy !== void 0 || choosing) return;
    notice("save");
    if (record === void 0) {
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
    let refused;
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
        notice("save", failure2(error));
      }
    } finally {
      busy = void 0;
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
  async function saveAs() {
    const made = client;
    const record = open;
    if (made === void 0 || record === void 0 || missing !== void 0 || capabilities?.saving === false || busy !== void 0 || choosing) return;
    notice("save");
    await chooseFor(made, `${record.key}-copy`);
  }
  function readOnly(record) {
    return `You may open the workflow ${labelOf(record)} but not save to it.`;
  }
  function saved(record) {
    return { severity: "message", code: "saved", message: `Saved workflow ${labelOf(record)}` };
  }
  async function chooseFor(made, name, note) {
    const at = core;
    if (at === void 0 || signal === void 0 || choosing) return;
    choosing = true;
    try {
      await choose(
        {
          ...note === void 0 ? {} : { note },
          suggested: made.suggestKey({ name }).then(
            (reply) => reply.key,
            () => void 0
          ),
          taken: (key) => user !== void 0 && (records ?? []).some((listed) => listed.owner === user?.owner && listed.key === key),
          submit: (key) => create(made, at, key)
        },
        signal
      );
    } finally {
      choosing = false;
    }
  }
  async function create(made, at, key) {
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
      return errorMessage2(error);
    } finally {
      busy = void 0;
      emit();
    }
    listVersions();
    listRecords(made);
    return void 0;
  }
  async function openRecord(owner, key, version) {
    const at = core;
    const made = client;
    if (at === void 0 || made === void 0 || missing !== void 0 || busy !== void 0 || choosing) return;
    busy = "opening";
    emit();
    try {
      notice("open");
      let reply;
      try {
        reply = await made.readVersion({ owner, key, ...version === void 0 ? {} : { version } });
      } catch (error) {
        notice("open", { severity: "error", code: "board_open_failed", message: errorMessage2(error) });
        return;
      }
      if (!await openBoard(at, reply.board)) return;
      const opened = current();
      hold({ owner, key, version: reply.version, saved: reply.saved }, opened.store.board(), opened.store.save());
      listVersions();
    } finally {
      busy = void 0;
      emit();
    }
  }
  async function newBoard() {
    if (core === void 0 || busy !== void 0 || choosing) return;
    busy = "opening";
    emit();
    try {
      notice("open");
      await asked;
      if (await openBoard(current())) drop();
    } finally {
      busy = void 0;
      emit();
    }
  }
  async function openBoard(at, text) {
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
  function newTab() {
    return openTab(withoutRecord(page().location.href));
  }
  function saveFile2() {
    const at = core;
    if (at === void 0 || busy !== void 0) return;
    notice("save");
    try {
      download(at.store.save(), fileName(at.store.board(), now()), page().document);
    } catch (error) {
      const failed = asError(error);
      at.log("blockr.storage").error(failed);
      notice("save", { severity: "error", code: "board_save_failed", message: failed.message });
    }
  }
  async function openFile() {
    const at = core;
    if (at === void 0 || busy !== void 0) return;
    const picked = pickFile(page().document);
    notice("open");
    let text;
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
      busy = void 0;
      emit();
    }
  }
  function openTab(url) {
    page().open(url, "_blank", "noopener");
    return Promise.resolve();
  }
  async function downloadOpen() {
    const made = client;
    const record = open;
    if (made === void 0 || record === void 0) return;
    try {
      const reply = await made.readVersion({ owner: record.owner, key: record.key, version: record.version });
      download(reply.board, `${record.key}.json`, page().document);
      notice("download");
    } catch (error) {
      notice("download", failure2(error));
    }
  }
  function current() {
    if (core === void 0) throw new Error("No board is open.");
    return core;
  }
  const actions = {
    save,
    saveAs,
    download: downloadOpen,
    open: openRecord,
    newBoard,
    newTab,
    openFile,
    signIn: openTab
  };
  return {
    storage: {
      controls: ({ core: at }) => controlsOf(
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
          now: now()
        },
        actions
      ),
      subscribe(listener) {
        listeners.add(listener);
        ticker ??= setInterval(emit, 6e4);
        return () => {
          listeners.delete(listener);
          if (listeners.size === 0 && ticker !== void 0) {
            clearInterval(ticker);
            ticker = void 0;
          }
        };
      },
      load({ core: at, plugin: id }) {
        core = at;
        plugin = id;
        ask(at, id, boards + 1);
        return Promise.resolve(void 0);
      }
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
      return void 0;
    }
  };
}
function failure2(error) {
  return { severity: "error", code: error instanceof StorageError ? error.code : "failed", message: errorMessage2(error) };
}
function unauthorized(error) {
  return error instanceof StorageError && error.code === "unauthorized";
}

// srcts/modules/record-storage/index.ts
var api = 1;
var record_storage_default = recordStorage();
export {
  api,
  record_storage_default as default
};
