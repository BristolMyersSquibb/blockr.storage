// What the dialog of records and the dialog of versions share: the modal
// dialog with its title and Close, how many rows the table shows, the look of
// the table's box and of its header, the actions of a row, and the dialog
// that asks before a delete.

import type { ReactElement, ReactNode } from "react";
import { useCallback, useState } from "react";
import { AlertDialog, Button, Dialog, Heading, Icon, Link, Modal, Tooltip, TooltipTrigger } from "@blockr/ui";
import type { Owner, Version } from "../client/index.ts";
import { Download, SquareArrowUpRightExit, Trash } from "../icons/index.ts";
import { recordLabel } from "../labels/index.ts";
import type { RecordName } from "./source.ts";

/**
 * A dialog of Record storage's own: a modal dialog of blockr.ui with the title
 * given, what it holds, and Close at its end. It calls `onClose` when the user
 * presses Close or Escape, or clicks outside the dialog.
 */
export function StorageDialog({ title, onClose, children }: { readonly title: string; readonly onClose: () => void; readonly children: ReactNode }): ReactElement {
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
          {title}
        </Heading>
        {children}
        <div style={FOOT}>
          <Button variant="secondary" onPress={onClose}>
            Close
          </Button>
        </div>
      </Dialog>
    </Modal>
  );
}

// How many rows a table shows at first, and how many more each time it
// scrolls to its end.
const PAGE = 10;

/** How many rows of a table show. */
export interface Pages {
  /** How many rows show. */
  readonly shown: number;
  /** Shows ten more rows, or undefined if every row shows. */
  readonly more: (() => void) | undefined;
  /** Shows ten rows again, as at first. */
  readonly reset: () => void;
}

/**
 * How many of the rows given show in a table: ten at first, and ten more each
 * time the table scrolls to its end.
 * The table's body ends with React Aria's `TableLoadMoreItem` while some rows
 * do not show, which calls `more` as it comes into view at the end of the
 * rows, `scrollOffset` 0.
 * React Aria watches it anew each time the rows change, so ten more show at
 * once while the rows do not fill the table's box.
 */
export function usePages(rows: number): Pages {
  const [shown, setShown] = useState(PAGE);
  const more = useCallback(() => {
    setShown((was) => was + PAGE);
  }, []);
  const reset = useCallback(() => {
    setShown(PAGE);
  }, []);
  return { shown, more: shown < rows ? more : undefined, reset };
}

/**
 * The actions of a row: Load, which closes the dialog and opens the record in
 * place, the link that opens it in a new tab, Download and Delete, each of
 * them if the row has it. The row's text that `what` gives names each action
 * for assistive technology.
 */
export function Actions({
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

/**
 * The delete that a dialog asks the user to confirm: of a record, of a
 * version, or of the records of the selection that the user owns, with the
 * count of records that the selection holds.
 */
export type Deleting =
  | { readonly kind: "record"; readonly record: RecordName }
  | { readonly kind: "version"; readonly record: RecordName; readonly version: Version }
  | { readonly kind: "selection"; readonly records: readonly RecordName[]; readonly selected: number };

/**
 * The dialog of blockr.ui that asks before a delete, which shows while a
 * delete waits for the user. It calls `onDelete` when the user confirms the
 * delete, and `onClose` when it closes.
 */
export function ConfirmDelete({
  deleting,
  user,
  onDelete,
  onClose,
}: {
  readonly deleting: Deleting | undefined;
  readonly user: Owner | undefined;
  readonly onDelete: (deleting: Deleting) => void;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <Modal
      isOpen={deleting !== undefined}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      {deleting === undefined ? null : (
        <AlertDialog
          title={deleteTitle(deleting)}
          variant="destructive"
          actionLabel="Delete"
          onAction={() => {
            onDelete(deleting);
          }}
        >
          {deleteText(deleting, user)}
        </AlertDialog>
      )}
    </Modal>
  );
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
  if (deleting.kind === "version") return `Delete version ${deleting.version} of ${recordLabel(deleting.record, user)}? ${after}`;
  const n = deleting.records.length;
  const these = n === 1 ? "1 workflow and all its versions" : `${String(n)} workflows and all their versions`;
  if (n === deleting.selected) return `Delete ${these}? ${after}`;
  const others = deleting.selected - n;
  const stay = others === 1 ? "The other selected workflow belongs to another user and stays." : `The other ${String(others)} selected workflows belong to other users and stay.`;
  return `Delete ${these}? ${stay} ${after}`;
}

// The dialogs' look. The plugin builds no stylesheet of its own, so the parts
// that blockr.ui's components leave to their caller take inline styles.
// The modal is wider than blockr.ui's default, for the table's columns.
const MODAL = { maxWidth: "48rem" } as const;
const TITLE = { margin: 0, fontSize: "1.125rem", fontWeight: 600 } as const;
const ACTIONS = { display: "inline-flex", alignItems: "center", gap: "0.25rem" } as const;
const SMALL = { paddingBlock: "0.125rem", paddingInline: "0.5rem", fontSize: "0.8125rem" } as const;
const ICON_LINK = { display: "inline-flex", padding: "0.25rem" } as const;
const FOOT = { display: "flex", justifyContent: "flex-end", marginTop: "0.75rem" } as const;

/** The look of a button that shows an icon alone. */
export const ICON_BUTTON = { padding: "0.25rem" } as const;

/**
 * The look of the box that holds a dialog's table, below what stays in place
 * above it, such as the search field.
 * The box lays out the box of blockr.ui's table as a flex item.
 * A flex item that scrolls may shrink below the height of what it holds.
 * So the box of blockr.ui's table grows no taller than this box, and the rows
 * scroll in it, under the table's header.
 */
export const TABLE_BOX = { display: "flex", flexDirection: "column", maxHeight: "min(60vh, 28rem)", marginTop: "0.75rem" } as const;

/**
 * The look of the header of a dialog's table.
 * The header stays in view while the rows scroll under it, and blockr.ui
 * paints it in the colour of a card.
 * A dialog's table sits on the dialog's colour, `--bk-color-popover`, so its
 * header takes that colour.
 */
export const TABLE_HEADER = { backgroundColor: "var(--bk-color-popover)" } as const;
