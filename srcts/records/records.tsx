// The dialog of records, a dialog of Record storage's own, which "All
// workflows…" opens
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-dialogs).
// It is a modal dialog of blockr.ui, "All workflows", with a search field,
// Upload, a table of the records, and Close:
// - The table shows the listing that the plugin holds, the latest save first,
//   ten rows at first, and ten more each time it scrolls to its end. The
//   plugin lists the records again when the dialog opens.
// - The search field filters the records by their key and their owner,
//   ignoring case and accents, as core's searches do. The backend neither
//   searches nor pages.
// - Each row shows the record's key, with its owner before it if another user
//   owns it, and how long ago it was saved. It has Load, a link that opens the
//   record in a new tab, Download and Delete.
// - A row expands to the record's versions, each with its version and how
//   long ago it was saved, and the same four. The open version has no Load and
//   no Delete, and the latest version no Delete, since the storage API refuses
//   to delete it.
// - Delete shows on the user's own records and their versions alone, and asks
//   first, in a dialog of blockr.ui.
// - A record's row has a checkbox that selects the record, and the header's
//   checkbox selects every record that the search leaves. A version's row has
//   no checkbox. The selection downloads the records that it holds, and
//   deletes those of them that the user owns.
// - Upload adds records from files.
// If the backend cannot save, the dialog leaves out Upload and Delete.
// The dialog closes when the user closes it, when Load opens a record, and
// when the next board opens.

import type { ReactElement } from "react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { TableLoadMoreItem } from "react-aria-components";
import type { Selection } from "react-aria-components";
import { Button, Cell, Column, FileTrigger, Icon, Row, SearchField, Table, TableBody, TableHeader, useFilter } from "@blockr/ui";
import type { Version } from "../client/index.ts";
import { ChevronDown, ChevronRight, Upload } from "../icons/index.ts";
import { ago, recordLabel } from "../labels/index.ts";
import { openOverlay, StorageDialog, TABLE_BOX, TABLE_HEADER } from "../overlay/index.ts";
import { Actions, ConfirmDelete, ICON_BUTTON, usePages } from "./parts.tsx";
import type { Deleting } from "./parts.tsx";
import { sameRecord } from "./source.ts";
import type { Listed, ListedVersion, RecordName, RecordsSource, RecordsState } from "./source.ts";

/**
 * Opens the dialog of records at the end of the document's body, and resolves
 * once it closes: when the user closes it, when Load opens a record, or when
 * the signal aborts.
 */
export function openRecords(source: RecordsSource, signal?: AbortSignal, doc: Document = document): Promise<void> {
  return openOverlay<undefined>(
    (close) => (
      <Records
        source={source}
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

// The id of a record's row, and of a version's row, which no two rows share.
function recordId(record: RecordName): string {
  return JSON.stringify([record.owner, record.key]);
}
function versionId(record: RecordName, version: Version): string {
  return JSON.stringify([record.owner, record.key, version]);
}

// A record's versions, as they came, or "failed" if they did not load.
type Versions = "failed" | readonly ListedVersion[];

// The rows of the table, a record's or a version's, or one that says why a
// record's versions do not show.
type Line =
  | { readonly kind: "record"; readonly id: string; readonly record: Listed }
  | { readonly kind: "version"; readonly id: string; readonly record: Listed; readonly version: ListedVersion; readonly latest: boolean }
  | { readonly kind: "note"; readonly id: string; readonly text: string };

// The dialog, which calls `onClose` when it closes.
function Records({ source, onClose }: { readonly source: RecordsSource; readonly onClose: () => void }): ReactElement {
  const state = useSyncExternalStore(source.subscribe, source.state);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Selection>(new Set());
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  // The versions of each record that the dialog asked for, once they came.
  const [versions, setVersions] = useState<ReadonlyMap<string, Versions>>(new Map());
  // The records whose versions the dialog asked for, so that it asks once for
  // a record that expands.
  const asked = useRef(new Set<string>());
  const [deleting, setDeleting] = useState<Deleting | undefined>(undefined);
  const [uploading, setUploading] = useState(false);

  const { records, user, open } = state;
  // The records that the search leaves, in the order of the listing: those
  // whose name, key or owner holds the query, without the spaces around it,
  // by React Aria's filter. An empty query leaves every record.
  const { contains } = useFilter({ sensitivity: "base" });
  const matches = useMemo(() => {
    const all = records ?? [];
    const q = query.trim();
    if (q === "") return all;
    return all.filter((record) => (record.name !== undefined && contains(record.name, q)) || contains(record.key, q) || contains(record.owner, q));
  }, [records, query, contains]);
  const pages = usePages(matches.length);
  const rows = matches.slice(0, pages.shown);
  const owned = (record: RecordName): boolean => record.owner === user;
  const saves = state.saving;

  // Asks for the versions of the record, and keeps the reply until the
  // dialog asks again. The versions that came before show until then.
  const ask = useCallback(
    (record: RecordName) => {
      const id = recordId(record);
      asked.current.add(id);
      source.recordVersions(record).then(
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

  // The records that the selection holds, all that the search leaves if the
  // user selected every row.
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

  function changeSearch(value: string): void {
    setQuery(value);
    pages.reset();
    setSelected(new Set());
  }

  // React Aria turns a selection of every row into the rows of the table, less
  // the one that the user unchecks. The selection keeps the records that the
  // table does not show yet instead. The header's checkbox clears the
  // selection, which React Aria passes as no row at all.
  function changeSelection(keys: Selection): void {
    if (keys !== "all" && keys.size > 0 && selected === "all") {
      const unchecked = new Set(rows.map(recordId).filter((id) => !keys.has(id)));
      setSelected(new Set(matches.map(recordId).filter((id) => !unchecked.has(id))));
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

  async function remove(confirmed: Deleting): Promise<void> {
    if (confirmed.kind === "version") {
      if (await source.deleteVersion(confirmed.record, confirmed.version)) ask(confirmed.record);
      return;
    }
    const gone = confirmed.kind === "record" ? [confirmed.record] : confirmed.records;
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
    <StorageDialog title="All workflows" wide onClose={onClose}>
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
      <div style={TABLE_BOX}>
        <Table aria-label="Workflows" selectionMode="multiple" selectedKeys={selected} onSelectionChange={changeSelection}>
          <TableHeader style={TABLE_HEADER}>
            <Column isRowHeader>Workflow</Column>
            <Column>Saved</Column>
            <Column aria-label="Actions" />
          </TableHeader>
          <TableBody renderEmptyState={() => empty(state, query)}>
            {lines.map((line) => {
              if (line.kind === "note") {
                return (
                  <Row key={line.id} id={line.id} unselectable>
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
                        <span style={LINES}>
                          {record.name ?? label}
                          {record.name === undefined ? null : <span style={KEY}>{label}</span>}
                        </span>
                      </span>
                    </Cell>
                    <Cell>{ago(record.saved, state.now)}</Cell>
                    <Cell>
                      <Actions
                        what={label}
                        load={() => {
                          load(record);
                        }}
                        busy={state.busy}
                        link={source.link(record)}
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
                <Row key={line.id} id={line.id} textValue={label} unselectable>
                  <Cell>
                    <span style={NESTED}>{current ? `${label} (Current)` : label}</span>
                  </Cell>
                  <Cell>{ago(version.saved, state.now)}</Cell>
                  <Cell>
                    <Actions
                      what={`version ${version.version} of ${recordLabel(record, user)}`}
                      load={
                        current
                          ? undefined
                          : () => {
                              load(record, version.version);
                            }
                      }
                      busy={state.busy}
                      link={source.link(record, version.version)}
                      download={() => source.downloadVersion(record, version.version)}
                      remove={
                        saves && owned(record) && !current && !latest
                          ? () => {
                              setDeleting({ kind: "version", record, version: version.version });
                            }
                          : undefined
                      }
                    />
                  </Cell>
                </Row>
              );
            })}
            {pages.more === undefined ? null : <TableLoadMoreItem onLoadMore={pages.more} scrollOffset={0} />}
          </TableBody>
        </Table>
      </div>
      <ConfirmDelete
        deleting={deleting}
        user={user}
        onDelete={(confirmed) => {
          void remove(confirmed);
        }}
        onClose={() => {
          setDeleting(undefined);
        }}
      />
    </StorageDialog>
  );
}

// What the table says if it shows no row.
function empty(state: RecordsState, query: string): string {
  if (state.records === undefined) {
    if (state.listing) return "Listing the workflows…";
    return state.failed === undefined ? "The workflows could not be listed." : `The workflows could not be listed. ${state.failed}`;
  }
  if (state.records.length === 0) return "No workflows saved yet.";
  return `No workflow matches “${query.trim()}”.`;
}

// The look of the dialog's own parts: the bars above the table, which hold
// the search field and Upload, and what the selection does, the name of a
// record with the button that expands its row, and the rows below a record's.
// A record's row gives the name of its board above its key, which shows as a
// muted line, as the workflows menu gives a row's tooltip in the dock and in
// core's basic frontend. A record without a name shows its key alone, as for
// a pin that another tool wrote.
const BAR = { display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "0.75rem" } as const;
const GROW = { flex: 1 } as const;
const NAME = { display: "inline-flex", alignItems: "center", gap: "0.25rem" } as const;
const LINES = { display: "flex", flexDirection: "column" } as const;
const KEY = { fontSize: "0.75rem", color: "var(--bk-color-muted-foreground)" } as const;
const NESTED = { paddingLeft: "1.75rem" } as const;
