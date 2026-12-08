// srcts/plugin/plugin.ts
import { asError, download, errorMessage as errorMessage3 } from "@blockr/core/util";

// srcts/chooser/chooser.tsx
import { useEffect, useRef, useState } from "react";
import { Button, Dialog, Form, Heading, Modal, Text, TextField } from "@blockr/ui";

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
      root.unmount();
      el.remove();
      resolve(value);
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
  return openOverlay((close) => /* @__PURE__ */ jsx(KeyChooser, { choice, onClose: close }), false, signal, doc);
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

// srcts/sharing/sharing.tsx
import { useCallback, useEffect as useEffect2, useId, useMemo, useRef as useRef2, useState as useState2 } from "react";
import { RadioGroup as AriaRadioGroup } from "react-aria-components";
import { Button as Button2, ComboBox, ComboBoxItem, Dialog as Dialog2, GridList, GridListItem, Heading as Heading2, Icon, Modal as Modal2, Radio, RadioGroup, Text as Text2 } from "@blockr/ui";
import { errorMessage as errorMessage2 } from "@blockr/core/util";
import { User, Users } from "./vendor-35c3ed8d.js";
import { Fragment, jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
function openSharing(sharing, signal, doc = document) {
  return openOverlay(
    (close) => /* @__PURE__ */ jsx2(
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
  return /* @__PURE__ */ jsx2("span", { style: KIND, children: group ? /* @__PURE__ */ jsx2(Icon, { icon: Users, label: "Group" }) : /* @__PURE__ */ jsx2(Icon, { icon: User }) });
}
function usernameOf({ name, username }) {
  return username === name ? void 0 : username;
}
var PAUSE = 300;
function SharingSettings({ sharing, onClose }) {
  const { owner, key, capabilities, client } = sharing;
  const { held, pending, failure: failure3, change } = useAccess(sharing);
  const [restricting, setRestricting] = useState2(false);
  const search = useSearch(sharing);
  const sharesTitle = useId();
  const shown = held === void 0 ? void 0 : choiceOf(held, restricting);
  const shares = held?.shares ?? [];
  const opens = shown !== "private";
  const opensToEveryone = shown === "logged_in" || shown === "all";
  const discovery = capabilities.user_discovery || capabilities.group_discovery;
  const showsShares = capabilities.sharing && held !== void 0 && opens;
  const showsSearch = capabilities.sharing && discovery && (capabilities.visibility ? held !== void 0 && opens : true);
  const listed = useMemo(() => {
    const every = held?.shares ?? [];
    return opensToEveryone ? every.filter((share) => share.writable) : every;
  }, [held, opensToEveryone]);
  const rows = useMemo(() => {
    const principals = new Set(listed.map((share) => share.principal));
    return search.found.map((found) => ({ ...found, listed: principals.has(found.principal) }));
  }, [search.found, listed]);
  const choices = capabilities.sharing ? CHOICES : CHOICES.filter(({ choice }) => choice !== (shares.length > 0 ? "private" : "restricted"));
  function pick(value) {
    const choice = CHOICES.find((each) => each.choice === value)?.choice;
    if (held === void 0 || choice === void 0 || choice === shown) return;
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
  return /* @__PURE__ */ jsx2(
    Modal2,
    {
      isOpen: true,
      isDismissable: true,
      onOpenChange: (isOpen) => {
        if (!isOpen) onClose();
      },
      children: /* @__PURE__ */ jsx2(Dialog2, { children: /* @__PURE__ */ jsxs2("div", { style: BODY, children: [
        /* @__PURE__ */ jsxs2(Heading2, { slot: "title", style: TITLE2, children: [
          "Share ",
          key
        ] }),
        capabilities.visibility && held === void 0 && pending ? /* @__PURE__ */ jsx2(Text2, { elementType: "p", children: "Loading\u2026" }) : null,
        capabilities.visibility && shown !== void 0 ? /* @__PURE__ */ jsx2(RadioGroup, { label: "Who can open it", value: shown, isReadOnly: pending, onChange: pick, children: choices.map(({ choice, label, description }) => /* @__PURE__ */ jsx2(Radio, { value: choice, description, children: label }, choice)) }) : null,
        showsShares ? /* @__PURE__ */ jsxs2("div", { style: SECTION, children: [
          /* @__PURE__ */ jsxs2("div", { style: HEAD, children: [
            /* @__PURE__ */ jsx2("h3", { id: sharesTitle, style: SUBTITLE, children: opensToEveryone ? "Who can also edit it" : "Shared with" }),
            opensToEveryone || listed.length === 0 ? null : /* @__PURE__ */ jsxs2(Fragment, { children: [
              /* @__PURE__ */ jsxs2("span", { "aria-hidden": true, style: COLUMNS, children: [
                /* @__PURE__ */ jsx2("span", { style: COLUMN, children: "Can view" }),
                /* @__PURE__ */ jsx2("span", { style: COLUMN, children: "Can edit" })
              ] }),
              /* @__PURE__ */ jsx2("span", { style: REMOVE })
            ] })
          ] }),
          /* @__PURE__ */ jsx2(
            GridList,
            {
              "aria-labelledby": sharesTitle,
              keyboardNavigationBehavior: "tab",
              style: SHARES,
              renderEmptyState: () => opensToEveryone ? "Only you can edit it." : "Not shared with anyone.",
              children: listed.map((share) => {
                const username = usernameOf(share);
                return /* @__PURE__ */ jsxs2(GridListItem, { id: share.principal, textValue: share.name, style: ROW, children: [
                  /* @__PURE__ */ jsxs2("span", { style: WHO, children: [
                    kindIcon(share.group),
                    /* @__PURE__ */ jsx2("span", { style: NAME, children: share.name }),
                    username === void 0 ? null : /* @__PURE__ */ jsx2("span", { style: USERNAME, children: username })
                  ] }),
                  opensToEveryone ? null : /* @__PURE__ */ jsxs2(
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
                        /* @__PURE__ */ jsx2(Radio, { value: "view", "aria-label": "Can view" }),
                        /* @__PURE__ */ jsx2(Radio, { value: "edit", "aria-label": "Can edit" })
                      ]
                    }
                  ),
                  /* @__PURE__ */ jsx2(
                    Button2,
                    {
                      variant: "secondary",
                      "aria-label": `Remove ${share.name}`,
                      style: REMOVE,
                      isPending: pending,
                      onPress: () => {
                        if (shown === "restricted") setRestricting(true);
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
        showsSearch ? /* @__PURE__ */ jsx2(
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
              return /* @__PURE__ */ jsxs2(ComboBoxItem, { id: row.principal, textValue: row.name, children: [
                /* @__PURE__ */ jsxs2(Text2, { slot: "label", style: LABEL, children: [
                  kindIcon(row.group),
                  row.name
                ] }),
                username === void 0 && !row.listed ? null : /* @__PURE__ */ jsxs2(Text2, { slot: "description", style: DETAILS, children: [
                  username === void 0 ? null : /* @__PURE__ */ jsx2("span", { style: CUT, children: username }),
                  " ",
                  row.listed ? /* @__PURE__ */ jsx2("span", { style: STATUS2, children: opensToEveryone ? "Can already edit" : "Already shared" }) : null
                ] })
              ] });
            }
          }
        ) : null,
        failure3 === void 0 ? null : /* @__PURE__ */ jsx2(Text2, { elementType: "p", role: "alert", style: FAILURE, children: failure3 }),
        /* @__PURE__ */ jsx2("div", { style: BUTTONS2, children: /* @__PURE__ */ jsx2(Button2, { variant: "secondary", onPress: onClose, children: "Close" }) })
      ] }) })
    }
  );
}
function useAccess({ owner, key, capabilities, client, log, onFailureAfterClose }) {
  const reads = capabilities.visibility;
  const [held, setHeld] = useState2(void 0);
  const [pending, setPending] = useState2(reads);
  const [failure3, setFailure] = useState2(void 0);
  const live = useRef2(true);
  const settle = useCallback(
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
  const show = useCallback(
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
  useEffect2(() => {
    live.current = true;
    if (reads) show(settle());
    return () => {
      live.current = false;
    };
  }, [reads, settle, show]);
  const change = useCallback(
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
    ...changeFailure === void 0 ? [] : [errorMessage2(changeFailure.error)],
    ...readFailure === void 0 ? [] : [`The settings could not read who can open ${key}. ${errorMessage2(readFailure.error)}`]
  ];
  return said.length === 0 ? void 0 : said.join(" ");
}
function logFault(log, error, failed) {
  if (error instanceof StorageError) return;
  log.error(new Error(`${failed}: ${errorMessage2(error)}`, { cause: error }));
}
function useSearch({ key, capabilities, client, log }) {
  const [query, setQuery] = useState2("");
  const [found, setFound] = useState2([]);
  const [searching, setSearching] = useState2(false);
  const [failure3, setFailure] = useState2(void 0);
  const searches = useRef2(0);
  const timer = useRef2(void 0);
  const { user_discovery: users, group_discovery: groups } = capabilities;
  useEffect2(
    () => () => {
      searches.current += 1;
      clearTimeout(timer.current);
    },
    []
  );
  const find = useCallback(
    async (start) => {
      const [foundUsers, foundGroups] = await Promise.all([users ? client.findUsers({ query: start }) : void 0, groups ? client.findGroups({ query: start }) : void 0]);
      return [...(foundUsers?.users ?? []).map((user) => ({ ...user, group: false })), ...(foundGroups?.groups ?? []).map((group) => ({ ...group, group: true }))];
    },
    [users, groups, client]
  );
  const type = useCallback(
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
            setFailure(errorMessage2(error));
          }
        );
      }, PAUSE);
    },
    [find, key, log]
  );
  const take = useCallback(
    (id) => {
      const item = found.find((each) => each.principal === id);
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
var TITLE2 = { margin: 0, fontSize: "1.125rem", fontWeight: 600 };
var BODY = { display: "flex", flexDirection: "column", gap: "1rem" };
var SECTION = { display: "flex", flexDirection: "column", gap: "0.5rem" };
var SUBTITLE = { flex: 1, margin: 0, fontSize: "0.875rem", fontWeight: 500 };
var FAILURE = { margin: 0, fontSize: "0.875rem", color: "var(--bk-color-destructive-text)" };
var BUTTONS2 = { display: "flex", justifyContent: "flex-end", gap: "0.5rem" };
var GAP = "0.5rem";
var HEAD = { display: "flex", alignItems: "baseline", gap: GAP, paddingRight: GAP };
var ROW = { gap: GAP, paddingRight: GAP };
var SHARES = { gridTemplateColumns: "minmax(0, 1fr)" };
var COLUMNS = { display: "grid", gridTemplateColumns: "repeat(2, 4rem)", justifyItems: "center", flexShrink: 0 };
var COLUMN = { fontSize: "0.75rem", color: "var(--bk-color-muted-foreground)" };
var REMOVE = { width: "4.75rem", flexShrink: 0, justifyContent: "center" };
var WHO = { flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: "0.5rem" };
var KIND = { display: "flex", flexShrink: 0, color: "var(--bk-color-muted-foreground)" };
var NAME = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
var USERNAME = { ...NAME, flexShrink: 100, color: "var(--bk-color-muted-foreground)" };
var LABEL = { display: "flex", alignItems: "center", gap: "0.5rem" };
var DETAILS = { display: "flex", alignItems: "baseline", gap: "0.5rem" };
var CUT = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" };
var STATUS2 = { marginLeft: "auto", flexShrink: 0, fontSize: "0.75rem" };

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
      { kind: "button", id: "new", label: "New workflow", disabled: opens, run: actions.newBoard },
      { kind: "button", id: "new-tab", label: "New in a new tab", run: actions.newTab }
    ]
  };
}
function saveStatus(view) {
  if (!view.saving) return { kind: "status", id: "status", text: "Read-only", tooltip: "You may open workflows here but not save them." };
  if (view.busy === "saving") return { kind: "status", id: "status", text: "Saving\u2026" };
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
  const openSettings = options.openSharing ?? ((sharing, signal2) => openSharing(sharing, signal2));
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
  function hold(record, board, text, chosen = false) {
    if (open?.owner !== record.owner || open.key !== record.key) {
      versions = void 0;
      versionings += 1;
    }
    open = record;
    picked = chosen;
    last = { board, text };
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
      if (started === boards) hold(record, board, text);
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
      hold({ owner, key, version: reply.version, saved: reply.saved }, opened.store.board(), opened.store.save(), version !== void 0);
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
  const actions = {
    save,
    saveAs,
    download: downloadOpen,
    open: openRecord,
    newBoard,
    newTab,
    share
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
          hold(open, at.store.board(), at.store.save(), picked);
          listVersions();
        }
      } else if (!opening) {
        drop();
      }
      ask(at, id, boards);
      return void 0;
    }
  };
}
function failure2(error, said) {
  const message = errorMessage3(error);
  return {
    severity: "error",
    code: error instanceof StorageError ? error.code : "failed",
    message: said === void 0 ? message : `${said} ${message}`
  };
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
