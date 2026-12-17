// The dialog of versions, a dialog of Record storage's own, which "All
// versions…" opens from the version history
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-dialogs).
// It is a modal dialog of blockr.ui, "All versions of" the open record, with a
// table of the record's versions, and Close:
// - The table shows the versions that the plugin holds, the latest first, ten
//   rows at first, and ten more each time it scrolls to its end. The plugin
//   lists the versions again when the dialog opens.
// - Each row shows the version and how long ago it was saved. It has Load, a
//   link that opens the version in a new tab, Download and Delete. The open
//   version has no Load and no Delete, and the latest version no Delete, since
//   the storage API refuses to delete it.
// - Delete shows if the user owns the record, and asks first, in a dialog of
//   blockr.ui.
// If the backend cannot save, the dialog leaves out Delete.
// The dialog closes when the user closes it, when Load opens a version, and
// when the next board opens.

import type { ReactElement } from "react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { TableLoadMoreItem } from "react-aria-components";
import { Cell, Column, Row, Table, TableBody, TableHeader } from "@blockr/ui";
import type { Version } from "../client/index.ts";
import { ago, recordLabel } from "../labels/index.ts";
import { openOverlay, StorageDialog, TABLE_BOX, TABLE_HEADER } from "../overlay/index.ts";
import { Actions, ConfirmDelete, usePages } from "./parts.tsx";
import type { Deleting } from "./parts.tsx";
import type { RecordsSource } from "./source.ts";

/**
 * Opens the dialog of versions of the open record at the end of the
 * document's body, and resolves once it closes: when the user closes it, when
 * Load opens a version, or when the signal aborts.
 */
export function openVersions(source: RecordsSource, signal?: AbortSignal, doc: Document = document): Promise<void> {
  return openOverlay<undefined>(
    (close) => (
      <Versions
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

// The dialog, which calls `onClose` when it closes.
function Versions({ source, onClose }: { readonly source: RecordsSource; readonly onClose: () => void }): ReactElement | null {
  const state = useSyncExternalStore(source.subscribe, source.state);
  const [deleting, setDeleting] = useState<Deleting | undefined>(undefined);
  const { open, user } = state;
  const versions = state.versions ?? [];
  const pages = usePages(versions.length);

  // The dialog closes if no record is open any longer.
  useEffect(() => {
    if (open === undefined) onClose();
  }, [open, onClose]);
  if (open === undefined) return null;

  const label = recordLabel(open, user);
  // Delete shows if the backend saves and the user owns the record.
  const deletes = state.saving && open.owner === user;
  const load = (version: Version): void => {
    onClose();
    source.load(open, version);
  };

  return (
    <StorageDialog title={`All versions of ${label}`} wide onClose={onClose}>
      <div style={TABLE_BOX}>
        <Table aria-label="Versions">
          <TableHeader style={TABLE_HEADER}>
            <Column isRowHeader>Version</Column>
            <Column>Saved</Column>
            <Column aria-label="Actions" />
          </TableHeader>
          <TableBody renderEmptyState={() => (state.listingVersions ? "Listing the versions…" : "The versions did not load.")}>
            {versions.slice(0, pages.shown).map((version, i) => {
              const current = version.version === open.version;
              const latest = i === 0;
              const text = `Version ${version.version}`;
              return (
                <Row key={version.version} id={version.version} textValue={text}>
                  <Cell>{current ? `${text} (Current)` : text}</Cell>
                  <Cell>{ago(version.saved, state.now)}</Cell>
                  <Cell>
                    <Actions
                      what={`version ${version.version} of ${label}`}
                      load={
                        current
                          ? undefined
                          : () => {
                              load(version.version);
                            }
                      }
                      busy={state.busy}
                      link={source.link(open, version.version)}
                      download={() => source.downloadVersion(open, version.version)}
                      remove={
                        deletes && !current && !latest
                          ? () => {
                              setDeleting({ kind: "version", record: open, version: version.version });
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
          if (confirmed.kind === "version") void source.deleteVersion(confirmed.record, confirmed.version);
        }}
        onClose={() => {
          setDeleting(undefined);
        }}
      />
    </StorageDialog>
  );
}
