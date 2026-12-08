// The sharing settings, a dialog of Record storage's own, which "Share…"
// opens for a record that the user owns
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-dialogs).
// It is a modal dialog of blockr.ui, "Share <key>", with three parts and
// Close:
// - The access: who may open the record, as four radios, as today's settings
//   have it. Private is the access `acl` with no shares, Restricted is `acl`
//   with shares, Logged-in is `logged_in` and Public is `all`. Picking one
//   sets the access through set_access, and picking Private also removes
//   every share through unshare.
// - The shares: the users and groups that the record is shared with, those
//   that Connect's own settings added included. Each has a radio in the
//   column "Can view" and one in the column "Can edit", which set the share's
//   `writable` through share, and Remove, which calls unshare.
// - The search: a field in which the user types the start of a name, and the
//   list of the users and groups whose name starts with it. Picking one shares
//   the record with it through share, as "Can view". The list greys out
//   whoever holds a share already, as "Already shared", since share would set
//   that share to "Can view".
// In the shares and in the search, an icon before each name tells a user from
// a group, and the username that the backend gives follows a user's name,
// unless it is the name.
// The shares and the search show under Restricted, Logged-in and Public.
// Under Logged-in and Public, everyone may open the record, so a share that
// can only view changes nothing. A share that can edit still lets its user
// save, so the dialog lists only the shares that can edit there, each with
// Remove alone, and its search adds a share that can edit. The search's list
// then greys out whoever can edit already, as "Can already edit". The shares
// that can only view stay, and show again as the user picks Restricted.
//
// The dialog leaves out what the backend's capabilities do not give: the
// access without `visibility`, the shares without `sharing`, the search's
// users without `user_discovery`, and its groups without `group_discovery`.
// It reads the shares through access, which `visibility` gives, so without it
// the dialog shows the search alone. Without `sharing`, the dialog can neither
// add nor remove shares, so Private and Restricted are one radio, named by
// whether the record has shares.
//
// After each change, the dialog reads the record's access again, so that it
// shows what the backend holds. Where a change fails, it shows the failure's
// message, and where the read fails, it shows why in place of the access and
// the shares.
// A failure that is not a StorageError is a fault of code, since the client
// turns each failure of a call into a StorageError. The dialog logs such a
// fault at error too, with its stack.
// It runs one change at a time. While a change runs, the controls
// take no input, but they keep the focus rather than grey out, since a control
// that greys out loses the focus to the page.
// It closes as the user closes it, and as the next board opens. A change that
// fails after it closed goes to the plugin, which raises a notification.

import type { ReactElement } from "react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { RadioGroup as AriaRadioGroup } from "react-aria-components";
import type { Key as ItemId } from "react-aria-components";
import { Button, ComboBox, ComboBoxItem, Dialog, GridList, GridListItem, Heading, Icon, Modal, Radio, RadioGroup, Text } from "@blockr/ui";
import type { Log } from "@blockr/core";
import { errorMessage } from "@blockr/core/util";
import { StorageError } from "../client/index.ts";
import type { Access, AccessReply, CapabilitiesReply, Key, Owner, Principal, StorageClient } from "../client/index.ts";
import { User, Users } from "../icons/index.ts";
import { openOverlay } from "../overlay/index.ts";

/**
 * What the sharing settings take of the plugin: the record, which the user
 * owns, the backend's capabilities, which say what the settings show, the
 * client of the storage API, through which they read and change who may open
 * the record, and the log of blockr.storage.
 */
export interface Sharing {
  /** The record's owner, the user. */
  readonly owner: Owner;
  /** The record's key. */
  readonly key: Key;
  /** The capabilities that give the operations of sharing. */
  readonly capabilities: Pick<CapabilitiesReply, "visibility" | "sharing" | "user_discovery" | "group_discovery">;
  /** The client of the storage API, with the operations of sharing. */
  readonly client: Pick<StorageClient, "access" | "setAccess" | "share" | "unshare" | "findUsers" | "findGroups">;
  /**
   * The log of blockr.storage. The settings write each fault of code that
   * they catch to it, at error.
   */
  readonly log: Log;
  /**
   * What the settings call with the failure of a change that ends after they
   * closed, since they no longer show it.
   */
  readonly onFailureAfterClose: (error: unknown) => void;
}

/**
 * Opens the sharing settings at the end of the document's body, and resolves
 * once they close: as the user closes them, or as the signal aborts.
 */
export function openSharing(sharing: Sharing, signal?: AbortSignal, doc: Document = document): Promise<void> {
  return openOverlay<undefined>(
    (close) => (
      <SharingSettings
        sharing={sharing}
        onClose={() => {
          close(undefined);
        }}
      />
    ),
    undefined,
    signal,
    doc,
  );
}

// Who may open the record, as the radios show it: the access, where `acl` is
// Private without shares and Restricted with them.
type Choice = "private" | "restricted" | Exclude<Access, "acl">;

// The radios, in today's order.
const CHOICES: readonly { readonly choice: Choice; readonly label: string; readonly description: string }[] = [
  { choice: "private", label: "Private", description: "Only you" },
  { choice: "restricted", label: "Restricted", description: "You, and the users and groups that it is shared with" },
  { choice: "logged_in", label: "Logged-in", description: "Everyone who signs in" },
  { choice: "all", label: "Public", description: "Everyone, without signing in" },
];

// The radio of the access that the backend holds. The access `acl` without
// shares is Restricted while the user has picked Restricted, or has removed
// the last share under it, so that the shares and the search show until the
// user picks Private.
function choiceOf(held: AccessReply, restricting: boolean): Choice {
  if (held.access !== "acl") return held.access;
  return held.shares.length > 0 || restricting ? "restricted" : "private";
}

// A user or a group that the search found, as the backend gave it.
interface Found {
  readonly principal: Principal;
  readonly name: string;
  readonly group: boolean;
  readonly username?: string;
}

// A row of the search's list: a user or a group that the search found, and
// whether the dialog lists its share already.
interface Row extends Found {
  readonly listed: boolean;
}

// The icon before the name of a user or a group, which tells the two apart,
// and which a screen reader reads as "Group" for a group.
function kindIcon(group: boolean): ReactElement {
  return <span style={KIND}>{group ? <Icon icon={Users} label="Group" /> : <Icon icon={User} />}</span>;
}

// The username that follows a user's name, unless it is the name, as Connect
// names a user who has no first or last name by their username.
function usernameOf({ name, username }: Pick<Found, "name" | "username">): string | undefined {
  return username === name ? undefined : username;
}

// How long the search waits for the user's pause in typing, as today's does.
const PAUSE = 300;

// The dialog, which calls `onClose` as the user closes it.
function SharingSettings({ sharing, onClose }: { readonly sharing: Sharing; readonly onClose: () => void }): ReactElement {
  const { owner, key, capabilities, client } = sharing;
  const { held, pending, failure, change } = useAccess(sharing);
  const [restricting, setRestricting] = useState(false);
  const search = useSearch(sharing);
  const sharesTitle = useId();

  const shown = held === undefined ? undefined : choiceOf(held, restricting);
  const shares = held?.shares ?? [];
  const opens = shown !== "private";
  const opensToEveryone = shown === "logged_in" || shown === "all";
  const discovery = capabilities.user_discovery || capabilities.group_discovery;
  const showsShares = capabilities.sharing && held !== undefined && opens;
  const showsSearch = capabilities.sharing && discovery && (capabilities.visibility ? held !== undefined && opens : true);

  // The shares that the dialog lists: under Logged-in and Public, only those
  // that can edit.
  const listed = useMemo(() => {
    const every = held?.shares ?? [];
    return opensToEveryone ? every.filter((share) => share.writable) : every;
  }, [held, opensToEveryone]);

  // The rows of the search's list, which mark whoever the dialog lists. They
  // change as the search finds others and as the listed shares change, so
  // that each row draws anew then.
  const rows = useMemo(() => {
    const principals = new Set(listed.map((share) => share.principal));
    return search.found.map((found): Row => ({ ...found, listed: principals.has(found.principal) }));
  }, [search.found, listed]);

  // Without `sharing`, Private and Restricted are one radio, named by whether
  // the record has shares.
  const choices = capabilities.sharing ? CHOICES : CHOICES.filter(({ choice }) => choice !== (shares.length > 0 ? "private" : "restricted"));

  function pick(value: string): void {
    const choice = CHOICES.find((each) => each.choice === value)?.choice;
    if (held === undefined || choice === undefined || choice === shown) return;
    setRestricting(choice === "restricted");
    const access: Access = choice === "private" || choice === "restricted" ? "acl" : choice;
    const removes = choice === "private" ? held.shares : [];
    if (access === held.access && removes.length === 0) return;
    change(async () => {
      if (access !== held.access) await client.setAccess({ owner, key, access });
      for (const share of removes) await unshare(share);
    });
  }

  // Removes the share given. If the share is gone already, as when someone
  // removed it elsewhere while the dialog was open, the backend refuses with
  // not_found and names the principal by its id. The dialog then says so with
  // the name that it lists the share by.
  async function unshare(share: { readonly principal: Principal; readonly name: string }): Promise<void> {
    try {
      await client.unshare({ owner, key, principal: share.principal });
    } catch (error) {
      if (error instanceof StorageError && error.code === "not_found") throw new StorageError("not_found", `${share.name} no longer has a share of ${key}.`);
      throw error;
    }
  }

  function add(id: ItemId | null): void {
    const item = search.take(id);
    if (item === undefined) return;
    change(() => client.share({ owner, key, principal: item.principal, group: item.group, writable: opensToEveryone }));
  }

  return (
    <Modal
      isOpen
      isDismissable
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <Dialog>
        <div style={BODY}>
          <Heading slot="title" style={TITLE}>
            Share {key}
          </Heading>
          {capabilities.visibility && held === undefined && pending ? <Text elementType="p">Loading…</Text> : null}
          {capabilities.visibility && shown !== undefined ? (
            <RadioGroup label="Who can open it" value={shown} isReadOnly={pending} onChange={pick}>
              {choices.map(({ choice, label, description }) => (
                <Radio key={choice} value={choice} description={description}>
                  {label}
                </Radio>
              ))}
            </RadioGroup>
          ) : null}
          {showsShares ? (
            <div style={SECTION}>
              {/* The title of the shares, and the names of the columns of
                  their radios, which the radios carry as their labels. */}
              <div style={HEAD}>
                <h3 id={sharesTitle} style={SUBTITLE}>
                  {opensToEveryone ? "Who can also edit it" : "Shared with"}
                </h3>
                {opensToEveryone || listed.length === 0 ? null : (
                  <>
                    <span aria-hidden style={COLUMNS}>
                      <span style={COLUMN}>Can view</span>
                      <span style={COLUMN}>Can edit</span>
                    </span>
                    <span style={REMOVE} />
                  </>
                )}
              </div>
              {/* Tab moves between the controls of a share, and every other
                  key stays with the control, as in core's inputs of a block,
                  so that the arrow keys move between the radios. The shares
                  are the list's children rather than its items, since React
                  Aria keeps what it drew for an item until the item changes,
                  and a share's controls take no input while a change runs.
                  The list's one column may be narrower than a row's content,
                  so that a long name is cut short rather than the row cut
                  off. The radios of a share are a group of React Aria's own,
                  rather than blockr.ui's, since blockr.ui's puts room between
                  them, which the names of the columns could not follow. */}
              <GridList
                aria-labelledby={sharesTitle}
                keyboardNavigationBehavior="tab"
                style={SHARES}
                renderEmptyState={() => (opensToEveryone ? "Only you can edit it." : "Not shared with anyone.")}
              >
                {listed.map((share) => {
                  const username = usernameOf(share);
                  return (
                    <GridListItem key={share.principal} id={share.principal} textValue={share.name} style={ROW}>
                      <span style={WHO}>
                        {kindIcon(share.group)}
                        <span style={NAME}>{share.name}</span>
                        {username === undefined ? null : <span style={USERNAME}>{username}</span>}
                      </span>
                      {opensToEveryone ? null : (
                        <AriaRadioGroup
                          aria-label={`What ${share.name} can do`}
                          orientation="horizontal"
                          style={COLUMNS}
                          value={share.writable ? "edit" : "view"}
                          isReadOnly={pending}
                          onChange={(picked) => {
                            change(() => client.share({ owner, key, principal: share.principal, group: share.group, writable: picked === "edit" }));
                          }}
                        >
                          <Radio value="view" aria-label="Can view" />
                          <Radio value="edit" aria-label="Can edit" />
                        </AriaRadioGroup>
                      )}
                      <Button
                        variant="secondary"
                        aria-label={`Remove ${share.name}`}
                        style={REMOVE}
                        isPending={pending}
                        onPress={() => {
                          if (shown === "restricted") setRestricting(true);
                          change(() => unshare(share));
                        }}
                      >
                        Remove
                      </Button>
                    </GridListItem>
                  );
                })}
              </GridList>
            </div>
          ) : null}
          {showsSearch ? (
            <ComboBox
              label={searchLabel(capabilities, opensToEveryone)}
              placeholder="Type a name"
              items={rows}
              disabledKeys={rows.filter((row) => pending || row.listed).map((row) => row.principal)}
              inputValue={search.query}
              onInputChange={search.type}
              value={null}
              onChange={add}
              outdated={search.searching}
              isInvalid={search.failure !== undefined}
              errorMessage={search.failure}
              allowsEmptyCollection
              renderEmptyState={() => (search.query.trim() === "" ? "Type the start of a name." : nothingFound(capabilities))}
            >
              {/* A row's username and whether the dialog lists the share are
                  its description, which a screen reader reads after the
                  name, the second at the end of the row. */}
              {(row: Row) => {
                const username = usernameOf(row);
                return (
                  <ComboBoxItem id={row.principal} textValue={row.name}>
                    <Text slot="label" style={LABEL}>
                      {kindIcon(row.group)}
                      {row.name}
                    </Text>
                    {username === undefined && !row.listed ? null : (
                      <Text slot="description" style={DETAILS}>
                        {username === undefined ? null : <span style={CUT}>{username}</span>}{" "}
                        {row.listed ? <span style={STATUS}>{opensToEveryone ? "Can already edit" : "Already shared"}</span> : null}
                      </Text>
                    )}
                  </ComboBoxItem>
                );
              }}
            </ComboBox>
          ) : null}
          {failure === undefined ? null : (
            <Text elementType="p" role="alert" style={FAILURE}>
              {failure}
            </Text>
          )}
          <div style={BUTTONS}>
            <Button variant="secondary" onPress={onClose}>
              Close
            </Button>
          </div>
        </div>
      </Dialog>
    </Modal>
  );
}

// The record's access as the backend last gave it, and what changes it: a
// change runs, and the hook then reads the access again, whether the change
// worked or not, so that the dialog shows what the backend holds. The hook
// reads the access as the dialog opens too, where `visibility` gives it.
// Where a read fails, the hook holds no access, so that the dialog shows the
// failure in place of an access that may have changed.
function useAccess({ owner, key, capabilities, client, log, onFailureAfterClose }: Sharing): {
  readonly held: AccessReply | undefined;
  readonly pending: boolean;
  readonly failure: string | undefined;
  readonly change: (what: () => Promise<unknown>) => void;
} {
  const reads = capabilities.visibility;
  const [held, setHeld] = useState<AccessReply | undefined>(undefined);
  const [pending, setPending] = useState(reads);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  // Whether the dialog is open, so that a reply that comes after it closed
  // changes nothing.
  const live = useRef(true);

  // Runs the change, where one is given, and then reads the access, where
  // `visibility` gives it.
  const settle = useCallback(
    async (what?: () => Promise<unknown>): Promise<Settled> => {
      let changeFailure: Failure | undefined;
      if (what !== undefined) {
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
    [owner, key, reads, client, log],
  );

  // Shows what settle() resolves with, while the dialog is open. Once the
  // dialog has closed, the failure of a change goes to the plugin.
  const show = useCallback(
    (settled: Promise<Settled>) => {
      void settled.then(({ reply, changeFailure, readFailure }) => {
        if (!live.current) {
          if (changeFailure !== undefined) onFailureAfterClose(changeFailure.error);
          return;
        }
        setHeld(reply);
        setFailure(failureMessage(key, changeFailure, readFailure));
        setPending(false);
      });
    },
    [key, onFailureAfterClose],
  );

  useEffect(() => {
    live.current = true;
    if (reads) show(settle());
    return () => {
      live.current = false;
    };
  }, [reads, settle, show]);

  const change = useCallback(
    (what: () => Promise<unknown>) => {
      setPending(true);
      setFailure(undefined);
      show(settle(what));
    },
    [settle, show],
  );

  return { held, pending, failure, change };
}

// What a change and the read after it give: the access that the backend
// holds, unless the read failed or did not run, and why the change or the read
// failed.
interface Settled {
  readonly reply?: AccessReply;
  readonly changeFailure?: Failure;
  readonly readFailure?: Failure;
}

// Why a call of the client failed, as it rejected.
interface Failure {
  readonly error: unknown;
}

// What the dialog says of a change that failed, and of a read that failed
// after it, or as the dialog opened.
function failureMessage(key: Key, changeFailure: Failure | undefined, readFailure: Failure | undefined): string | undefined {
  const said = [
    ...(changeFailure === undefined ? [] : [errorMessage(changeFailure.error)]),
    ...(readFailure === undefined ? [] : [`The settings could not read who can open ${key}. ${errorMessage(readFailure.error)}`]),
  ];
  return said.length === 0 ? undefined : said.join(" ");
}

// Logs what the settings caught at error, unless it is a StorageError, which
// is how the client reports each failure of a call. Anything else is a fault
// of code, which someone has to fix. The line's Error says what failed, and
// carries the fault as its cause, with the fault's stack.
function logFault(log: Log, error: unknown, failed: string): void {
  if (error instanceof StorageError) return;
  log.error(new Error(`${failed}: ${errorMessage(error)}`, { cause: error }));
}

// The search of users and groups: what the user typed, what the search found
// for it once the user paused, whether a search runs, and why the last one
// failed. Only the reply to the latest search counts.
function useSearch({ key, capabilities, client, log }: Sharing): {
  readonly query: string;
  readonly found: readonly Found[];
  readonly searching: boolean;
  readonly failure: string | undefined;
  readonly type: (text: string) => void;
  readonly take: (id: ItemId | null) => Found | undefined;
} {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<readonly Found[]>([]);
  const [searching, setSearching] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const searches = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { user_discovery: users, group_discovery: groups } = capabilities;

  useEffect(
    () => () => {
      searches.current += 1;
      clearTimeout(timer.current);
    },
    [],
  );

  const find = useCallback(
    async (start: string): Promise<Found[]> => {
      const [foundUsers, foundGroups] = await Promise.all([users ? client.findUsers({ query: start }) : undefined, groups ? client.findGroups({ query: start }) : undefined]);
      return [...(foundUsers?.users ?? []).map((user) => ({ ...user, group: false })), ...(foundGroups?.groups ?? []).map((group) => ({ ...group, group: true }))];
    },
    [users, groups, client],
  );

  // Takes what the user typed, and searches once the user pauses. The rows
  // of the last search show until the reply comes.
  const type = useCallback(
    (text: string) => {
      setQuery(text);
      setFailure(undefined);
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
          (error: unknown) => {
            logFault(log, error, `The sharing settings of ${key} could not search users and groups`);
            if (call !== searches.current) return;
            setFound([]);
            setSearching(false);
            setFailure(errorMessage(error));
          },
        );
      }, PAUSE);
    },
    [find, key, log],
  );

  // The row that the user picked, after which the search starts over with an
  // empty field.
  const take = useCallback(
    (id: ItemId | null): Found | undefined => {
      const item = found.find((each) => each.principal === id);
      if (item === undefined) return undefined;
      searches.current += 1;
      clearTimeout(timer.current);
      setQuery("");
      setFound([]);
      setSearching(false);
      return item;
    },
    [found],
  );

  return { query, found, searching, failure, type, take };
}

// The label of the search, by what it finds, and by whether it adds a share
// that can edit.
function searchLabel({ user_discovery: users, group_discovery: groups }: Sharing["capabilities"], edits: boolean): string {
  let whom = "a group";
  if (users) whom = groups ? "a user or group" : "a user";
  return edits ? `Let ${whom} edit it` : `Share with ${whom}`;
}

// What the search's list says where it found nobody.
function nothingFound({ user_discovery: users, group_discovery: groups }: Sharing["capabilities"]): string {
  if (users && groups) return "No users or groups found.";
  return users ? "No users found." : "No groups found.";
}

// The title, without the margin of a heading, in the size and the weight of
// the title of blockr.ui's AlertDialog, as the key chooser has it, the parts of
// the dialog one below the other, a part's own title, which takes the room
// that the names of the columns leave, the failure's message in the colour of
// an error, and the buttons, in a row at the end of the dialog.
const TITLE = { margin: 0, fontSize: "1.125rem", fontWeight: 600 } as const;
const BODY = { display: "flex", flexDirection: "column", gap: "1rem" } as const;
const SECTION = { display: "flex", flexDirection: "column", gap: "0.5rem" } as const;
const SUBTITLE = { flex: 1, margin: 0, fontSize: "0.875rem", fontWeight: 500 } as const;
const FAILURE = { margin: 0, fontSize: "0.875rem", color: "var(--bk-color-destructive-text)" } as const;
const BUTTONS = { display: "flex", justifyContent: "flex-end", gap: "0.5rem" } as const;

// The row above the shares and the row of each share, which put the same room
// between their parts and after the last, so that each column of radios
// stands under its name, and Remove under the room left for it. A share's
// row has blockr.ui's room, which the row above takes.
const GAP = "0.5rem";
const HEAD = { display: "flex", alignItems: "baseline", gap: GAP, paddingRight: GAP } as const;
const ROW = { gap: GAP, paddingRight: GAP } as const;
// The list of shares, whose one column may be narrower than a row's content.
const SHARES = { gridTemplateColumns: "minmax(0, 1fr)" } as const;
// The two columns of radios and their names, each name and radio in the middle
// of its column, the names muted, and Remove, as wide in each row.
const COLUMNS = { display: "grid", gridTemplateColumns: "repeat(2, 4rem)", justifyItems: "center", flexShrink: 0 } as const;
const COLUMN = { fontSize: "0.75rem", color: "var(--bk-color-muted-foreground)" } as const;
const REMOVE = { width: "4.75rem", flexShrink: 0, justifyContent: "center" } as const;
// A share's icon, name and username, which take the room that the radios and
// Remove leave: the icon muted, the name cut short where it is too long, and
// the username muted, which gives way first.
const WHO = { flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: "0.5rem" } as const;
const KIND = { display: "flex", flexShrink: 0, color: "var(--bk-color-muted-foreground)" } as const;
const NAME = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } as const;
const USERNAME = { ...NAME, flexShrink: 100, color: "var(--bk-color-muted-foreground)" } as const;
// A row of the search's list: the icon before the name, the username, cut
// short where it is too long, and whether the dialog lists the share, in a
// smaller size at the end of the row.
const LABEL = { display: "flex", alignItems: "center", gap: "0.5rem" } as const;
const DETAILS = { display: "flex", alignItems: "baseline", gap: "0.5rem" } as const;
const CUT = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" } as const;
const STATUS = { marginLeft: "auto", flexShrink: 0, fontSize: "0.75rem" } as const;
