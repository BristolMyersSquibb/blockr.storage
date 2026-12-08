// srcts/plugin/plugin.ts
import { asError, download, errorMessage as errorMessage3 } from "@blockr/core/util";

// srcts/chooser/chooser.tsx
import { useEffect, useRef, useState } from "react";
import { Button, Dialog, Form, Heading, Modal, Text, TextField } from "@blockr/ui";

// srcts/overlay/overlay.tsx
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
function showOverlay(render, aborted, signal, doc = document) {
  return new Promise((resolve) => {
    if (signal?.aborted === true) {
      resolve(aborted);
      return;
    }
    const el = doc.createElement("div");
    doc.body.append(el);
    const root = createRoot(el);
    let open = true;
    const close = (value) => {
      if (!open) return;
      open = false;
      signal?.removeEventListener("abort", abort);
      queueMicrotask(() => {
        root.unmount();
        el.remove();
        resolve(value);
      });
    };
    const abort = () => {
      close(aborted);
    };
    signal?.addEventListener("abort", abort);
    flushSync(() => {
      root.render(render(close));
    });
  });
}

// srcts/chooser/chooser.tsx
import { jsx, jsxs } from "react/jsx-runtime";
function chooseKey(choice, signal, doc = document) {
  return showOverlay((close) => /* @__PURE__ */ jsx(KeyChooser, { choice, onClose: close }), false, signal, doc);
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
  invalid: 400,
  failed: 500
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
      code === void 0 || code === "failed" ? `The storage service replied to ${operation} with the status ${String(response.status)}.` : `The storage service replied to ${operation} with the status ${String(response.status)}, but with no failure of the code ${code}.`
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
    const given2 = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== void 0));
    return boardText(operation, await send(operation, given2, board));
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

// srcts/drafts/dialog.tsx
import { useEffect as useEffect2, useReducer } from "react";
import { Button as Button2, Cell, Column, Dialog as Dialog2, Heading as Heading2, Modal as Modal2, Row, Table, TableBody, TableHeader, Text as Text2 } from "@blockr/ui";
import { jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
function showDrafts(choice, signal, doc = document) {
  return showOverlay(
    (close) => /* @__PURE__ */ jsx2(
      DraftsDialog,
      {
        choice,
        onClose: () => {
          close(void 0);
        }
      }
    ),
    void 0,
    signal,
    doc
  );
}
function DraftsDialog({ choice, onClose }) {
  const [, redraw] = useReducer((count) => count + 1, 0);
  useEffect2(() => choice.subscribe(redraw), [choice]);
  const rows = choice.rows();
  const busy = choice.busy();
  const empty = rows.length === 0;
  useEffect2(() => {
    if (empty) onClose();
  }, [empty, onClose]);
  return /* @__PURE__ */ jsx2(
    Modal2,
    {
      isOpen: true,
      onOpenChange: (isOpen) => {
        if (!isOpen) onClose();
      },
      children: /* @__PURE__ */ jsxs2(Dialog2, { children: [
        /* @__PURE__ */ jsx2(Heading2, { slot: "title", style: TITLE2, children: "Recover drafts" }),
        /* @__PURE__ */ jsx2(Text2, { elementType: "p", children: "These boards hold changes that were never saved." }),
        /* @__PURE__ */ jsxs2(Table, { "aria-label": "Drafts", children: [
          /* @__PURE__ */ jsxs2(TableHeader, { children: [
            /* @__PURE__ */ jsx2(Column, { isRowHeader: true, children: "Name" }),
            /* @__PURE__ */ jsx2(Column, { children: "Last modified" }),
            /* @__PURE__ */ jsx2(Column, { textValue: "Actions", children: "" })
          ] }),
          /* @__PURE__ */ jsx2(TableBody, { items: rows, dependencies: [busy], children: (row) => /* @__PURE__ */ jsxs2(Row, { id: row.id, textValue: row.label, children: [
            /* @__PURE__ */ jsx2(Cell, { children: row.label }),
            /* @__PURE__ */ jsx2(Cell, { children: row.ago }),
            /* @__PURE__ */ jsx2(Cell, { children: /* @__PURE__ */ jsxs2("div", { style: ACTIONS, children: [
              /* @__PURE__ */ jsx2(
                Button2,
                {
                  isDisabled: busy,
                  onPress: () => {
                    onClose();
                    choice.restore(row.id);
                  },
                  children: "Restore"
                }
              ),
              /* @__PURE__ */ jsx2(
                Button2,
                {
                  variant: "secondary",
                  onPress: () => {
                    choice.discard(row.id);
                  },
                  children: "Discard"
                }
              )
            ] }) })
          ] }) })
        ] }),
        /* @__PURE__ */ jsx2("div", { style: BUTTONS2, children: /* @__PURE__ */ jsx2(Button2, { variant: "secondary", onPress: onClose, children: "Close" }) })
      ] })
    }
  );
}
var TITLE2 = { margin: 0, fontSize: "1.125rem", fontWeight: 600 };
var ACTIONS = { display: "flex", justifyContent: "flex-end", gap: "0.5rem" };
var BUTTONS2 = { display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "1rem" };

// srcts/drafts/locks.ts
var PREFIX = "blockr-storage-draft:";
function holdLock(locks, id, refused) {
  if (locks === void 0) return () => void 0;
  let release = () => void 0;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  locks.request(`${PREFIX}${id}`, () => held).catch(refused);
  return release;
}
async function lockedDrafts(locks) {
  if (locks === void 0) return void 0;
  const { held = [] } = await locks.query();
  return new Set(held.flatMap(({ name }) => name?.startsWith(PREFIX) === true ? [name.slice(PREFIX.length)] : []));
}

// srcts/drafts/store.ts
function mintDraftId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] ?? 0) & 15 | 64;
  bytes[8] = (bytes[8] ?? 0) & 63 | 128;
  const text = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [text.slice(0, 8), text.slice(8, 12), text.slice(12, 16), text.slice(16, 20), text.slice(20)].join("-");
}
var DATABASE = "blockr-storage";
var DRAFTS = "drafts";
var WRITTEN = "written";
function draftStore(factory) {
  let opened;
  const database = () => {
    opened ??= openDatabase(factory).then(
      (db) => {
        db.onversionchange = () => {
          db.close();
          opened = void 0;
        };
        db.onclose = () => {
          opened = void 0;
        };
        return db;
      },
      (error) => {
        opened = void 0;
        throw error;
      }
    );
    return opened;
  };
  return {
    async put(draft) {
      const db = await database();
      await done(db, "readwrite", (drafts) => drafts.put(draft));
    },
    async has(id) {
      const db = await database();
      return await done(db, "readonly", (drafts) => drafts.getKey(id)) !== void 0;
    },
    async get(id) {
      const db = await database();
      return draftOf(await done(db, "readonly", (drafts) => drafts.get(id)));
    },
    async remove(id) {
      const db = await database();
      await done(db, "readwrite", (drafts) => drafts.delete(id));
    },
    async list(app) {
      const db = await database();
      const found = [];
      await each(db, "readonly", "prev", (cursor) => {
        const draft = draftOf(cursor.value);
        if (draft?.app === app) found.push(draft);
        return true;
      });
      return found;
    },
    async expire(app, before, keep) {
      const db = await database();
      await each(db, "readwrite", "next", (cursor) => {
        const draft = draftOf(cursor.value);
        if (draft === void 0) return true;
        if (draft.written >= before) return false;
        if (draft.app === app && !keep(draft.id)) cursor.delete();
        return true;
      });
    }
  };
}
function openDatabase(factory) {
  return new Promise((resolve, reject) => {
    if (factory === void 0) {
      reject(new Error("The browser gives this page no IndexedDB, where the plugin keeps drafts."));
      return;
    }
    const request = factory.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(DRAFTS, { keyPath: "id" }).createIndex(WRITTEN, WRITTEN);
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("The browser did not open the database of drafts."));
    };
  });
}
function done(db, mode, make) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(DRAFTS, mode);
    const request = make(transaction.objectStore(DRAFTS));
    transaction.oncomplete = () => {
      resolve(request.result);
    };
    transaction.onerror = () => {
      reject(transaction.error ?? request.error ?? new Error("The browser refused the call to the database of drafts."));
    };
    transaction.onabort = () => {
      reject(transaction.error ?? new Error("The browser aborted the call to the database of drafts."));
    };
  });
}
function each(db, mode, direction, visit) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(DRAFTS, mode);
    const request = transaction.objectStore(DRAFTS).index(WRITTEN).openCursor(null, direction);
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor !== null && visit(cursor)) cursor.continue();
    };
    transaction.oncomplete = () => {
      resolve();
    };
    transaction.onerror = () => {
      reject(transaction.error ?? request.error ?? new Error("The browser refused the call to the database of drafts."));
    };
    transaction.onabort = () => {
      reject(transaction.error ?? new Error("The browser aborted the call to the database of drafts."));
    };
  });
}
function draftOf(value) {
  if (typeof value !== "object" || value === null) return void 0;
  const { id, app, record, name, board, written } = value;
  if (typeof id !== "string" || typeof app !== "string" || typeof name !== "string" || typeof board !== "string" || typeof written !== "string") {
    return void 0;
  }
  if (record !== null && !isRecord(record)) return void 0;
  return { id, app, record, name, board, written };
}
function isRecord(value) {
  if (typeof value !== "object" || value === null) return false;
  const { owner, key, version, saved } = value;
  return typeof owner === "string" && typeof key === "string" && typeof version === "string" && typeof saved === "string";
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
  const drafts = draftsOf(view, actions);
  const avatar = avatarOf(view);
  return [
    workflows(view, actions),
    ...drafts === void 0 ? [] : [drafts],
    saveStatus(view),
    saveMenu(view, actions),
    ...avatar === void 0 ? [] : [avatar]
  ];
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
      { kind: "button", id: "new", label: "New workflow", disabled: opens, run: actions.newBoard },
      { kind: "button", id: "new-tab", label: "New in a new tab", run: actions.newTab }
    ]
  };
}
function draftsOf(view, actions) {
  if (view.drafts === 0) return void 0;
  const label = view.drafts === 1 ? "1 draft" : `${String(view.drafts)} drafts`;
  return { kind: "button", id: "drafts", label, tooltip: "Unsaved work from an earlier session", run: actions.drafts };
}
function saveStatus(view) {
  if (view.busy === "saving") return { kind: "status", id: "status", text: "Saving\u2026" };
  if (view.draft?.kind === "drafted") return { kind: "status", id: "status", text: "Saved as draft" };
  if (view.draft?.kind === "failed") return { kind: "status", id: "status", text: "Autosave failed", tooltip: view.draft.why };
  if (!view.saving) return { kind: "status", id: "status", text: "Read-only", tooltip: "You may open workflows here but not save them." };
  if (view.open === void 0) return { kind: "status", id: "status", text: "Not saved" };
  return { kind: "status", id: "status", text: ago(view.open.saved, view.now), ...tooltip(savedAt(view.open.saved, view.now)) };
}
function saveMenu(view, actions) {
  const blocked = !view.ready || !view.saving || view.busy !== void 0;
  const { open } = view;
  if (open === void 0) {
    return {
      kind: "menu",
      id: "save-menu",
      label: "Save",
      items: [{ kind: "button", id: "save", label: "Save\u2026", shortcut: "Mod+S", disabled: blocked, run: actions.save }]
    };
  }
  const items = [
    { kind: "button", id: "save", label: "Save", shortcut: "Mod+S", disabled: blocked, run: actions.save },
    { kind: "button", id: "save-as", label: "Save as new workflow\u2026", shortcut: "Mod+Shift+S", disabled: blocked, run: actions.saveAs },
    { kind: "button", id: "download", label: "Download", run: actions.download }
  ];
  if (!view.lock && view.versioning) items.push(versionHistory(open, view, actions));
  return { kind: "menu", id: "save-menu", label: "Save", items };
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

// srcts/plugin/drafting.ts
import { asLogical, asNumber, errorMessage as errorMessage2 } from "@blockr/core/util";
var SECONDS = 5;
var TTL = 7;
var DAY = 864e5;
var WAIT = 2e3;
var NO_STORAGE = "The browser gives this page no storage for drafts.";
function drafting(options) {
  const { page, now, record, emit, notify } = options;
  let store;
  let settings;
  let known;
  let expired = false;
  let current;
  let status;
  let waiting = [];
  let reads = 0;
  let warned;
  const factory = () => page().indexedDB;
  const drafts = () => store ??= draftStore(factory());
  const locks = () => page().navigator?.locks;
  const app = () => new URL(page().location.href).pathname;
  const active = () => current !== void 0 && known !== void 0 && known.seconds !== false;
  function settingsOf(core) {
    settings ??= readSettings(core).then((read) => {
      known = read;
      return read;
    });
    return settings;
  }
  function start(core, signal, restored) {
    current = void 0;
    warned = void 0;
    if (status?.kind === "drafted") status = void 0;
    if (core.lock.load || known?.seconds === false) return;
    const tracker = {
      core,
      id: mintDraftId(),
      kept: void 0,
      clean: false,
      moving: false,
      timer: void 0,
      timing: false,
      checked: void 0,
      written: void 0,
      queue: Promise.resolve()
    };
    current = tracker;
    const release = holdLock(locks(), tracker.id, (error) => {
      logDraftFailure(core, "The browser gave the page no lock on its draft, so other pages count the draft as waiting.", error, tracker.id);
    });
    const doc = page().document;
    const visibilityChanged = () => {
      void check(tracker);
      if (doc.visibilityState === "visible") void refresh();
    };
    doc.addEventListener("visibilitychange", visibilityChanged);
    let unsubscribe = () => void 0;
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
    const stop = () => {
      if (current === tracker) current = void 0;
      clearTimeout(tracker.timer);
      tracker.timer = void 0;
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
      (error) => {
        if (current !== tracker) return;
        stop();
        notify({ severity: "error", code: "blockr_option_invalid", message: errorMessage2(error) });
      }
    );
  }
  function changed(tracker, change) {
    if (!("delta" in change)) return;
    if (tracker.clean && change.delta.undo === false) {
      if (tracker.moving || tracker.timer !== void 0 || tracker.timing) return;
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
  function move(tracker) {
    if (!tracker.moving) return;
    tracker.moving = false;
    if (!tracker.clean || current !== tracker) return;
    tracker.kept = { board: tracker.core.store.board(), text: tracker.core.store.save() };
    schedule(tracker);
  }
  function schedule(tracker) {
    if (tracker.timer !== void 0 || tracker.timing) return;
    tracker.timing = true;
    settingsOf(tracker.core).then(
      (read) => {
        tracker.timing = false;
        if (read.seconds === false || current !== tracker || tracker.timer !== void 0) return;
        tracker.timer = setTimeout(() => {
          tracker.timer = void 0;
          void check(tracker);
        }, read.seconds * 1e3);
      },
      () => {
        tracker.timing = false;
      }
    );
  }
  function check(tracker = current) {
    if (tracker === void 0) return Promise.resolve(false);
    const run = tracker.queue.then(() => checkNow(tracker));
    tracker.queue = run.catch(() => void 0);
    return run;
  }
  async function checkNow(tracker) {
    clearTimeout(tracker.timer);
    tracker.timer = void 0;
    let read;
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
    if (text === tracker.written && await holds(tracker)) return true;
    return write(tracker, board, text);
  }
  async function holds(tracker) {
    try {
      return await drafts().has(tracker.id);
    } catch {
      return false;
    }
  }
  async function write(tracker, board, text) {
    const draft = { id: tracker.id, app: app(), record: record(), name: board.name, board: text, written: now().toISOString() };
    let failed;
    try {
      await drafts().put(draft);
      tracker.written = text;
    } catch (error) {
      failed = unwritten(error);
      logDraftFailure(tracker.core, "The plugin did not write the board's draft.", error, tracker.id);
    }
    if (current === tracker) {
      status = failed === void 0 ? { kind: "drafted" } : { kind: "failed", why: failed };
      emit();
    }
    return failed === void 0;
  }
  function unwritten(error) {
    if (factory() === void 0) return NO_STORAGE;
    if (error instanceof DOMException && error.name === "QuotaExceededError") return "The browser's storage for this site is full.";
    return "The browser did not write the board's draft.";
  }
  async function clear(tracker) {
    if (current === tracker && status !== void 0) {
      status = void 0;
      emit();
    }
    if (tracker.written === void 0) return false;
    try {
      await drafts().remove(tracker.id);
      tracker.written = void 0;
    } catch (error) {
      logDraftFailure(tracker.core, "The plugin did not delete the board's draft.", error, tracker.id);
    }
    return false;
  }
  async function beforeOpening() {
    const tracker = current;
    if (tracker === void 0) return;
    let timer;
    const late = new Promise((resolve) => {
      timer = setTimeout(() => {
        resolve("late");
      }, WAIT);
    });
    const outcome = await Promise.race([check(tracker), late]);
    clearTimeout(timer);
    if (outcome !== "late") return;
    const seconds = String(WAIT / 1e3);
    tracker.core.log("blockr.storage").warn(`The browser did not write the board's draft within ${seconds} seconds, so the plugin opens the next board without it.`);
    if (current === tracker) {
      status = { kind: "failed", why: `The browser did not write the draft of the previous board within ${seconds} seconds.` };
      emit();
    }
  }
  function saved(board, text) {
    const tracker = current;
    if (tracker === void 0) return;
    tracker.kept = { board, text };
    tracker.clean = tracker.core.store.board() === board;
    void check(tracker);
  }
  async function refresh(options2 = {}) {
    const tracker = current;
    if (tracker === void 0 || !active()) return false;
    const call = ++reads;
    let found;
    try {
      const [listed, locked] = await Promise.all([drafts().list(app()), lockedDrafts(locks())]);
      found = listed.filter((draft) => draft.id !== current?.id && locked?.has(draft.id) !== true);
    } catch (error) {
      logDraftFailure(tracker.core, "The plugin did not read the drafts.", error);
      if (call === reads) {
        const message = factory() === void 0 ? NO_STORAGE : "The browser did not read the drafts, so the drafts button may be out of date.";
        if (options2.asked === true || warned !== message) notify({ severity: "warning", code: "drafts_read_failed", message });
        warned = message;
      }
      return false;
    }
    if (call !== reads) return true;
    waiting = found;
    warned = void 0;
    notify();
    emit();
    return true;
  }
  async function expire(tracker, read) {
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
    status: () => active() ? status : void 0,
    waiting: () => active() ? waiting : [],
    refresh,
    read: (id) => drafts().get(id),
    async discard(id) {
      await drafts().remove(id);
      await refresh();
    }
  };
}
function logDraftFailure(core, what, error, id) {
  core.log("blockr.storage").error(new Error(what, { cause: error }), id === void 0 ? {} : { "blockr.draft.id": id });
}
async function readSettings(core) {
  const [drafts, ttl] = await Promise.all([core.blockrOption("storage_drafts"), core.blockrOption("storage_draft_ttl")]);
  return { seconds: draftSeconds(drafts), ttl: draftTtl(ttl) };
}
function draftSeconds(sent) {
  if (sent === void 0) return SECONDS;
  const value = typeof sent === "string" ? asLogical(sent) ?? asNumber(sent) : sent;
  if (value === true) return SECONDS;
  if (value === false) return false;
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  throw new RangeError(`The blockr option storage_drafts is ${JSON.stringify(sent)}, where it takes TRUE, FALSE or a number of seconds of 0 or more.`);
}
function draftTtl(sent) {
  if (sent === void 0) return TTL;
  const value = typeof sent === "string" ? asNumber(sent) : sent;
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  throw new RangeError(`The blockr option storage_draft_ttl is ${JSON.stringify(sent)}, where it takes a number of days above 0.`);
}

// srcts/plugin/url.ts
var RECORD_PARAMS = [
  ["id", "key"],
  ["user", "owner"],
  ["version", "version"]
];
function namedRecord(href) {
  const params = new URL(href).searchParams;
  const key = given(params.get("id"));
  if (key === void 0) return void 0;
  const owner = given(params.get("user"));
  const version = given(params.get("version"));
  return { key, ...owner === void 0 ? {} : { owner }, ...version === void 0 ? {} : { version } };
}
function withRecord(href, record) {
  const url = new URL(href);
  const wanted = (member) => record?.[member];
  if (RECORD_PARAMS.every(([name, member]) => given(url.searchParams.get(name)) === wanted(member))) return href;
  for (const [name, member] of RECORD_PARAMS) {
    const value = wanted(member);
    if (value === void 0) url.searchParams.delete(name);
    else url.searchParams.set(name, value);
  }
  return url.href;
}
function withoutRecord(href) {
  return withRecord(href, void 0);
}
function given(value) {
  return value === null || value === "" ? void 0 : value;
}

// srcts/plugin/plugin.ts
var NO_CHANGES = { severity: "message", code: "no_changes", message: "No changes to save" };
function recordStorage(options = {}) {
  const makeClient = options.client ?? createStorageClient;
  const choose = options.chooseKey ?? ((choice, signal2) => chooseKey(choice, signal2));
  const show = options.showDrafts ?? ((choice, signal2) => showDrafts(choice, signal2));
  const page = () => options.window ?? window;
  const now = options.now ?? (() => /* @__PURE__ */ new Date());
  let core;
  let plugin;
  let signal;
  let boards = 0;
  let opening = false;
  let restoring = false;
  let asked;
  let askedFor = 0;
  let backend;
  let client;
  let capabilities;
  let user;
  let reached = false;
  let reaching;
  let records;
  let listings = 0;
  let versions;
  let versionings = 0;
  let open;
  let picked = false;
  let last;
  let busy;
  let choosing = false;
  let draftsDialogOpen = false;
  const listeners = /* @__PURE__ */ new Set();
  let ticker;
  const held = /* @__PURE__ */ new Map();
  function emit() {
    for (const listener of [...listeners]) listener();
  }
  function listen(listener) {
    listeners.add(listener);
    ticker ??= setInterval(emit, 6e4);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && ticker !== void 0) {
        clearInterval(ticker);
        ticker = void 0;
      }
    };
  }
  const drafts = drafting({
    page,
    now,
    record: () => open ?? null,
    emit,
    notify: (why) => {
      notice("drafts", why);
    }
  });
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
      at.log("blockr.storage").warn(`The request backend failed, so the plugin reaches no backend until the next board opens: ${errorMessage3(error)}`);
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
    reaching = reach(client);
  }
  function reach(made) {
    return Promise.allSettled([made.capabilities(), made.user()]).then(([capable, who]) => {
      if (capable.status === "fulfilled" && capable.value.api !== API_VERSION) {
        return refuse("capabilities", { severity: "error", code: "api_mismatch", message: otherApi(capable.value.api) });
      }
      if (who.status === "rejected" && unauthorized(who.reason)) {
        return refuse("user", failure2(who.reason));
      }
      reached = true;
      capabilities = capable.status === "fulfilled" ? capable.value : void 0;
      notice("capabilities", capable.status === "rejected" ? failure2(capable.reason) : void 0);
      if (who.status === "fulfilled") user = who.value;
      notice("user", who.status === "rejected" ? failure2(who.reason) : void 0);
      emit();
      listRecords(made);
      return void 0;
    });
  }
  function refuse(doing, why) {
    client = void 0;
    asked = void 0;
    notice(doing, why);
    return why;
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
  function hold(record, kept, chosen = false) {
    if (open?.owner !== record.owner || open.key !== record.key) {
      versions = void 0;
      versionings += 1;
    }
    open = record;
    picked = chosen;
    last = kept;
    follow();
  }
  function drop() {
    const held2 = open !== void 0;
    open = void 0;
    picked = false;
    last = void 0;
    versions = void 0;
    versionings += 1;
    follow();
    if (held2) emit();
  }
  function follow() {
    if (core === void 0 || core.lock.load) return;
    const win = page();
    const named = open === void 0 ? void 0 : {
      key: open.key,
      ...open.owner === user?.owner ? {} : { owner: open.owner },
      ...picked ? { version: open.version } : {}
    };
    const href = withRecord(win.location.href, named);
    if (href !== win.location.href) win.history.replaceState(win.history.state, "", href);
  }
  function writable(record) {
    return records?.find((listed) => listed.owner === record.owner && listed.key === record.key)?.writable !== false;
  }
  function labelOf(record) {
    return recordLabel(record, user?.owner);
  }
  async function save() {
    const at = core;
    const made = client;
    const record = open;
    if (at === void 0 || made === void 0 || !reached || capabilities?.saving === false || busy !== void 0 || choosing) return;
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
      if (started === boards) {
        hold({ ...record, version: reply.version, saved: reply.saved }, { board, text });
        drafts.saved(board, text);
      }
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
    if (made === void 0 || record === void 0 || capabilities?.saving === false || busy !== void 0 || choosing) return;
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
      if (started === boards) {
        hold(record, { board, text });
        drafts.saved(board, text);
      }
      notice("save", saved(record));
    } catch (error) {
      return errorMessage3(error);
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
    if (at === void 0 || made === void 0 || busy !== void 0 || choosing) return;
    busy = "opening";
    emit();
    try {
      notice("open");
      let reply;
      try {
        reply = await made.readVersion({ owner, key, ...version === void 0 ? {} : { version } });
      } catch (error) {
        notice("open", { severity: "error", code: "board_open_failed", message: errorMessage3(error) });
        return;
      }
      if (!await openBoard(at, reply.board)) return;
      const opened = current();
      hold({ owner, key, version: reply.version, saved: reply.saved }, { board: opened.store.board(), text: opened.store.save() }, version !== void 0);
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
  async function openBoard(at, text, restored = false) {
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
  async function openDraftsDialog() {
    if (signal === void 0 || draftsDialogOpen) return;
    const closes = signal;
    draftsDialogOpen = true;
    try {
      if (!await drafts.refresh({ asked: true }) || drafts.waiting().length === 0 || closes.aborted) return;
      await show(
        {
          rows: () => drafts.waiting().map((draft) => ({
            id: draft.id,
            label: draftLabel(draft),
            ago: ago(draft.written, now())
          })),
          busy: () => busy !== void 0 || choosing,
          subscribe: listen,
          restore: (id) => {
            void restore(id);
          },
          discard: (id) => {
            void discard(id);
          }
        },
        closes
      );
    } finally {
      draftsDialogOpen = false;
    }
  }
  function draftLabel(draft) {
    return draft.record === null ? draft.name : labelOf(draft.record);
  }
  function theDraft(id) {
    const draft = drafts.waiting().find((each2) => each2.id === id);
    return draft === void 0 ? "the draft" : `the draft ${draftLabel(draft)}`;
  }
  async function restore(id) {
    const at = core;
    if (at === void 0 || busy !== void 0 || choosing) return;
    busy = "opening";
    emit();
    try {
      notice("open");
      let draft;
      try {
        draft = await drafts.read(id);
      } catch (error) {
        const message = `The browser did not read ${theDraft(id)}, so the board on the page stays as it was.`;
        logDraftFailure(at, message, error, id);
        notice("open", { severity: "error", code: "board_open_failed", message });
        return;
      }
      if (draft === void 0) {
        notice("open", { severity: "error", code: "board_open_failed", message: "The draft no longer exists, since another page restored or discarded it." });
        void drafts.refresh();
        return;
      }
      if (!await openBoard(at, draft.board, true)) return;
      if (draft.record === null) {
        drop();
      } else {
        hold(draft.record, void 0);
        listVersions();
      }
      if (await drafts.check()) await discard(draft.id);
    } finally {
      busy = void 0;
      emit();
    }
  }
  async function discard(id) {
    const at = core;
    if (at === void 0) return;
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
  function newTab() {
    const win = page();
    win.open(withoutRecord(win.location.href), "_blank", "noopener");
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
  async function loadNamed(named) {
    await asked;
    const refused = await reaching;
    const made = client;
    if (made === void 0) throw new Error(refused?.message ?? "The plugin reaches no backend.");
    const owner = named.owner ?? user?.owner;
    if (owner === void 0) throw new Error("The backend did not say who the user is.");
    const reply = await made.readVersion({ owner, key: named.key, ...named.version === void 0 ? {} : { version: named.version } });
    const record = { owner, key: named.key, version: reply.version, saved: reply.saved };
    return {
      text: reply.board,
      loaded(opened) {
        if (!opened) return;
        open = record;
        picked = named.version !== void 0;
        emit();
      }
    };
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
    drafts: openDraftsDialog
  };
  return {
    storage: {
      controls: ({ core: at }) => controlsOf(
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
          now: now()
        },
        actions
      ),
      subscribe: listen,
      load({ core: at, plugin: id }) {
        core = at;
        plugin = id;
        ask(at, id, boards + 1);
        const named = namedRecord(page().location.href);
        return named === void 0 ? Promise.resolve(void 0) : loadNamed(named);
      }
    },
    start({ core: at, plugin: id, signal: aborts }) {
      core = at;
      plugin = id;
      signal = aborts;
      boards += 1;
      if (boards === 1) {
        if (open !== void 0) {
          hold(open, { board: at.store.board(), text: at.store.save() }, picked);
          listVersions();
        }
      } else if (!opening) {
        drop();
      }
      drafts.start(at, aborts, restoring);
      ask(at, id, boards);
      return void 0;
    }
  };
}
function failure2(error) {
  return { severity: "error", code: error instanceof StorageError ? error.code : "failed", message: errorMessage3(error) };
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
