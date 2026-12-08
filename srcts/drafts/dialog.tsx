// The drafts dialog, which the drafts button opens, and which lists the drafts
// that wait, the latest first, each with Restore and Discard, as Drafts in
// the browser has it
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.4#the-drafts-button-and-its-dialog).
// It is a modal dialog of blockr.ui, "Recover drafts", as today's is, with a
// table whose rows name each draft and say how long ago it was written:
// - Restore closes the dialog, and the plugin opens the draft's board.
//   Restore greys out while the plugin saves or opens a board.
// - Discard deletes the draft, and the dialog closes once no draft is left.
// It closes as the user presses Close or Escape, and as the board that it was
// opened for ends.

import type { ReactElement } from "react";
import { useEffect, useReducer } from "react";
import { Button, Cell, Column, Dialog, Heading, Modal, Row, Table, TableBody, TableHeader, Text } from "@blockr/ui";
import { openOverlay } from "../overlay/index.ts";

/** A row of the drafts dialog. */
export interface DraftRow {
  /** The draft's id. */
  readonly id: string;
  /**
   * The draft's record by its key, with its owner before it where another
   * user owns it, or else the board's name.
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
  // The dialog's Close button passes its press event to `onClose`, which the
  // promise must not resolve with.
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

// The dialog, which calls `onClose` as it closes.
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
    <Modal
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <Dialog>
        <Heading slot="title" style={TITLE}>
          Recover drafts
        </Heading>
        <Text elementType="p">These boards hold changes that were never saved.</Text>
        <Table aria-label="Drafts">
          <TableHeader>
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
        <div style={BUTTONS}>
          <Button variant="secondary" onPress={onClose}>
            Close
          </Button>
        </div>
      </Dialog>
    </Modal>
  );
}

// The title, as the key chooser draws its title, the buttons of a row, side by
// side, and the button that closes the dialog, at its end.
const TITLE = { margin: 0, fontSize: "1.125rem", fontWeight: 600 } as const;
const ACTIONS = { display: "flex", justifyContent: "flex-end", gap: "0.5rem" } as const;
const BUTTONS = { display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "1rem" } as const;
