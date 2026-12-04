// The dialog of records, a dialog of Record storage's own, which "All
// workflows…" opens, and "All versions…" with the open record's versions shown
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-dialogs).
// It is a modal dialog of blockr.ui, "All workflows", with a search field,
// Upload, a table of the records, and Close:
// - The table shows the listing that the plugin holds, the latest save first,
//   ten rows at first, and ten more as it scrolls to its end. The plugin lists
//   the records again as the dialog opens.
// - The search field filters the records by their key and their owner,
//   ignoring case. The backend neither searches nor pages.
// - Each row shows the record's key, with its owner before it where another
//   user owns it, and how long ago it was saved. It has Load, a link that opens
//   the record in a new tab, Download and Delete.
// - A row expands to the record's versions, each with how long ago it was saved
//   and its version, and the same four. The open version has no Load and no
//   Delete, and the latest version no Delete, since the storage API refuses to
//   delete it.
// - Delete shows on the user's own records and their versions alone, and asks
//   first, in a dialog of blockr.ui.
// - A row's checkbox selects its record, and the header's checkbox every record
//   that the search leaves. The selection downloads the records that it holds,
//   and deletes those of them that the user owns.
// - Upload adds records from files.
// Where the backend cannot save, the dialog leaves out Upload and Delete.
// Under the load lock, it leaves out Load and the links, since a page under
// that lock opens its opening board whatever its URL names.
// The dialog asks the plugin for all that it shows and does, through a
// RecordsSource, so that it knows no backend.

import type { ReactElement, ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { Selection } from "react-aria-components";
import {
  AlertDialog,
  Button,
  Cell,
  Column,
  Dialog,
  FileTrigger,
  Heading,
  Icon,
  Link,
  Modal,
  Row,
  SearchField,
  Table,
  TableBody,
  TableHeader,
  Tooltip,
  TooltipTrigger,
} from "@blockr/ui";
import type { Key, ListRecordsReply, Owner, RecordVersionsReply, Version } from "../client/index.ts";
import { ChevronDown, ChevronRight, Download, SquareArrowUpRightExit, Trash, Upload } from "../icons/index.ts";
import { ago, recordLabel } from "../labels/index.ts";

/** A record, by its owner and its key. */
export interface RecordName {
  /** The record's owner. */
  readonly owner: Owner;
  /** The record's key. */
  readonly key: Key;
}

/** A record of the listing, as `list_records` gives it. */
export type Listed = ListRecordsReply["records"][number];

/** A version of a record, as `record_versions` gives it. */
export type ListedVersion = RecordVersionsReply["versions"][number];

/** What the dialog shows, as the plugin holds it now. */
export interface RecordsState {
  /**
   * The listing, the latest save first, or undefined until it comes, and
   * where it failed.
   */
  readonly records: readonly Listed[] | undefined;
  /** Whether the plugin waits for a listing. */
  readonly listing: boolean;
  /** The user as an owner of records, once the backend's `user` has come. */
  readonly user: Owner | undefined;
  /** The open record, with the version that is open, or undefined. */
  readonly open: (RecordName & { readonly version: Version }) | undefined;
  /** Whether the plugin saves or opens a board, while Load greys out. */
  readonly busy: boolean;
  /** Whether the backend saves, which Upload and Delete need. */
  readonly saving: boolean;
  /** Whether the backend keeps versions, which a row needs to expand. */
  readonly versioning: boolean;
  /** Whether the load lock is on, which leaves out Load and the links. */
  readonly lock: boolean;
  /** The time now. */
  readonly now: Date;
}

/** What the dialog asks of the plugin, which reaches the backend. */
export interface RecordsSource {
  /**
   * What the dialog shows now, which is the same object until the plugin
   * calls back through `subscribe()`.
   */
  readonly state: () => RecordsState;
  /** Calls the listener back as what `state()` gives changes. */
  readonly subscribe: (listener: () => void) => () => void;
  /**
   * The versions of the record, the latest first. It rejects where the backend
   * fails, once the plugin has told the user why.
   */
  readonly versions: (record: RecordName) => Promise<readonly ListedVersion[]>;
  /** Opens the version of the record, or its latest, in place. */
  readonly load: (record: RecordName, version?: Version) => void;
  /** The URL that opens the version of the record, or its latest, in a new tab. */
  readonly link: (record: RecordName, version?: Version) => string;
  /** Downloads the latest version of each record, one record as a JSON file and several as a zip file. */
  readonly downloadRecords: (records: readonly RecordName[]) => Promise<void>;
  /** Downloads the version of the record. */
  readonly downloadVersion: (record: RecordName, version: Version) => Promise<void>;
  /** Deletes the records, each with every version. */
  readonly deleteRecords: (records: readonly RecordName[]) => Promise<void>;
  /** Deletes the version of the record, and resolves with whether it did. */
  readonly deleteVersion: (record: RecordName, version: Version) => Promise<boolean>;
  /** Stores each file in turn as a new record. */
  readonly upload: (files: readonly File[]) => Promise<void>;
}

/** How the dialog opens. */
export interface RecordsOptions {
  /**
   * The record whose versions show as the dialog opens, as the first row, as
   * "All versions…" opens it with the open record.
   * It stays first until the user searches.
   */
  readonly versionsOf?: RecordName | undefined;
}

/**
 * Opens the dialog of records at the end of the document's body, and resolves
 * once it closes: as the user closes it, as Load opens a record, or as the
 * signal aborts.
 */
export function openRecords(source: RecordsSource, options: RecordsOptions = {}, signal?: AbortSignal, doc: Document = document): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted === true) {
      resolve();
      return;
    }
    const el = doc.createElement("div");
    doc.body.append(el);
    const root = createRoot(el);
    let open = true;
    const close = (): void => {
      if (!open) return;
      open = false;
      signal?.removeEventListener("abort", close);
      root.unmount();
      el.remove();
      resolve();
    };
    signal?.addEventListener("abort", close);
    flushSync(() => {
      root.render(<Records source={source} versionsOf={options.versionsOf} onClose={close} />);
    });
  });
}

// How many rows the table shows at first, and how many more as it scrolls to
// its end.
const PAGE = 10;

/**
 * The records that the search leaves: those whose key or owner holds the
 * query, ignoring case and the spaces around the query, in the order of the
 * listing. An empty query leaves every record.
 */
export function search<T extends RecordName>(records: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (q === "") return [...records];
  return records.filter((record) => record.key.toLowerCase().includes(q) || record.owner.toLowerCase().includes(q));
}

/** Whether two names name the same record. A name that is undefined names none. */
export function sameRecord(a: RecordName | undefined, b: RecordName): boolean {
  return a?.owner === b.owner && a.key === b.key;
}

// The id of a record's row, and of a version's row, which no two rows share.
function recordId(record: RecordName): string {
  return JSON.stringify([record.owner, record.key]);
}
function versionId(record: RecordName, version: Version): string {
  return JSON.stringify([record.owner, record.key, version]);
}

// A record's versions, as they came, or "failed" where they did not load.
type Versions = "failed" | readonly ListedVersion[];

// The delete that the dialog asks the user to confirm: of a record, of a
// version, or of the records of the selection that the user owns, of the
// count that it holds.
type Deleting =
  | { readonly kind: "record"; readonly record: RecordName }
  | { readonly kind: "version"; readonly record: RecordName; readonly version: ListedVersion }
  | { readonly kind: "selection"; readonly records: readonly RecordName[]; readonly selected: number };

// The rows of the table, a record's or a version's, or one that says why a
// record's versions do not show.
type Line =
  | { readonly kind: "record"; readonly id: string; readonly record: Listed }
  | { readonly kind: "version"; readonly id: string; readonly record: Listed; readonly version: ListedVersion; readonly latest: boolean }
  | { readonly kind: "note"; readonly id: string; readonly text: string };

// The dialog, which calls `onClose` as it closes.
function Records({
  source,
  versionsOf,
  onClose,
}: {
  readonly source: RecordsSource;
  readonly versionsOf: RecordName | undefined;
  readonly onClose: () => void;
}): ReactElement {
  const state = useSyncExternalStore(source.subscribe, source.state);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [selected, setSelected] = useState<Selection>(new Set());
  // The record that shows first, until the user searches.
  const [first, setFirst] = useState(versionsOf);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set(versionsOf === undefined ? [] : [recordId(versionsOf)]));
  // The versions of each record that the dialog asked for, once they came.
  const [versions, setVersions] = useState<ReadonlyMap<string, Versions>>(new Map());
  // The records whose versions the dialog asked for, so that it asks once for
  // a record that expands.
  const asked = useRef(new Set<string>());
  const [deleting, setDeleting] = useState<Deleting | undefined>(undefined);
  const [uploading, setUploading] = useState(false);

  const { records, user, open, lock } = state;
  const matches = useMemo(() => {
    const left = search(records ?? [], query);
    const top = left.find((record) => sameRecord(first, record));
    return top === undefined ? left : [top, ...left.filter((record) => record !== top)];
  }, [records, query, first]);
  const rows = matches.slice(0, shown);
  const owned = (record: RecordName): boolean => record.owner === user;
  const saves = state.saving;

  // Asks for the versions of the record, and keeps the reply until the
  // dialog asks again. The versions that came before show until then.
  const ask = useCallback(
    (record: RecordName) => {
      const id = recordId(record);
      asked.current.add(id);
      source.versions(record).then(
        (got) => {
          setVersions((was) => new Map(was).set(id, got));
        },
        () => {
          setVersions((was) => new Map(was).set(id, "failed"));
        },
      );
    },
    [source],
  );

  // Asks for the versions of each record that expands, once.
  useEffect(() => {
    for (const record of records ?? []) {
      const id = recordId(record);
      if (expanded.has(id) && !asked.current.has(id)) ask(record);
    }
  }, [records, expanded, ask]);

  // The records that the selection holds, all that the search leaves where
  // the user selected every row.
  const chosen = selected === "all" ? matches : matches.filter((record) => selected.has(recordId(record)));

  const lines: Line[] = rows.flatMap((record): Line[] => {
    const id = recordId(record);
    const line: Line = { kind: "record", id, record };
    if (!state.versioning || !expanded.has(id)) return [line];
    const got = versions.get(id);
    if (got === undefined) return [line, { kind: "note", id: `${id}…`, text: "Listing the versions…" }];
    if (got === "failed") return [line, { kind: "note", id: `${id}…`, text: "The versions did not load." }];
    return [line, ...got.map((version, i): Line => ({ kind: "version", id: versionId(record, version.version), record, version, latest: i === 0 }))];
  });

  // The table shows ten more rows as its end scrolls into view.
  const box = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const more = shown < matches.length;
  useEffect(() => {
    const root = box.current;
    const target = end.current;
    if (!more || root === null || target === null) return;
    // The observer calls back as it starts observing, so that a table that does
    // not yet fill its box shows ten more rows at once.
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setShown((was) => was + PAGE);
      },
      { root, rootMargin: "0px 0px 48px 0px" },
    );
    observer.observe(target);
    return () => {
      observer.disconnect();
    };
  }, [more, shown]);

  function changeSearch(value: string): void {
    setQuery(value);
    setShown(PAGE);
    setSelected(new Set());
    setFirst(undefined);
  }

  // React Aria turns a selection of every row into the rows of the table, less
  // the one that the user unchecks. The selection keeps the records that the
  // table does not show yet instead.
  function changeSelection(keys: Selection): void {
    if (keys !== "all" && selected === "all") {
      const kept = new Set(keys);
      const unchecked = rows.map(recordId).filter((id) => !kept.has(id));
      setSelected(new Set(matches.map(recordId).filter((id) => !unchecked.includes(id))));
      return;
    }
    setSelected(keys);
  }

  function toggle(record: RecordName): void {
    const id = recordId(record);
    setExpanded((was) => {
      const next = new Set(was);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function load(record: RecordName, version?: Version): void {
    onClose();
    source.load(record, version);
  }

  async function confirmDelete(asked: Deleting): Promise<void> {
    if (asked.kind === "version") {
      if (await source.deleteVersion(asked.record, asked.version.version)) ask(asked.record);
      return;
    }
    const gone = asked.kind === "record" ? [asked.record] : asked.records;
    await source.deleteRecords(gone);
    const ids = new Set(gone.map(recordId));
    setSelected((was) => (was === "all" ? was : new Set([...was].filter((id) => !ids.has(String(id))))));
  }

  async function upload(files: readonly File[]): Promise<void> {
    setUploading(true);
    try {
      await source.upload(files);
    } finally {
      setUploading(false);
    }
  }

  const deletable = chosen.filter(owned);

  return (
    <Modal
      isOpen
      isDismissable
      style={MODAL}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <Dialog>
        <Heading slot="title" style={TITLE}>
          All workflows
        </Heading>
        <div style={BAR}>
          <SearchField aria-label="Search workflows" placeholder="Search workflows" value={query} onChange={changeSearch} style={GROW} />
          {saves ? (
            <FileTrigger
              allowsMultiple
              acceptedFileTypes={[".json", "application/json"]}
              onSelect={(files) => {
                if (files !== null && files.length > 0) void upload(Array.from(files));
              }}
            >
              <Button variant="secondary" isDisabled={uploading}>
                <Icon icon={Upload} size={14} /> Upload
              </Button>
            </FileTrigger>
          ) : null}
        </div>
        {chosen.length === 0 ? null : (
          <div style={BAR} role="group" aria-label="Selected workflows">
            <span style={GROW}>{chosen.length === 1 ? "1 workflow selected" : `${String(chosen.length)} workflows selected`}</span>
            <Button variant="secondary" onPress={() => void source.downloadRecords(chosen)}>
              Download
            </Button>
            {saves && deletable.length > 0 ? (
              <Button
                variant="destructive"
                onPress={() => {
                  setDeleting({ kind: "selection", records: deletable, selected: chosen.length });
                }}
              >
                Delete
              </Button>
            ) : null}
          </div>
        )}
        <div ref={box} style={BOX}>
          <Table aria-label="Workflows" selectionMode="multiple" selectedKeys={selected} onSelectionChange={changeSelection} disabledKeys={lines.filter((line) => line.kind !== "record").map((line) => line.id)} disabledBehavior="selection">
            <TableHeader>
              <Column isRowHeader>Workflow</Column>
              <Column>Saved</Column>
              <Column aria-label="Actions" />
            </TableHeader>
            <TableBody renderEmptyState={() => empty(state, query)}>
              {lines.map((line) => {
                if (line.kind === "note") {
                  return (
                    <Row key={line.id} id={line.id}>
                      <Cell>
                        <span style={NESTED}>{line.text}</span>
                      </Cell>
                      <Cell />
                      <Cell />
                    </Row>
                  );
                }
                if (line.kind === "record") {
                  const { record } = line;
                  const label = recordLabel(record, user);
                  const shows = expanded.has(line.id);
                  return (
                    <Row key={line.id} id={line.id} textValue={label}>
                      <Cell>
                        <span style={NAME}>
                          {state.versioning ? (
                            <Button
                              variant="quiet"
                              aria-label={`${shows ? "Hide" : "Show"} the versions of ${label}`}
                              aria-expanded={shows}
                              style={ICON_BUTTON}
                              onPress={() => {
                                toggle(record);
                              }}
                            >
                              <Icon icon={shows ? ChevronDown : ChevronRight} size={14} />
                            </Button>
                          ) : null}
                          {label}
                        </span>
                      </Cell>
                      <Cell>{ago(record.saved, state.now)}</Cell>
                      <Cell>
                        <Actions
                          what={label}
                          load={lock ? undefined : () => {
                            load(record);
                          }}
                          busy={state.busy}
                          link={lock ? undefined : source.link(record)}
                          download={() => source.downloadRecords([record])}
                          remove={
                            saves && owned(record)
                              ? () => {
                                  setDeleting({ kind: "record", record });
                                }
                              : undefined
                          }
                        />
                      </Cell>
                    </Row>
                  );
                }
                const { record, version, latest } = line;
                const current = sameRecord(open, record) && open?.version === version.version;
                const label = `Version ${version.version}`;
                return (
                  <Row key={line.id} id={line.id} textValue={label}>
                    <Cell>
                      <span style={NESTED}>{current ? `${label} (Current)` : label}</span>
                    </Cell>
                    <Cell>{ago(version.saved, state.now)}</Cell>
                    <Cell>
                      <Actions
                        what={`version ${version.version} of ${recordLabel(record, user)}`}
                        load={
                          lock || current
                            ? undefined
                            : () => {
                                load(record, version.version);
                              }
                        }
                        busy={state.busy}
                        link={lock ? undefined : source.link(record, version.version)}
                        download={() => source.downloadVersion(record, version.version)}
                        remove={
                          saves && owned(record) && !current && !latest
                            ? () => {
                                setDeleting({ kind: "version", record, version });
                              }
                            : undefined
                        }
                      />
                    </Cell>
                  </Row>
                );
              })}
            </TableBody>
          </Table>
          <div ref={end} style={END} />
        </div>
        <div style={FOOT}>
          <Button variant="secondary" onPress={onClose}>
            Close
          </Button>
        </div>
        <Modal
          isOpen={deleting !== undefined}
          onOpenChange={(isOpen) => {
            if (!isOpen) setDeleting(undefined);
          }}
        >
          {deleting === undefined ? null : (
            <AlertDialog
              title={deleteTitle(deleting)}
              variant="destructive"
              actionLabel="Delete"
              onAction={() => {
                void confirmDelete(deleting);
              }}
            >
              {deleteText(deleting, user)}
            </AlertDialog>
          )}
        </Modal>
      </Dialog>
    </Modal>
  );
}

// The four of a row: Load, which closes the dialog and opens the record in
// place, the link that opens it in a new tab, Download and Delete, each where
// the row has it.
function Actions({
  what,
  load,
  busy,
  link,
  download,
  remove,
}: {
  readonly what: string;
  readonly load: (() => void) | undefined;
  readonly busy: boolean;
  readonly link: string | undefined;
  readonly download: () => Promise<void>;
  readonly remove: (() => void) | undefined;
}): ReactElement {
  return (
    <span style={ACTIONS}>
      {load === undefined ? null : (
        <Button variant="secondary" aria-label={`Load ${what}`} isDisabled={busy} style={SMALL} onPress={load}>
          Load
        </Button>
      )}
      {link === undefined ? null : (
        <Tipped tip="Open in a new tab">
          <Link href={link} target="_blank" rel="noopener" aria-label={`Open ${what} in a new tab`} style={ICON_LINK}>
            <Icon icon={SquareArrowUpRightExit} size={14} />
          </Link>
        </Tipped>
      )}
      <Tipped tip="Download">
        <Button variant="quiet" aria-label={`Download ${what}`} style={ICON_BUTTON} onPress={() => void download()}>
          <Icon icon={Download} size={14} />
        </Button>
      </Tipped>
      {remove === undefined ? null : (
        <Tipped tip="Delete">
          <Button variant="quiet" aria-label={`Delete ${what}`} style={ICON_BUTTON} onPress={remove}>
            <Icon icon={Trash} size={14} />
          </Button>
        </Tipped>
      )}
    </span>
  );
}

// A control with a tooltip.
function Tipped({ tip, children }: { readonly tip: string; readonly children: ReactNode }): ReactElement {
  return (
    <TooltipTrigger>
      {children}
      <Tooltip>{tip}</Tooltip>
    </TooltipTrigger>
  );
}

// What the table says where it shows no row.
function empty(state: RecordsState, query: string): string {
  if (state.records === undefined) return state.listing ? "Listing the workflows…" : "The workflows could not be listed.";
  if (state.records.length === 0) return "No workflows saved yet.";
  return `No workflow matches “${query.trim()}”.`;
}

// The title and the text of the dialog that asks before a delete.
function deleteTitle(deleting: Deleting): string {
  if (deleting.kind === "record") return "Delete workflow";
  if (deleting.kind === "version") return "Delete version";
  return deleting.records.length === 1 ? "Delete workflow" : "Delete workflows";
}

function deleteText(deleting: Deleting, user: Owner | undefined): string {
  const after = "This cannot be undone.";
  if (deleting.kind === "record") return `Delete the workflow ${recordLabel(deleting.record, user)} and all its versions? ${after}`;
  if (deleting.kind === "version") return `Delete version ${deleting.version.version} of ${recordLabel(deleting.record, user)}? ${after}`;
  const n = deleting.records.length;
  const these = n === 1 ? "1 workflow and all its versions" : `${String(n)} workflows and all their versions`;
  if (n === deleting.selected) return `Delete ${these}? ${after}`;
  const others = deleting.selected - n;
  const stay = others === 1 ? "The other selected workflow belongs to another user and stays." : `The other ${String(others)} selected workflows belong to other users and stay.`;
  return `Delete ${these}? ${stay} ${after}`;
}

// The dialog's look. The plugin builds no stylesheet of its own, so the parts
// that blockr.ui's components leave to their caller take inline styles.
// The modal is wider than blockr.ui's default, for the table's columns.
const MODAL = { maxWidth: "48rem" } as const;
const TITLE = { margin: 0, fontSize: "1.125rem", fontWeight: 600 } as const;
const BAR = { display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "0.75rem" } as const;
const GROW = { flex: 1 } as const;
// The table scrolls in a box of its own, below the search field, which stays
// in place. The box positions what React Aria hides in each row, such as the
// input of a row's checkbox, so that the rows below the box's end do not
// stretch the dialog.
const BOX = { position: "relative", maxHeight: "min(60vh, 28rem)", overflowY: "auto", marginTop: "0.75rem" } as const;
// The element at the table's end, which comes into view as the table scrolls
// to its end.
const END = { height: "1px" } as const;
const NAME = { display: "inline-flex", alignItems: "center", gap: "0.25rem" } as const;
const NESTED = { paddingLeft: "1.75rem" } as const;
const ACTIONS = { display: "inline-flex", alignItems: "center", gap: "0.25rem" } as const;
const SMALL = { paddingBlock: "0.125rem", paddingInline: "0.5rem", fontSize: "0.8125rem" } as const;
const ICON_BUTTON = { padding: "0.25rem" } as const;
const ICON_LINK = { display: "inline-flex", padding: "0.25rem" } as const;
const FOOT = { display: "flex", justifyContent: "flex-end", marginTop: "0.75rem" } as const;
