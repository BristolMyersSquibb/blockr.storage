// The drafts dialog, which the drafts button opens, and which lists the drafts
// that wait, the latest first, each with Restore and Discard, as Drafts in
// the browser has it
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.4#the-drafts-button-and-its-dialog).
// It is a dialog of the plugin's own (../overlay/), titled "Recover drafts" as
// in today's stack.
// Its table has a row for each draft, which names the draft and says how long
// ago the plugin wrote it:
// - Restore closes the dialog, and the plugin opens the draft's board.
//   Restore greys out while the plugin saves or opens a board.
// - Discard deletes the draft, and the dialog closes once no draft is left.
// It closes as the user presses Close or Escape or clicks outside it, and as
// the board that it was opened for ends.

import type { ReactElement } from "react";
import { useEffect, useReducer } from "react";
import { Button, Cell, Column, Row, Table, TableBody, TableHeader, Text } from "@blockr/ui";
import { openOverlay, StorageDialog, TABLE_BOX, TABLE_HEADER } from "../overlay/index.ts";

/** A row of the drafts dialog. */
export interface DraftRow {
  /** The draft's id. */
  readonly id: string;
  /**
   * The draft's record by its key, with its owner before it if another user
   * owns it, or else the board's name.
   */
  readonly label: string;
  /** How long ago the plugin wrote the draft, as "5 mins ago". */
  readonly ago: string;
}

/** What the drafts dialog asks of the plugin. */
export interface DraftsChoice {
  /** The drafts that wait, the latest first. */
  rows(): readonly DraftRow[];
  /** Whether Restore greys out, as while the plugin saves or opens a board. */
  busy(): boolean;
  /**
   * Calls `fn` whenever the rows or busy() may have changed, until the
   * function that it returns runs.
   */
  subscribe(fn: () => void): () => void;
  /** Opens the draft's board, once the dialog has closed. */
  restore(id: string): void;
  /** Deletes the draft. */
  discard(id: string): void;
}

/**
 * Opens the drafts dialog at the end of the document's body, and resolves once
 * it closes: as the user closes it or restores a draft, once no draft is left,
 * or as the signal aborts.
 */
export function showDrafts(choice: DraftsChoice, signal?: AbortSignal, doc: Document = document): Promise<void> {
  // The dialog's Close button passes its press event to `onClose`.
  // The promise must not resolve with that event.
  return openOverlay<undefined>(
    (close) => (
      <DraftsDialog
        choice={choice}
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

function DraftsDialog({ choice, onClose }: { readonly choice: DraftsChoice; readonly onClose: () => void }): ReactElement {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  useEffect(() => choice.subscribe(redraw), [choice]);
  const rows = choice.rows();
  const busy = choice.busy();
  const empty = rows.length === 0;

  useEffect(() => {
    if (empty) onClose();
  }, [empty, onClose]);

  return (
    <StorageDialog title="Recover drafts" wide onClose={onClose}>
      <Text elementType="p">These boards hold changes that were never saved.</Text>
      <div style={TABLE_BOX}>
        <Table aria-label="Drafts">
          <TableHeader style={TABLE_HEADER}>
            <Column isRowHeader>Name</Column>
            <Column>Last modified</Column>
            <Column textValue="Actions">{""}</Column>
          </TableHeader>
          {/* React Aria keeps each row as it drew it for its item, and draws
              the rows again only as a value in `dependencies` changes. */}
          <TableBody items={rows} dependencies={[busy]}>
            {(row) => (
              <Row id={row.id} textValue={row.label}>
                <Cell>{row.label}</Cell>
                <Cell>{row.ago}</Cell>
                <Cell>
                  <div style={ACTIONS}>
                    <Button
                      isDisabled={busy}
                      onPress={() => {
                        onClose();
                        choice.restore(row.id);
                      }}
                    >
                      Restore
                    </Button>
                    <Button
                      variant="secondary"
                      onPress={() => {
                        choice.discard(row.id);
                      }}
                    >
                      Discard
                    </Button>
                  </div>
                </Cell>
              </Row>
            )}
          </TableBody>
        </Table>
      </div>
    </StorageDialog>
  );
}

// The buttons of a row, side by side.
const ACTIONS = { display: "flex", justifyContent: "flex-end", gap: "0.5rem" } as const;
