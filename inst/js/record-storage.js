// srcts/plugin/plugin.ts
import { asError, download, errorMessage as errorMessage5 } from "@blockr/core/util";

// srcts/chooser/chooser.tsx
import { useEffect, useRef, useState } from "react";
import { Button as Button2, Dialog as Dialog2, Form, Heading as Heading2, Modal as Modal2, Text, TextField } from "@blockr/ui";

// srcts/overlay/overlay.tsx
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
function openOverlay(render, aborted, signal, doc = document) {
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

// srcts/overlay/dialog.tsx
import { Button, Dialog, Heading, Modal } from "@blockr/ui";
import { jsx, jsxs } from "react/jsx-runtime";
function StorageDialog({ title, wide = false, onClose, children }) {
  return /* @__PURE__ */ jsx(
    Modal,
    {
      isOpen: true,
      isDismissable: true,
      style: wide ? WIDE : void 0,
      onOpenChange: (isOpen) => {
        if (!isOpen) onClose();
      },
      children: /* @__PURE__ */ jsxs(Dialog, { children: [
        /* @__PURE__ */ jsx(Heading, { slot: "title", style: HEAD, children: title }),
        children,
        /* @__PURE__ */ jsx("div", { style: FOOT, children: /* @__PURE__ */ jsx(Button, { variant: "secondary", onPress: onClose, children: "Close" }) })
      ] })
    }
  );
}
var TITLE = { margin: 0, fontSize: "var(--bk-text-lg)", fontWeight: 600 };
var TABLE_BOX = { display: "flex", flexDirection: "column", maxHeight: "min(60vh, 28rem)", marginTop: "0.75rem" };
var TABLE_HEADER = { backgroundColor: "var(--bk-color-popover)" };
var HEAD = { ...TITLE, margin: "0 0 0.75rem" };
var WIDE = { maxWidth: "calc(var(--bk-spacing) * 192)" };
var FOOT = { display: "flex", justifyContent: "flex-end", marginTop: "0.75rem" };

// srcts/chooser/chooser.tsx
import { jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
function chooseKey(choice, signal, doc = document) {
  return openOverlay((close) => /* @__PURE__ */ jsx2(KeyChooser, { choice, onClose: close }), false, signal, doc);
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
  return /* @__PURE__ */ jsx2(
    Modal2,
    {
      isOpen: true,
      onOpenChange: (isOpen) => {
        if (!isOpen) onClose(false);
      },
      children: /* @__PURE__ */ jsx2(Dialog2, { children: /* @__PURE__ */ jsxs2(
        Form,
        {
          validationBehavior: "aria",
          onSubmit: (event) => {
            event.preventDefault();
            void save();
          },
          children: [
            /* @__PURE__ */ jsx2(Heading2, { slot: "title", style: TITLE, children: "Choose a workflow ID" }),
            choice.note === void 0 ? null : /* @__PURE__ */ jsx2(Text, { elementType: "p", children: choice.note }),
            /* @__PURE__ */ jsx2(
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
            /* @__PURE__ */ jsxs2("div", { style: BUTTONS, children: [
              /* @__PURE__ */ jsx2(
                Button2,
                {
                  variant: "secondary",
                  onPress: () => {
                    onClose(false);
                  },
                  children: "Cancel"
                }
              ),
              /* @__PURE__ */ jsx2(Button2, { type: "submit", isDisabled: disabled, children: "Save" })
            ] })
          ]
        }
      ) })
    }
  );
}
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
import { Button as Button3, Cell, Column, Row, Table, TableBody, TableHeader, Text as Text2 } from "@blockr/ui";
import { jsx as jsx3, jsxs as jsxs3 } from "react/jsx-runtime";
function showDrafts(choice, signal, doc = document) {
  return openOverlay(
    (close) => /* @__PURE__ */ jsx3(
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
  const empty2 = rows.length === 0;
  useEffect2(() => {
    if (empty2) onClose();
  }, [empty2, onClose]);
  return /* @__PURE__ */ jsxs3(StorageDialog, { title: "Recover drafts", wide: true, onClose, children: [
    /* @__PURE__ */ jsx3(Text2, { elementType: "p", children: "These boards hold changes that were never saved." }),
    /* @__PURE__ */ jsx3("div", { style: TABLE_BOX, children: /* @__PURE__ */ jsxs3(Table, { "aria-label": "Drafts", children: [
      /* @__PURE__ */ jsxs3(TableHeader, { style: TABLE_HEADER, children: [
        /* @__PURE__ */ jsx3(Column, { isRowHeader: true, children: "Name" }),
        /* @__PURE__ */ jsx3(Column, { children: "Last modified" }),
        /* @__PURE__ */ jsx3(Column, { textValue: "Actions", children: "" })
      ] }),
      /* @__PURE__ */ jsx3(TableBody, { items: rows, dependencies: [busy], children: (row) => /* @__PURE__ */ jsxs3(Row, { id: row.id, textValue: row.label, children: [
        /* @__PURE__ */ jsx3(Cell, { children: row.label }),
        /* @__PURE__ */ jsx3(Cell, { children: row.ago }),
        /* @__PURE__ */ jsx3(Cell, { children: /* @__PURE__ */ jsxs3("div", { style: ACTIONS, children: [
          /* @__PURE__ */ jsx3(
            Button3,
            {
              isDisabled: busy,
              onPress: () => {
                onClose();
                choice.restore(row.id);
              },
              children: "Restore"
            }
          ),
          /* @__PURE__ */ jsx3(
            Button3,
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
    ] }) })
  ] });
}
var ACTIONS = { display: "flex", justifyContent: "flex-end", gap: "0.5rem" };

// srcts/drafts/locks.ts
var PREFIX = "blockr-storage-draft:";
function holdLock(locks, id, refused) {
  const none = () => void 0;
  if (locks === void 0) return Promise.resolve(none);
  return new Promise((resolve) => {
    let release = none;
    const held = new Promise((done2) => {
      release = done2;
    });
    locks.request(`${PREFIX}${id}`, { ifAvailable: true }, (lock) => {
      resolve(lock === null ? void 0 : release);
      return lock === null ? void 0 : held;
    }).catch((error) => {
      refused(error);
      resolve(none);
    });
  });
}
async function lockedDrafts(locks) {
  if (locks === void 0) return /* @__PURE__ */ new Set();
  const { held = [] } = await locks.query();
  return new Set(held.flatMap(({ name }) => name?.startsWith(PREFIX) === true ? [name.slice(PREFIX.length)] : []));
}

// srcts/drafts/store.ts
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
    async ids() {
      const db = await database();
      const keys = await done(db, "readonly", (drafts) => drafts.getAllKeys());
      return new Set(keys.filter((key) => typeof key === "string"));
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
      reject(new Error("This page has no IndexedDB, where the plugin keeps drafts."));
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

// srcts/faults/faults.ts
import { errorMessage as errorMessage2 } from "@blockr/core/util";
function logFault(log, error, failed) {
  if (error instanceof StorageError) return;
  log.error(new Error(`${failed}: ${errorMessage2(error)}`, { cause: error }));
}

// srcts/labels/labels.ts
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

// srcts/records/records.tsx
import { useCallback as useCallback2, useEffect as useEffect3, useMemo, useRef as useRef2, useState as useState3, useSyncExternalStore } from "react";
import { TableLoadMoreItem } from "react-aria-components";
import { Button as Button5, Cell as Cell2, Column as Column2, FileTrigger, Icon as Icon2, Row as Row2, SearchField, Table as Table2, TableBody as TableBody2, TableHeader as TableHeader2, useFilter } from "@blockr/ui";
import { ChevronDown, ChevronRight, Upload } from "./vendor-19dac78f.js";

// srcts/records/parts.tsx
import { useCallback, useState as useState2 } from "react";
import { AlertDialog, Button as Button4, Icon, Link, Modal as Modal3, Tooltip, TooltipTrigger } from "@blockr/ui";
import { Download, SquareArrowUpRightExit, Trash } from "./vendor-19dac78f.js";
import { jsx as jsx4, jsxs as jsxs4 } from "react/jsx-runtime";
var PAGE = 10;
function usePages(rows) {
  const [shown2, setShown] = useState2(PAGE);
  const more = useCallback(() => {
    setShown((was) => was + PAGE);
  }, []);
  const reset = useCallback(() => {
    setShown(PAGE);
  }, []);
  return { shown: shown2, more: shown2 < rows ? more : void 0, reset };
}
function Actions({
  what,
  load,
  busy,
  link,
  download: download2,
  remove
}) {
  return /* @__PURE__ */ jsxs4("span", { style: ACTIONS2, children: [
    load === void 0 ? null : /* @__PURE__ */ jsx4(Button4, { variant: "secondary", "aria-label": `Load ${what}`, isDisabled: busy, style: SMALL, onPress: load, children: "Load" }),
    link === void 0 ? null : /* @__PURE__ */ jsx4(Tipped, { tip: "Open in a new tab", children: /* @__PURE__ */ jsx4(Link, { href: link, target: "_blank", rel: "noopener", "aria-label": `Open ${what} in a new tab`, style: ICON_LINK, children: /* @__PURE__ */ jsx4(Icon, { icon: SquareArrowUpRightExit, size: 14 }) }) }),
    /* @__PURE__ */ jsx4(Tipped, { tip: "Download", children: /* @__PURE__ */ jsx4(Button4, { variant: "quiet", "aria-label": `Download ${what}`, style: ICON_BUTTON, onPress: () => void download2(), children: /* @__PURE__ */ jsx4(Icon, { icon: Download, size: 14 }) }) }),
    remove === void 0 ? null : /* @__PURE__ */ jsx4(Tipped, { tip: "Delete", children: /* @__PURE__ */ jsx4(Button4, { variant: "quiet", "aria-label": `Delete ${what}`, style: ICON_BUTTON, onPress: remove, children: /* @__PURE__ */ jsx4(Icon, { icon: Trash, size: 14 }) }) })
  ] });
}
function Tipped({ tip, children }) {
  return /* @__PURE__ */ jsxs4(TooltipTrigger, { children: [
    children,
    /* @__PURE__ */ jsx4(Tooltip, { children: tip })
  ] });
}
function ConfirmDelete({
  deleting,
  user,
  onDelete,
  onClose
}) {
  return /* @__PURE__ */ jsx4(
    Modal3,
    {
      isOpen: deleting !== void 0,
      onOpenChange: (isOpen) => {
        if (!isOpen) onClose();
      },
      children: deleting === void 0 ? null : /* @__PURE__ */ jsx4(
        AlertDialog,
        {
          title: deleteTitle(deleting),
          variant: "destructive",
          actionLabel: "Delete",
          onAction: () => {
            onDelete(deleting);
          },
          children: deleteText(deleting, user)
        }
      )
    }
  );
}
function deleteTitle(deleting) {
  if (deleting.kind === "record") return "Delete workflow";
  if (deleting.kind === "version") return "Delete version";
  return deleting.records.length === 1 ? "Delete workflow" : "Delete workflows";
}
function deleteText(deleting, user) {
  const after = "This cannot be undone.";
  if (deleting.kind === "record") return `Delete the workflow ${recordLabel(deleting.record, user)} and all its versions? ${after}`;
  if (deleting.kind === "version") return `Delete version ${deleting.version} of ${recordLabel(deleting.record, user)}? ${after}`;
  const n = deleting.records.length;
  const these = n === 1 ? "1 workflow and all its versions" : `${String(n)} workflows and all their versions`;
  if (n === deleting.selected) return `Delete ${these}? ${after}`;
  const others = deleting.selected - n;
  const stay = others === 1 ? "The other selected workflow belongs to another user and stays." : `The other ${String(others)} selected workflows belong to other users and stay.`;
  return `Delete ${these}? ${stay} ${after}`;
}
var ACTIONS2 = { display: "inline-flex", alignItems: "center", gap: "0.25rem" };
var SMALL = { paddingBlock: "0.125rem", paddingInline: "0.5rem", fontSize: "0.8125rem" };
var ICON_LINK = { display: "inline-flex", padding: "0.25rem" };
var ICON_BUTTON = { padding: "0.25rem" };

// srcts/records/source.ts
function sameRecord(a, b) {
  return a?.owner === b.owner && a.key === b.key;
}

// srcts/records/records.tsx
import { jsx as jsx5, jsxs as jsxs5 } from "react/jsx-runtime";
function openRecords(source, signal, doc = document) {
  return openOverlay(
    (close) => /* @__PURE__ */ jsx5(
      Records,
      {
        source,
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
function recordId(record) {
  return JSON.stringify([record.owner, record.key]);
}
function versionId(record, version) {
  return JSON.stringify([record.owner, record.key, version]);
}
function Records({ source, onClose }) {
  const state = useSyncExternalStore(source.subscribe, source.state);
  const [query, setQuery] = useState3("");
  const [selected, setSelected] = useState3(/* @__PURE__ */ new Set());
  const [expanded, setExpanded] = useState3(/* @__PURE__ */ new Set());
  const [versions, setVersions] = useState3(/* @__PURE__ */ new Map());
  const asked = useRef2(/* @__PURE__ */ new Set());
  const [deleting, setDeleting] = useState3(void 0);
  const [uploading, setUploading] = useState3(false);
  const { records, user, open } = state;
  const { contains } = useFilter({ sensitivity: "base" });
  const matches = useMemo(() => {
    const all = records ?? [];
    const q = query.trim();
    if (q === "") return all;
    return all.filter((record) => record.name !== void 0 && contains(record.name, q) || contains(record.key, q) || contains(record.owner, q));
  }, [records, query, contains]);
  const pages = usePages(matches.length);
  const rows = matches.slice(0, pages.shown);
  const owned = (record) => record.owner === user;
  const saves = state.saving;
  const ask = useCallback2(
    (record) => {
      const id = recordId(record);
      asked.current.add(id);
      source.recordVersions(record).then(
        (got) => {
          setVersions((was) => new Map(was).set(id, got));
        },
        () => {
          setVersions((was) => new Map(was).set(id, "failed"));
        }
      );
    },
    [source]
  );
  useEffect3(() => {
    for (const record of records ?? []) {
      const id = recordId(record);
      if (expanded.has(id) && !asked.current.has(id)) ask(record);
    }
  }, [records, expanded, ask]);
  const chosen = selected === "all" ? matches : matches.filter((record) => selected.has(recordId(record)));
  const lines = rows.flatMap((record) => {
    const id = recordId(record);
    const line = { kind: "record", id, record };
    if (!state.versioning || !expanded.has(id)) return [line];
    const got = versions.get(id);
    if (got === void 0) return [line, { kind: "note", id: `${id}\u2026`, text: "Listing the versions\u2026" }];
    if (got === "failed") return [line, { kind: "note", id: `${id}\u2026`, text: "The versions did not load." }];
    return [line, ...got.map((version, i) => ({ kind: "version", id: versionId(record, version.version), record, version, latest: i === 0 }))];
  });
  function changeSearch(value) {
    setQuery(value);
    pages.reset();
    setSelected(/* @__PURE__ */ new Set());
  }
  function changeSelection(keys) {
    if (keys !== "all" && keys.size > 0 && selected === "all") {
      const unchecked = new Set(rows.map(recordId).filter((id) => !keys.has(id)));
      setSelected(new Set(matches.map(recordId).filter((id) => !unchecked.has(id))));
      return;
    }
    setSelected(keys);
  }
  function toggle(record) {
    const id = recordId(record);
    setExpanded((was) => {
      const next = new Set(was);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function load(record, version) {
    onClose();
    source.load(record, version);
  }
  async function remove(confirmed) {
    if (confirmed.kind === "version") {
      if (await source.deleteVersion(confirmed.record, confirmed.version)) ask(confirmed.record);
      return;
    }
    const gone = confirmed.kind === "record" ? [confirmed.record] : confirmed.records;
    await source.deleteRecords(gone);
    const ids = new Set(gone.map(recordId));
    setSelected((was) => was === "all" ? was : new Set([...was].filter((id) => !ids.has(String(id)))));
  }
  async function upload(files) {
    setUploading(true);
    try {
      await source.upload(files);
    } finally {
      setUploading(false);
    }
  }
  const deletable = chosen.filter(owned);
  return /* @__PURE__ */ jsxs5(StorageDialog, { title: "All workflows", wide: true, onClose, children: [
    /* @__PURE__ */ jsxs5("div", { style: BAR, children: [
      /* @__PURE__ */ jsx5(SearchField, { "aria-label": "Search workflows", placeholder: "Search workflows", value: query, onChange: changeSearch, style: GROW }),
      saves ? /* @__PURE__ */ jsx5(
        FileTrigger,
        {
          allowsMultiple: true,
          acceptedFileTypes: [".json", "application/json"],
          onSelect: (files) => {
            if (files !== null && files.length > 0) void upload(Array.from(files));
          },
          children: /* @__PURE__ */ jsxs5(Button5, { variant: "secondary", isDisabled: uploading, children: [
            /* @__PURE__ */ jsx5(Icon2, { icon: Upload, size: 14 }),
            " Upload"
          ] })
        }
      ) : null
    ] }),
    chosen.length === 0 ? null : /* @__PURE__ */ jsxs5("div", { style: BAR, role: "group", "aria-label": "Selected workflows", children: [
      /* @__PURE__ */ jsx5("span", { style: GROW, children: chosen.length === 1 ? "1 workflow selected" : `${String(chosen.length)} workflows selected` }),
      /* @__PURE__ */ jsx5(Button5, { variant: "secondary", onPress: () => void source.downloadRecords(chosen), children: "Download" }),
      saves && deletable.length > 0 ? /* @__PURE__ */ jsx5(
        Button5,
        {
          variant: "destructive",
          onPress: () => {
            setDeleting({ kind: "selection", records: deletable, selected: chosen.length });
          },
          children: "Delete"
        }
      ) : null
    ] }),
    /* @__PURE__ */ jsx5("div", { style: TABLE_BOX, children: /* @__PURE__ */ jsxs5(Table2, { "aria-label": "Workflows", selectionMode: "multiple", selectedKeys: selected, onSelectionChange: changeSelection, children: [
      /* @__PURE__ */ jsxs5(TableHeader2, { style: TABLE_HEADER, children: [
        /* @__PURE__ */ jsx5(Column2, { isRowHeader: true, children: "Workflow" }),
        /* @__PURE__ */ jsx5(Column2, { children: "Saved" }),
        /* @__PURE__ */ jsx5(Column2, { "aria-label": "Actions" })
      ] }),
      /* @__PURE__ */ jsxs5(TableBody2, { renderEmptyState: () => empty(state, query), children: [
        lines.map((line) => {
          if (line.kind === "note") {
            return /* @__PURE__ */ jsxs5(Row2, { id: line.id, unselectable: true, children: [
              /* @__PURE__ */ jsx5(Cell2, { children: /* @__PURE__ */ jsx5("span", { style: NESTED, children: line.text }) }),
              /* @__PURE__ */ jsx5(Cell2, {}),
              /* @__PURE__ */ jsx5(Cell2, {})
            ] }, line.id);
          }
          if (line.kind === "record") {
            const { record: record2 } = line;
            const label2 = recordLabel(record2, user);
            const shows = expanded.has(line.id);
            return /* @__PURE__ */ jsxs5(Row2, { id: line.id, textValue: label2, children: [
              /* @__PURE__ */ jsx5(Cell2, { children: /* @__PURE__ */ jsxs5("span", { style: NAME, children: [
                state.versioning ? /* @__PURE__ */ jsx5(
                  Button5,
                  {
                    variant: "quiet",
                    "aria-label": `${shows ? "Hide" : "Show"} the versions of ${label2}`,
                    "aria-expanded": shows,
                    style: ICON_BUTTON,
                    onPress: () => {
                      toggle(record2);
                    },
                    children: /* @__PURE__ */ jsx5(Icon2, { icon: shows ? ChevronDown : ChevronRight, size: 14 })
                  }
                ) : null,
                /* @__PURE__ */ jsxs5("span", { style: LINES, children: [
                  record2.name ?? label2,
                  record2.name === void 0 ? null : /* @__PURE__ */ jsx5("span", { style: KEY, children: label2 })
                ] })
              ] }) }),
              /* @__PURE__ */ jsx5(Cell2, { children: ago(record2.saved, state.now) }),
              /* @__PURE__ */ jsx5(Cell2, { children: /* @__PURE__ */ jsx5(
                Actions,
                {
                  what: label2,
                  load: () => {
                    load(record2);
                  },
                  busy: state.busy,
                  link: source.link(record2),
                  download: () => source.downloadRecords([record2]),
                  remove: saves && owned(record2) ? () => {
                    setDeleting({ kind: "record", record: record2 });
                  } : void 0
                }
              ) })
            ] }, line.id);
          }
          const { record, version, latest } = line;
          const current = sameRecord(open, record) && open?.version === version.version;
          const label = `Version ${version.version}`;
          return /* @__PURE__ */ jsxs5(Row2, { id: line.id, textValue: label, unselectable: true, children: [
            /* @__PURE__ */ jsx5(Cell2, { children: /* @__PURE__ */ jsx5("span", { style: NESTED, children: current ? `${label} (Current)` : label }) }),
            /* @__PURE__ */ jsx5(Cell2, { children: ago(version.saved, state.now) }),
            /* @__PURE__ */ jsx5(Cell2, { children: /* @__PURE__ */ jsx5(
              Actions,
              {
                what: `version ${version.version} of ${recordLabel(record, user)}`,
                load: current ? void 0 : () => {
                  load(record, version.version);
                },
                busy: state.busy,
                link: source.link(record, version.version),
                download: () => source.downloadVersion(record, version.version),
                remove: saves && owned(record) && !current && !latest ? () => {
                  setDeleting({ kind: "version", record, version: version.version });
                } : void 0
              }
            ) })
          ] }, line.id);
        }),
        pages.more === void 0 ? null : /* @__PURE__ */ jsx5(TableLoadMoreItem, { onLoadMore: pages.more, scrollOffset: 0 })
      ] })
    ] }) }),
    /* @__PURE__ */ jsx5(
      ConfirmDelete,
      {
        deleting,
        user,
        onDelete: (confirmed) => {
          void remove(confirmed);
        },
        onClose: () => {
          setDeleting(void 0);
        }
      }
    )
  ] });
}
function empty(state, query) {
  if (state.records === void 0) {
    if (state.listing) return "Listing the workflows\u2026";
    return state.failed === void 0 ? "The workflows could not be listed." : `The workflows could not be listed. ${state.failed}`;
  }
  if (state.records.length === 0) return "No workflows saved yet.";
  return `No workflow matches \u201C${query.trim()}\u201D.`;
}
var BAR = { display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "0.75rem" };
var GROW = { flex: 1 };
var NAME = { display: "inline-flex", alignItems: "center", gap: "0.25rem" };
var LINES = { display: "flex", flexDirection: "column" };
var KEY = { fontSize: "0.75rem", color: "var(--bk-color-muted-foreground)" };
var NESTED = { paddingLeft: "1.75rem" };

// srcts/records/versions.tsx
import { useEffect as useEffect4, useState as useState4, useSyncExternalStore as useSyncExternalStore2 } from "react";
import { TableLoadMoreItem as TableLoadMoreItem2 } from "react-aria-components";
import { Cell as Cell3, Column as Column3, Row as Row3, Table as Table3, TableBody as TableBody3, TableHeader as TableHeader3 } from "@blockr/ui";
import { jsx as jsx6, jsxs as jsxs6 } from "react/jsx-runtime";
function openVersions(source, signal, doc = document) {
  return openOverlay(
    (close) => /* @__PURE__ */ jsx6(
      Versions,
      {
        source,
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
function Versions({ source, onClose }) {
  const state = useSyncExternalStore2(source.subscribe, source.state);
  const [deleting, setDeleting] = useState4(void 0);
  const { open, user } = state;
  const versions = state.versions ?? [];
  const pages = usePages(versions.length);
  useEffect4(() => {
    if (open === void 0) onClose();
  }, [open, onClose]);
  if (open === void 0) return null;
  const label = recordLabel(open, user);
  const deletes = state.saving && open.owner === user;
  const load = (version) => {
    onClose();
    source.load(open, version);
  };
  return /* @__PURE__ */ jsxs6(StorageDialog, { title: `All versions of ${label}`, wide: true, onClose, children: [
    /* @__PURE__ */ jsx6("div", { style: TABLE_BOX, children: /* @__PURE__ */ jsxs6(Table3, { "aria-label": "Versions", children: [
      /* @__PURE__ */ jsxs6(TableHeader3, { style: TABLE_HEADER, children: [
        /* @__PURE__ */ jsx6(Column3, { isRowHeader: true, children: "Version" }),
        /* @__PURE__ */ jsx6(Column3, { children: "Saved" }),
        /* @__PURE__ */ jsx6(Column3, { "aria-label": "Actions" })
      ] }),
      /* @__PURE__ */ jsxs6(TableBody3, { renderEmptyState: () => state.listingVersions ? "Listing the versions\u2026" : "The versions did not load.", children: [
        versions.slice(0, pages.shown).map((version, i) => {
          const current = version.version === open.version;
          const latest = i === 0;
          const text = `Version ${version.version}`;
          return /* @__PURE__ */ jsxs6(Row3, { id: version.version, textValue: text, children: [
            /* @__PURE__ */ jsx6(Cell3, { children: current ? `${text} (Current)` : text }),
            /* @__PURE__ */ jsx6(Cell3, { children: ago(version.saved, state.now) }),
            /* @__PURE__ */ jsx6(Cell3, { children: /* @__PURE__ */ jsx6(
              Actions,
              {
                what: `version ${version.version} of ${label}`,
                load: current ? void 0 : () => {
                  load(version.version);
                },
                busy: state.busy,
                link: source.link(open, version.version),
                download: () => source.downloadVersion(open, version.version),
                remove: deletes && !current && !latest ? () => {
                  setDeleting({ kind: "version", record: open, version: version.version });
                } : void 0
              }
            ) })
          ] }, version.version);
        }),
        pages.more === void 0 ? null : /* @__PURE__ */ jsx6(TableLoadMoreItem2, { onLoadMore: pages.more, scrollOffset: 0 })
      ] })
    ] }) }),
    /* @__PURE__ */ jsx6(
      ConfirmDelete,
      {
        deleting,
        user,
        onDelete: (confirmed) => {
          if (confirmed.kind === "version") void source.deleteVersion(confirmed.record, confirmed.version);
        },
        onClose: () => {
          setDeleting(void 0);
        }
      }
    )
  ] });
}

// srcts/sharing/sharing.tsx
import { useCallback as useCallback3, useEffect as useEffect5, useId, useMemo as useMemo2, useRef as useRef3, useState as useState5 } from "react";
import { RadioGroup as AriaRadioGroup } from "react-aria-components";
import { Button as Button6, ComboBox, ComboBoxItem, GridList, GridListItem, Icon as Icon3, Radio, RadioGroup, Text as Text3 } from "@blockr/ui";
import { errorMessage as errorMessage3 } from "@blockr/core/util";
import { User, Users } from "./vendor-19dac78f.js";
import { Fragment, jsx as jsx7, jsxs as jsxs7 } from "react/jsx-runtime";
function openSharing(sharing, signal, doc = document) {
  return openOverlay(
    (close) => /* @__PURE__ */ jsx7(
      SharingSettings,
      {
        sharing,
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
var CHOICES = [
  { choice: "private", label: "Private", description: "Only you" },
  { choice: "restricted", label: "Restricted", description: "You, and the users and groups that it is shared with" },
  { choice: "logged_in", label: "Logged-in", description: "Everyone who signs in" },
  { choice: "all", label: "Public", description: "Everyone, without signing in" }
];
function choiceOf(held, restricting) {
  if (held.access !== "acl") return held.access;
  return held.shares.length > 0 || restricting ? "restricted" : "private";
}
function kindIcon(group) {
  return /* @__PURE__ */ jsx7("span", { style: KIND, children: group ? /* @__PURE__ */ jsx7(Icon3, { icon: Users, label: "Group" }) : /* @__PURE__ */ jsx7(Icon3, { icon: User }) });
}
function usernameOf({ name, username }) {
  return username === name ? void 0 : username;
}
var PAUSE = 300;
function SharingSettings({ sharing, onClose }) {
  const { owner, key, capabilities, client } = sharing;
  const { held, pending, failure: failure3, change } = useAccess(sharing);
  const [restricting, setRestricting] = useState5(false);
  const search = useSearch(sharing);
  const sharesTitle = useId();
  const shown2 = held === void 0 ? void 0 : choiceOf(held, restricting);
  const shares = held?.shares ?? [];
  const opens = shown2 !== "private";
  const opensToEveryone = shown2 === "logged_in" || shown2 === "all";
  const discovery = capabilities.user_discovery || capabilities.group_discovery;
  const showsShares = capabilities.sharing && held !== void 0 && opens;
  const showsSearch = capabilities.sharing && discovery && (capabilities.visibility ? held !== void 0 && opens : true);
  const listed = useMemo2(() => {
    const every = held?.shares ?? [];
    return opensToEveryone ? every.filter((share) => share.writable) : every;
  }, [held, opensToEveryone]);
  const rows = useMemo2(() => {
    const principals = new Set(listed.map((share) => share.principal));
    return search.found.map((found) => ({ ...found, listed: principals.has(found.principal) }));
  }, [search.found, listed]);
  const choices = capabilities.sharing ? CHOICES : CHOICES.filter(({ choice }) => choice !== (shares.length > 0 ? "private" : "restricted"));
  function pick(value) {
    const choice = CHOICES.find((each2) => each2.choice === value)?.choice;
    if (held === void 0 || choice === void 0 || choice === shown2) return;
    setRestricting(choice === "restricted");
    const access = choice === "private" || choice === "restricted" ? "acl" : choice;
    const removes = choice === "private" ? held.shares : [];
    if (access === held.access && removes.length === 0) return;
    change(async () => {
      if (access !== held.access) await client.setAccess({ owner, key, access });
      for (const share of removes) await unshare(share);
    });
  }
  async function unshare(share) {
    try {
      await client.unshare({ owner, key, principal: share.principal });
    } catch (error) {
      if (error instanceof StorageError && error.code === "not_found") throw new StorageError("not_found", `${share.name} no longer has a share of ${key}.`);
      throw error;
    }
  }
  function add(id) {
    const item = search.take(id);
    if (item === void 0) return;
    change(() => client.share({ owner, key, principal: item.principal, group: item.group, writable: opensToEveryone }));
  }
  return /* @__PURE__ */ jsx7(StorageDialog, { title: `Share ${key}`, onClose, children: /* @__PURE__ */ jsxs7("div", { style: BODY, children: [
    capabilities.visibility && held === void 0 && pending ? /* @__PURE__ */ jsx7(Text3, { elementType: "p", children: "Loading\u2026" }) : null,
    capabilities.visibility && shown2 !== void 0 ? /* @__PURE__ */ jsx7(RadioGroup, { label: "Who can open it", value: shown2, isReadOnly: pending, onChange: pick, children: choices.map(({ choice, label, description }) => /* @__PURE__ */ jsx7(Radio, { value: choice, description, children: label }, choice)) }) : null,
    showsShares ? /* @__PURE__ */ jsxs7("div", { style: SECTION, children: [
      /* @__PURE__ */ jsxs7("div", { style: HEAD2, children: [
        /* @__PURE__ */ jsx7("h3", { id: sharesTitle, style: SUBTITLE, children: opensToEveryone ? "Who can also edit it" : "Shared with" }),
        opensToEveryone || listed.length === 0 ? null : /* @__PURE__ */ jsxs7(Fragment, { children: [
          /* @__PURE__ */ jsxs7("span", { "aria-hidden": true, style: COLUMNS, children: [
            /* @__PURE__ */ jsx7("span", { style: COLUMN, children: "Can view" }),
            /* @__PURE__ */ jsx7("span", { style: COLUMN, children: "Can edit" })
          ] }),
          /* @__PURE__ */ jsx7("span", { style: REMOVE })
        ] })
      ] }),
      /* @__PURE__ */ jsx7(
        GridList,
        {
          "aria-labelledby": sharesTitle,
          keyboardNavigationBehavior: "tab",
          style: SHARES,
          renderEmptyState: () => opensToEveryone ? "Only you can edit it." : "Not shared with anyone.",
          children: listed.map((share) => {
            const username = usernameOf(share);
            return /* @__PURE__ */ jsxs7(GridListItem, { id: share.principal, textValue: share.name, style: ROW, children: [
              /* @__PURE__ */ jsxs7("span", { style: WHO, children: [
                kindIcon(share.group),
                /* @__PURE__ */ jsx7("span", { style: NAME2, children: share.name }),
                username === void 0 ? null : /* @__PURE__ */ jsx7("span", { style: USERNAME, children: username })
              ] }),
              opensToEveryone ? null : /* @__PURE__ */ jsxs7(
                AriaRadioGroup,
                {
                  "aria-label": `What ${share.name} can do`,
                  orientation: "horizontal",
                  style: COLUMNS,
                  value: share.writable ? "edit" : "view",
                  isReadOnly: pending,
                  onChange: (picked) => {
                    change(() => client.share({ owner, key, principal: share.principal, group: share.group, writable: picked === "edit" }));
                  },
                  children: [
                    /* @__PURE__ */ jsx7(Radio, { value: "view", "aria-label": "Can view" }),
                    /* @__PURE__ */ jsx7(Radio, { value: "edit", "aria-label": "Can edit" })
                  ]
                }
              ),
              /* @__PURE__ */ jsx7(
                Button6,
                {
                  variant: "secondary",
                  "aria-label": `Remove ${share.name}`,
                  style: REMOVE,
                  isPending: pending,
                  onPress: () => {
                    if (shown2 === "restricted") setRestricting(true);
                    change(() => unshare(share));
                  },
                  children: "Remove"
                }
              )
            ] }, share.principal);
          })
        }
      )
    ] }) : null,
    showsSearch ? /* @__PURE__ */ jsx7(
      ComboBox,
      {
        label: searchLabel(capabilities, opensToEveryone),
        placeholder: "Type a name",
        items: rows,
        disabledKeys: rows.filter((row) => pending || row.listed).map((row) => row.principal),
        inputValue: search.query,
        onInputChange: search.type,
        value: null,
        onChange: add,
        outdated: search.searching,
        isInvalid: search.failure !== void 0,
        errorMessage: search.failure,
        allowsEmptyCollection: true,
        renderEmptyState: () => search.query.trim() === "" ? "Type the start of a name." : nothingFound(capabilities),
        children: (row) => {
          const username = usernameOf(row);
          return /* @__PURE__ */ jsxs7(ComboBoxItem, { id: row.principal, textValue: row.name, children: [
            /* @__PURE__ */ jsxs7(Text3, { slot: "label", style: LABEL, children: [
              kindIcon(row.group),
              row.name
            ] }),
            username === void 0 && !row.listed ? null : /* @__PURE__ */ jsxs7(Text3, { slot: "description", style: DETAILS, children: [
              username === void 0 ? null : /* @__PURE__ */ jsx7("span", { style: CUT, children: username }),
              " ",
              row.listed ? /* @__PURE__ */ jsx7("span", { style: STATUS2, children: opensToEveryone ? "Can already edit" : "Already shared" }) : null
            ] })
          ] });
        }
      }
    ) : null,
    failure3 === void 0 ? null : /* @__PURE__ */ jsx7(Text3, { elementType: "p", role: "alert", style: FAILURE, children: failure3 })
  ] }) });
}
function useAccess({ owner, key, capabilities, client, log, onFailureAfterClose }) {
  const reads = capabilities.visibility;
  const [held, setHeld] = useState5(void 0);
  const [pending, setPending] = useState5(reads);
  const [failure3, setFailure] = useState5(void 0);
  const live = useRef3(true);
  const settle = useCallback3(
    async (what) => {
      let changeFailure;
      if (what !== void 0) {
        try {
          await what();
        } catch (error) {
          logFault(log, error, `The sharing settings could not change who can open ${key}`);
          changeFailure = { error };
        }
      }
      if (!reads) return { changeFailure };
      try {
        return { reply: await client.access({ owner, key }), changeFailure };
      } catch (error) {
        logFault(log, error, `The sharing settings could not read who can open ${key}`);
        return { changeFailure, readFailure: { error } };
      }
    },
    [owner, key, reads, client, log]
  );
  const show = useCallback3(
    (settled) => {
      void settled.then(({ reply, changeFailure, readFailure }) => {
        if (!live.current) {
          if (changeFailure !== void 0) onFailureAfterClose(changeFailure.error);
          return;
        }
        setHeld(reply);
        setFailure(failureMessage(key, changeFailure, readFailure));
        setPending(false);
      });
    },
    [key, onFailureAfterClose]
  );
  useEffect5(() => {
    live.current = true;
    if (reads) show(settle());
    return () => {
      live.current = false;
    };
  }, [reads, settle, show]);
  const change = useCallback3(
    (what) => {
      setPending(true);
      setFailure(void 0);
      show(settle(what));
    },
    [settle, show]
  );
  return { held, pending, failure: failure3, change };
}
function failureMessage(key, changeFailure, readFailure) {
  const said = [
    ...changeFailure === void 0 ? [] : [errorMessage3(changeFailure.error)],
    ...readFailure === void 0 ? [] : [`The settings could not read who can open ${key}. ${errorMessage3(readFailure.error)}`]
  ];
  return said.length === 0 ? void 0 : said.join(" ");
}
function useSearch({ key, capabilities, client, log }) {
  const [query, setQuery] = useState5("");
  const [found, setFound] = useState5([]);
  const [searching, setSearching] = useState5(false);
  const [failure3, setFailure] = useState5(void 0);
  const searches = useRef3(0);
  const timer = useRef3(void 0);
  const { user_discovery: users, group_discovery: groups } = capabilities;
  useEffect5(
    () => () => {
      searches.current += 1;
      clearTimeout(timer.current);
    },
    []
  );
  const find = useCallback3(
    async (start) => {
      const [foundUsers, foundGroups] = await Promise.all([users ? client.findUsers({ query: start }) : void 0, groups ? client.findGroups({ query: start }) : void 0]);
      return [...(foundUsers?.users ?? []).map((user) => ({ ...user, group: false })), ...(foundGroups?.groups ?? []).map((group) => ({ ...group, group: true }))];
    },
    [users, groups, client]
  );
  const type = useCallback3(
    (text) => {
      setQuery(text);
      setFailure(void 0);
      clearTimeout(timer.current);
      const call = ++searches.current;
      const start = text.trim();
      if (start === "") {
        setFound([]);
        setSearching(false);
        return;
      }
      setSearching(true);
      timer.current = setTimeout(() => {
        find(start).then(
          (rows) => {
            if (call !== searches.current) return;
            setFound(rows);
            setSearching(false);
          },
          (error) => {
            logFault(log, error, `The sharing settings of ${key} could not search users and groups`);
            if (call !== searches.current) return;
            setFound([]);
            setSearching(false);
            setFailure(errorMessage3(error));
          }
        );
      }, PAUSE);
    },
    [find, key, log]
  );
  const take = useCallback3(
    (id) => {
      const item = found.find((each2) => each2.principal === id);
      if (item === void 0) return void 0;
      searches.current += 1;
      clearTimeout(timer.current);
      setQuery("");
      setFound([]);
      setSearching(false);
      return item;
    },
    [found]
  );
  return { query, found, searching, failure: failure3, type, take };
}
function searchLabel({ user_discovery: users, group_discovery: groups }, edits) {
  let whom = "a group";
  if (users) whom = groups ? "a user or group" : "a user";
  return edits ? `Let ${whom} edit it` : `Share with ${whom}`;
}
function nothingFound({ user_discovery: users, group_discovery: groups }) {
  if (users && groups) return "No users or groups found.";
  return users ? "No users found." : "No groups found.";
}
var BODY = { display: "flex", flexDirection: "column", gap: "1rem" };
var SECTION = { display: "flex", flexDirection: "column", gap: "0.5rem" };
var SUBTITLE = { flex: 1, margin: 0, fontSize: "0.875rem", fontWeight: 500 };
var FAILURE = { margin: 0, fontSize: "0.875rem", color: "var(--bk-color-destructive-text)" };
var GAP = "0.5rem";
var HEAD2 = { display: "flex", alignItems: "baseline", gap: GAP, paddingRight: GAP };
var ROW = { gap: GAP, paddingRight: GAP };
var SHARES = { gridTemplateColumns: "minmax(0, 1fr)" };
var COLUMNS = { display: "grid", gridTemplateColumns: "repeat(2, 4rem)", justifyItems: "center", flexShrink: 0 };
var COLUMN = { fontSize: "0.75rem", color: "var(--bk-color-muted-foreground)" };
var REMOVE = { width: "4.75rem", flexShrink: 0, justifyContent: "center" };
var WHO = { flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: "0.5rem" };
var KIND = { display: "flex", flexShrink: 0, color: "var(--bk-color-muted-foreground)" };
var NAME2 = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
var USERNAME = { ...NAME2, flexShrink: 100, color: "var(--bk-color-muted-foreground)" };
var LABEL = { display: "flex", alignItems: "center", gap: "0.5rem" };
var DETAILS = { display: "flex", alignItems: "baseline", gap: "0.5rem" };
var CUT = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" };
var STATUS2 = { marginLeft: "auto", flexShrink: 0, fontSize: "0.75rem" };

// srcts/zip/zip.ts
import { strToU8, zipSync } from "./vendor-19dac78f.js";
function zip(entries) {
  const files = Object.fromEntries(
    entries.map((entry) => {
      const year = entry.modified.getFullYear();
      const time = year >= 1980 && year <= 2099 ? { mtime: entry.modified } : {};
      return [entry.name, [strToU8(entry.text), time]];
    })
  );
  return new Blob([zipSync(files)], { type: "application/zip" });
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

// srcts/plugin/controls.ts
var RECORDS = 10;
var VERSIONS = 3;
function controlsOf(view, actions) {
  const menu = view.lock ? [] : [workflows(view, actions)];
  const drafts = draftsOf(view, actions);
  const avatar = avatarOf(view);
  return [
    ...menu,
    ...drafts === void 0 ? [] : [drafts],
    saveStatus(view),
    saveMenu(view, actions),
    ...avatar === void 0 ? [] : [avatar]
  ];
}
function workflows(view, actions) {
  const { open } = view;
  const opens = view.busy !== void 0;
  const others = (view.records ?? []).filter((record) => !sameRecord(open, record));
  const records = others.slice(0, RECORDS).map(
    (record, i) => ({
      kind: "button",
      id: `open-${String(i + 1)}`,
      label: record.name ?? recordLabel(record, view.user?.owner),
      tooltip: recordTooltip(record, savedAgo(record.saved, view.now), view),
      disabled: opens,
      run: () => actions.open(record.owner, record.key)
    })
  );
  return {
    kind: "menu",
    id: "workflows",
    label: "Open",
    items: [
      ...records,
      { kind: "button", id: "all", label: "All workflows\u2026", run: actions.all },
      { kind: "button", id: "new", label: "New workflow", disabled: opens, run: actions.newBoard },
      { kind: "button", id: "new-tab", label: "New in a new tab", run: actions.newTab }
    ]
  };
}
function recordTooltip(record, saved, view) {
  const label = recordLabel(record, view.user?.owner);
  return saved === void 0 ? label : `${label} \xB7 ${saved}`;
}
function draftsOf(view, actions) {
  if (view.drafts === 0) return void 0;
  const label = view.drafts === 1 ? "1 draft" : `${String(view.drafts)} drafts`;
  return { kind: "button", id: "drafts", label, tooltip: "Unsaved work from an earlier session", run: actions.drafts };
}
function saveStatus(view) {
  const { open } = view;
  const record = open === void 0 ? void 0 : recordTooltip(open, savedAt(open.saved, view.now), view);
  const named = record === void 0 ? {} : { tooltip: record };
  if (view.busy === "saving") return { kind: "status", id: "status", text: "Saving\u2026" };
  if (view.draft?.kind === "drafted") return { kind: "status", id: "status", text: "Saved as draft", ...named };
  if (view.draft?.kind === "failed") return { kind: "status", id: "status", text: "Autosave failed", tooltip: view.draft.why };
  if (!view.saving) {
    const why = "You may open workflows here but not save them.";
    return { kind: "status", id: "status", text: "Read-only", tooltip: record === void 0 ? why : `${record}. ${why}` };
  }
  if (open === void 0) return { kind: "status", id: "status", text: "Not saved" };
  return { kind: "status", id: "status", text: ago(open.saved, view.now), ...named };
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
  if ((view.sharing || view.visibility) && open.owner === view.user?.owner) {
    items.push({ kind: "button", id: "share", label: "Share\u2026", run: actions.share });
  }
  return { kind: "menu", id: "save-menu", label: "Save", items };
}
function versionHistory(open, view, actions) {
  const versions = view.versions ?? [{ version: open.version, saved: open.saved }];
  return {
    kind: "menu",
    id: "versions",
    label: "Version history",
    items: [
      ...versions.slice(0, VERSIONS).map((version, i) => {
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
      }),
      { kind: "button", id: "all-versions", label: "All versions\u2026", run: actions.allVersions }
    ]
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
import { asLogical, asNumber, errorMessage as errorMessage4 } from "@blockr/core/util";
var SECONDS = 5;
var TTL = 7;
var DAY = 864e5;
var WAIT = 2e3;
var NO_STORAGE = "The browser does not let this page store drafts.";
function drafting(options) {
  const { page, now, record, emit, notify } = options;
  let store;
  let settings;
  let known;
  let expired = false;
  let current;
  let previous;
  let waiting = [];
  let reads = 0;
  let warned;
  const factory = () => page().indexedDB;
  const drafts = () => store ??= draftStore(factory());
  const locks = () => page().navigator?.locks;
  const app = () => new URL(page().location.href).pathname;
  const active = () => current !== void 0 && known !== void 0 && known.seconds !== false;
  function settingsOf(core) {
    settings ??= readSettings(core).then(
      (read) => {
        known = read;
        return read;
      },
      (error) => {
        if (!(error instanceof RangeError)) {
          settings = void 0;
          core.log("blockr.storage").error(new Error("The plugin did not read its blockr options, so it does not write drafts.", { cause: error }));
        }
        throw error;
      }
    );
    return settings;
  }
  function start(core, signal, restored) {
    current = void 0;
    warned = void 0;
    const failed = previous;
    previous = void 0;
    if (core.lock.load || known?.seconds === false) return;
    const tracker = {
      core,
      id: void 0,
      release: () => void 0,
      step: void 0,
      timer: void 0,
      timing: false,
      checked: void 0,
      written: void 0,
      status: failed === void 0 ? void 0 : { kind: "failed", why: failed },
      queue: Promise.resolve()
    };
    current = tracker;
    const doc = page().document;
    const visibilityChanged = () => {
      void check(tracker);
      if (doc.visibilityState === "visible") void refresh();
    };
    doc.addEventListener("visibilitychange", visibilityChanged);
    let unsubscribe = () => void 0;
    queueMicrotask(() => {
      if (current !== tracker) return;
      if (!restored) tracker.step = core.store.lastUndoStep();
      unsubscribe = core.store.subscribe((change) => {
        if ("delta" in change) schedule(tracker);
      });
    });
    const stop = () => {
      if (current === tracker) current = void 0;
      clearTimeout(tracker.timer);
      tracker.timer = void 0;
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
      (error) => {
        if (current !== tracker) return;
        stop();
        notify({ severity: "error", code: "blockr_option_invalid", message: errorMessage4(error) });
      }
    );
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
    if (boards.lastUndoStep() === tracker.step) return clear(tracker);
    const board = boards.board();
    if (Object.keys(board.blocks).length === 0) return clear(tracker);
    const text = board === tracker.checked?.board ? tracker.checked.text : boards.save();
    tracker.checked = { board, text };
    if (text === tracker.written && await holds(tracker)) {
      setStatus(tracker, { kind: "drafted" });
      return true;
    }
    return write(tracker, board, text);
  }
  async function holds(tracker) {
    if (tracker.id === void 0) return false;
    try {
      return await drafts().has(tracker.id);
    } catch (error) {
      logDraftFailure(tracker.core, "The plugin did not read whether the browser still holds the board's draft, so it writes the draft again.", error, tracker.id);
      return false;
    }
  }
  function setStatus(tracker, status) {
    const changed = JSON.stringify(tracker.status) !== JSON.stringify(status);
    tracker.status = status;
    if (changed && current === tracker) emit();
  }
  async function write(tracker, board, text) {
    const fields = { app: app(), record: record(), name: board.name, board: text };
    let failed;
    try {
      const id = tracker.id ?? await claim(tracker);
      if (id === void 0) return false;
      await drafts().put({ id, ...fields, written: now().toISOString() });
      tracker.written = text;
    } catch (error) {
      failed = unwritten(error);
      logDraftFailure(tracker.core, "The plugin did not write the board's draft.", error, tracker.id);
    }
    setStatus(tracker, failed === void 0 ? { kind: "drafted" } : { kind: "failed", why: failed });
    return failed === void 0;
  }
  async function claim(tracker) {
    const taken = new Set(await drafts().ids());
    for (; ; ) {
      const id = tracker.core.mintId((minted) => taken.has(minted));
      const release = await holdLock(locks(), id, (error) => {
        logDraftFailure(tracker.core, "The browser did not give the page a lock on its draft, so other pages count the draft as waiting.", error, id);
      });
      if (release === void 0) {
        taken.add(id);
      } else if (current !== tracker) {
        release();
        return void 0;
      } else {
        tracker.id = id;
        tracker.release = release;
        return id;
      }
    }
  }
  function unwritten(error) {
    if (factory() === void 0) return NO_STORAGE;
    if (error instanceof DOMException && error.name === "QuotaExceededError") return "The browser's storage for this site is full.";
    return "The browser did not write the board's draft.";
  }
  async function clear(tracker) {
    setStatus(tracker, void 0);
    if (tracker.written === void 0 || tracker.id === void 0) return false;
    try {
      await drafts().remove(tracker.id);
      tracker.written = void 0;
    } catch (error) {
      logDraftFailure(tracker.core, "The plugin did not delete the board's draft.", error, tracker.id);
    }
    return false;
  }
  async function beforeOpening() {
    previous = void 0;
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
    if (outcome !== "late") {
      if (tracker.status?.kind === "failed") previous = "The browser did not write the draft of the previous board.";
      return;
    }
    const seconds = String(WAIT / 1e3);
    tracker.core.log("blockr.storage").warn(`The browser did not write the board's draft within ${seconds} seconds, so the plugin opens the next board without it.`);
    previous = `The browser did not write the draft of the previous board within ${seconds} seconds.`;
    setStatus(tracker, { kind: "failed", why: `The browser did not write the board's draft within ${seconds} seconds.` });
  }
  function saved(step) {
    const tracker = current;
    if (tracker === void 0) return;
    tracker.step = step;
    void check(tracker);
  }
  async function refresh(options2 = {}) {
    const tracker = current;
    if (tracker === void 0 || !active()) return false;
    const call = ++reads;
    let found;
    try {
      const [listed, locked] = await Promise.all([drafts().list(app()), lockedDrafts(locks())]);
      found = listed.filter((draft) => draft.id !== current?.id && !locked.has(draft.id));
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
    status: () => active() ? current?.status : void 0,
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
  throw new RangeError(`The blockr option storage_drafts is ${shown(sent)}, but it takes TRUE, FALSE or a finite number of seconds of 0 or more.`);
}
function draftTtl(sent) {
  if (sent === void 0) return TTL;
  const value = typeof sent === "string" ? asNumber(sent) : sent;
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  throw new RangeError(`The blockr option storage_draft_ttl is ${shown(sent)}, but it takes a finite number of days above 0.`);
}
function shown(sent) {
  return sent === null ? "NA, NaN or infinite" : JSON.stringify(sent);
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
  const openSettings = options.openSharing ?? ((sharing, signal2) => openSharing(sharing, signal2));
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
  let starting = false;
  let reaching;
  let records;
  let listings = 0;
  let listing = false;
  let failed;
  let versions;
  let versionings = 0;
  let listingVersions = false;
  let open;
  let picked = false;
  let last;
  let busy;
  let choosing = false;
  let browsing = false;
  let shown2;
  const listeners = /* @__PURE__ */ new Set();
  let ticker;
  const held = /* @__PURE__ */ new Map();
  function emit() {
    shown2 = void 0;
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
      notice("drafts", ...why === void 0 ? [] : [why]);
    }
  });
  function notice(what, ...raised) {
    withdraw(what);
    for (const one of raised) raise(what, one);
  }
  function withdraw(what) {
    for (const one of held.get(what) ?? []) one();
    held.delete(what);
  }
  function raise(what, raised) {
    const at = core;
    const id = plugin;
    if (at === void 0 || id === void 0) return;
    held.set(what, [...held.get(what) ?? [], at.notifications.notify(id, raised)]);
  }
  function ask(at, id, board) {
    if (asked !== void 0 || askedFor === board) return;
    askedFor = board;
    starting = true;
    asked = at.request(id, "backend").then(connect, (error) => {
      asked = void 0;
      at.log("blockr.storage").warn(`The request backend failed, so the plugin reaches no backend until the next board opens: ${errorMessage5(error)}`);
      unreached(errorMessage5(error));
    });
    emit();
  }
  function connect(reply) {
    try {
      const named = backendOf(reply);
      client = makeClient(named);
      backend = named;
    } catch (error) {
      core?.log("blockr.storage").error(asError(error));
      unreached(errorMessage5(error));
      return;
    }
    emit();
    reaching = reach(client);
  }
  function unreached(why) {
    starting = false;
    failed = why;
    emit();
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
      starting = false;
      if (capable.status === "fulfilled") {
        capabilities = capable.value;
        notice("capabilities");
      } else {
        capabilities = void 0;
        logFault(current().log("blockr.storage"), capable.reason, "Record storage could not read the backend's capabilities");
        notice("capabilities", failure2(capable.reason));
      }
      if (who.status === "fulfilled") {
        user = who.value;
        notice("user");
      } else {
        logFault(current().log("blockr.storage"), who.reason, "Record storage could not read who the user is");
        notice("user", failure2(who.reason));
      }
      emit();
      listRecords(made);
      return void 0;
    });
  }
  function refuse(doing, why) {
    client = void 0;
    asked = void 0;
    notice(doing, why);
    unreached(why.message);
    return why;
  }
  function listRecords(made) {
    const call = ++listings;
    listing = true;
    emit();
    made.listRecords().then(
      (reply) => {
        if (call !== listings) return;
        listing = false;
        records = reply.records;
        failed = void 0;
        notice("list");
        emit();
      },
      (error) => {
        logFault(current().log("blockr.storage"), error, "Record storage could not list the records");
        if (call !== listings) return;
        listing = false;
        records = void 0;
        failed = errorMessage5(error);
        notice("list", failure2(error));
        emit();
      }
    );
  }
  function listVersions() {
    const record = open;
    if (client === void 0 || record === void 0 || capabilities?.versioning === false) return;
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
      (error) => {
        logFault(current().log("blockr.storage"), error, `Record storage could not list the versions of ${labelOf(record)}`);
        if (call !== versionings) return;
        listingVersions = false;
        notice(heldFor("versions", record.owner, record.key), failure2(error));
        emit();
      }
    );
  }
  function hold(record, kept, chosen = false) {
    if (open?.owner !== record.owner || open.key !== record.key) {
      versions = void 0;
      versionings += 1;
      listingVersions = false;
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
    listingVersions = false;
    follow();
    if (held2) emit();
  }
  function follow() {
    if (core === void 0 || core.lock.load) return;
    const win = page();
    const href = withRecord(win.location.href, open === void 0 ? void 0 : asNamed(open, picked ? open.version : void 0));
    if (href !== win.location.href) win.history.replaceState(win.history.state, "", href);
  }
  function asNamed(record, version) {
    return {
      key: record.key,
      owner: record.owner,
      ...version === void 0 ? {} : { version }
    };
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
    let reply;
    let refused;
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
          notice("save", failure2(error));
        }
      }
      if (reply !== void 0) {
        if (started === boards) {
          hold({ ...record, version: reply.version, saved: reply.saved }, { board, text });
          drafts.saved(step);
        }
        notice("save", saved(record));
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
            (error) => {
              logFault(at.log("blockr.storage"), error, `Record storage could not suggest a key for the name ${JSON.stringify(name)}`);
              return void 0;
            }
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
    const step = at.store.lastUndoStep();
    const text = at.store.save();
    const started = boards;
    busy = "saving";
    emit();
    try {
      let reply;
      try {
        reply = await made.createRecord({ key, name: board.name, board: text });
      } catch (error) {
        logFault(at.log("blockr.storage"), error, `Record storage could not create the record ${key}`);
        return errorMessage5(error);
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
        logFault(at.log("blockr.storage"), error, `Record storage could not open ${labelOf({ owner, key })}`);
        notice("open", { severity: "error", code: "board_open_failed", message: errorMessage5(error) });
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
  function openDraftsDialog() {
    return browse(async (closes) => {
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
    });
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
  function newTab() {
    const win = page();
    win.open(withoutRecord(win.location.href), "_blank", "noopener");
    return Promise.resolve();
  }
  async function downloadOpen() {
    const made = client;
    const record = open;
    if (made === void 0 || record === void 0) return;
    const what = heldFor("download", record.owner, record.key, record.version);
    let reply;
    try {
      reply = await made.readVersion({ owner: record.owner, key: record.key, version: record.version });
    } catch (error) {
      logFault(current().log("blockr.storage"), error, `Record storage could not download version ${record.version} of ${labelOf(record)}`);
      notice(what, failure2(error));
      return;
    }
    notice(what);
    download(reply.board, `${record.key}.json`, page().document);
  }
  async function share() {
    const made = client;
    const record = open;
    const given2 = capabilities;
    const at = core;
    if (made === void 0 || record === void 0 || given2 === void 0 || at === void 0 || signal === void 0 || record.owner !== user?.owner) return;
    notice("share");
    await openSettings(
      {
        owner: record.owner,
        key: record.key,
        capabilities: given2,
        client: made,
        log: at.log("blockr.storage"),
        onFailureAfterClose: (error) => {
          notice("share", failure2(error, `Your change to the sharing settings of ${record.key} failed.`));
        }
      },
      signal
    );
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
  async function browse(opens) {
    if (signal === void 0 || browsing) return;
    browsing = true;
    try {
      await opens(signal);
    } finally {
      browsing = false;
    }
  }
  async function recordVersions(record) {
    const made = client;
    if (made === void 0) throw new Error("The plugin reaches no backend.");
    const what = heldFor("versions", record.owner, record.key);
    try {
      const reply = await made.recordVersions({ owner: record.owner, key: record.key });
      notice(what);
      return reply.versions;
    } catch (error) {
      logFault(current().log("blockr.storage"), error, `Record storage could not list the versions of ${labelOf(record)}`);
      notice(what, failure2(error));
      throw error;
    }
  }
  async function downloadRecords(listed) {
    const made = client;
    if (made === void 0 || listed.length === 0) return;
    const files = [];
    for (const record of listed) {
      const what = heldFor("download", record.owner, record.key);
      let reply;
      try {
        reply = await made.readVersion({ owner: record.owner, key: record.key });
      } catch (error) {
        logFault(current().log("blockr.storage"), error, `Record storage could not download ${labelOf(record)}`);
        notice(what, failure2(error, `The workflow ${labelOf(record)} did not download.`));
        continue;
      }
      notice(what);
      files.push({ key: record.key, name: `${labelOf(record)}.json`, text: reply.board, modified: new Date(reply.saved) });
    }
    const [only2] = files;
    if (listed.length === 1 && only2 !== void 0) {
      download(only2.text, `${only2.key}.json`, page().document);
    } else if (files.length > 0) {
      download(zip(files), "workflows.zip", page().document);
    }
  }
  async function downloadVersion(record, version) {
    const made = client;
    if (made === void 0) return;
    const what = heldFor("download", record.owner, record.key, version);
    let reply;
    try {
      reply = await made.readVersion({ owner: record.owner, key: record.key, version });
    } catch (error) {
      logFault(current().log("blockr.storage"), error, `Record storage could not download version ${version} of ${labelOf(record)}`);
      notice(what, failure2(error, `Version ${version} of ${labelOf(record)} did not download.`));
      return;
    }
    notice(what);
    download(reply.board, `${record.key}_v${version}.json`, page().document);
  }
  async function deleteRecords(listed) {
    const made = client;
    if (made === void 0 || listed.length === 0) return;
    const failures = [];
    const deleted = [];
    for (const record of listed) {
      try {
        await made.deleteRecord({ owner: record.owner, key: record.key });
      } catch (error) {
        logFault(current().log("blockr.storage"), error, `Record storage could not delete ${labelOf(record)}`);
        failures.push([heldFor("delete", record.owner, record.key), failure2(error, `The workflow ${labelOf(record)} was not deleted.`)]);
        continue;
      }
      deleted.push(record);
      if (sameRecord(open, record)) drop();
    }
    const [one] = deleted;
    if (one === void 0) {
      notice("delete");
    } else {
      const said = deleted.length === 1 ? `Deleted workflow ${labelOf(one)}` : `Deleted ${String(deleted.length)} workflows`;
      notice("delete", { severity: "message", code: "deleted", message: said });
    }
    for (const [what] of failures) withdraw(what);
    for (const record of deleted) {
      const what = heldFor("delete", record.owner, record.key);
      for (const was of [...held.keys()]) if (was === what || was.startsWith(`${what} `)) withdraw(was);
    }
    for (const [what, raised] of failures) raise(what, raised);
    listRecords(made);
  }
  async function deleteVersion(record, version) {
    const made = client;
    if (made === void 0) return false;
    const what = heldFor("delete", record.owner, record.key, version);
    try {
      await made.deleteVersion({ owner: record.owner, key: record.key, version });
    } catch (error) {
      logFault(current().log("blockr.storage"), error, `Record storage could not delete version ${version} of ${labelOf(record)}`);
      notice("delete");
      notice(what, failure2(error, `Version ${version} of ${labelOf(record)} was not deleted.`));
      return false;
    }
    notice("delete", { severity: "message", code: "deleted", message: `Deleted version ${version} of ${labelOf(record)}` });
    notice(what);
    if (sameRecord(open, record)) listVersions();
    return true;
  }
  async function upload(files) {
    const made = client;
    if (made === void 0 || files.length === 0) return;
    const failures = [];
    const uploaded = [];
    for (const file of files) {
      const what = heldFor("upload", file.name);
      const skipped = `The file ${file.name} was not uploaded.`;
      let text;
      try {
        text = await file.text();
      } catch (error) {
        failures.push([what, failure2(error, skipped)]);
        continue;
      }
      let name;
      try {
        ({ name } = (await current().store.read(text, { notifier: () => void 0 })).board);
      } catch (error) {
        if (!(error instanceof Error && error.name === "StoreError")) {
          current().log("blockr.storage").error(new Error(`The check of the board in the file ${file.name} failed: ${errorMessage5(error)}`, { cause: error }));
        }
        failures.push([what, { severity: "error", code: "board_open_failed", message: `${skipped} ${errorMessage5(error)}` }]);
        continue;
      }
      let stored;
      try {
        const { key } = await made.suggestKey({ name: file.name.replace(/\.json$/i, "") });
        stored = (await made.createRecord({ key, name, board: text })).key;
      } catch (error) {
        logFault(current().log("blockr.storage"), error, `Record storage could not upload the file ${file.name}`);
        failures.push([what, failure2(error, skipped)]);
        continue;
      }
      uploaded.push({ file: file.name, key: stored });
    }
    const [one] = uploaded;
    if (one === void 0) {
      notice("upload");
    } else {
      const said = uploaded.length === 1 ? `Uploaded ${one.file} as ${one.key}` : `Uploaded ${String(uploaded.length)} workflows`;
      notice("upload", { severity: "message", code: "uploaded", message: said });
    }
    for (const file of files) withdraw(heldFor("upload", file.name));
    for (const [what, raised] of failures) raise(what, raised);
    if (one !== void 0) listRecords(made);
  }
  const dialogs = {
    state: () => shown2 ??= {
      records,
      listing: listing || starting,
      failed,
      user: user?.owner,
      open,
      versions,
      listingVersions,
      busy: busy !== void 0,
      saving: reached && capabilities?.saving !== false,
      versioning: capabilities?.versioning !== false,
      now: now()
    },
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
    upload
  };
  const actions = {
    save,
    saveAs,
    download: downloadOpen,
    open: openRecord,
    newBoard,
    newTab,
    all: () => browse((aborts) => {
      if (reached && client !== void 0) listRecords(client);
      return openRecords(dialogs, aborts, page().document);
    }),
    allVersions: () => browse((aborts) => {
      listVersions();
      return openVersions(dialogs, aborts, page().document);
    }),
    share,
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
          sharing: capabilities?.sharing === true,
          visibility: capabilities?.visibility === true,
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
function failure2(error, said) {
  const message = errorMessage5(error);
  return {
    severity: "error",
    code: error instanceof StorageError ? error.code : "failed",
    message: said === void 0 ? message : `${said} ${message}`
  };
}
function heldFor(doing, ...to) {
  return to.length === 0 ? doing : `${doing} ${to.map((part) => JSON.stringify(part)).join(" ")}`;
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
