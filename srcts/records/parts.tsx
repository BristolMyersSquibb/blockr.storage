// What the dialog of records and the dialog of versions share: the modal
// dialog with its title and Close, the box that holds the table and shows ten
// more rows each time the table's end comes into view, the look of the
// table's header, the actions of a row, and the dialog that asks before a
// delete.

import type { ReactElement, ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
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

// How many rows a table shows at first, and how many more each time its end
// comes into view.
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
 * How many of the rows given show in the table that `Scrolling` holds: ten at
 * first, and ten more each time the table's end comes into view.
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
 * The box that holds a table, below what stays in place above it, and sets
 * how tall the table may grow.
 * The rows scroll in the box of blockr.ui's table, under the table's header.
 * The box shows more of the rows, as `usePages()` counts them, each time the
 * rows end at most 48px below the bottom of the box of blockr.ui's table.
 * So it shows more at once if the rows do not fill that box, and otherwise
 * once the user scrolls near their end.
 */
export function Scrolling({ pages, children }: { readonly pages: Pages; readonly children: ReactNode }): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const { shown, more } = pages;
  useEffect(() => {
    const own = box.current;
    if (more === undefined || own === null) return;
    // Once the check has asked for more rows, it asks no more: the effect
    // runs again once they show.
    let asked = false;
    const check = (): void => {
      const rows = own.querySelector("table")?.parentElement ?? null;
      if (asked || rows === null || rows.scrollHeight - rows.scrollTop - rows.clientHeight > NEAR) return;
      asked = true;
      more();
    };
    // React Aria draws the rows only after this effect runs.
    // The observer reports once the browser has laid them out, and again each
    // time this box changes size, as when the rows that do not fill it grow
    // or shrink.
    const sizes = new ResizeObserver(check);
    sizes.observe(own);
    // A scroll event does not bubble, so this box listens for it in the
    // capture phase, as it passes down to the box of blockr.ui's table.
    own.addEventListener("scroll", check, { capture: true, passive: true });
    return () => {
      sizes.disconnect();
      own.removeEventListener("scroll", check, { capture: true });
    };
  }, [more, shown]);
  return (
    <div ref={box} style={BOX}>
      {children}
    </div>
  );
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
// The table sits in a box of its own, below what stays in place above it,
// such as the search field.
// The box lays out the box of blockr.ui's table as a flex item.
// A flex item that scrolls may shrink below the height of what it holds.
// So the box of blockr.ui's table grows no taller than this box, and the
// rows scroll in it.
// The table's header stays at the top of that box.
const BOX = { display: "flex", flexDirection: "column", maxHeight: "min(60vh, 28rem)", marginTop: "0.75rem" } as const;
// Ten more rows show once the rows end at most this many pixels below the
// bottom of the box of blockr.ui's table.
const NEAR = 48;
const ACTIONS = { display: "inline-flex", alignItems: "center", gap: "0.25rem" } as const;
const SMALL = { paddingBlock: "0.125rem", paddingInline: "0.5rem", fontSize: "0.8125rem" } as const;
const ICON_LINK = { display: "inline-flex", padding: "0.25rem" } as const;
const FOOT = { display: "flex", justifyContent: "flex-end", marginTop: "0.75rem" } as const;

/** The look of a button that shows an icon alone. */
export const ICON_BUTTON = { padding: "0.25rem" } as const;

/**
 * The look of the header of a dialog's table.
 * The header stays in view while the rows scroll under it, and blockr.ui
 * paints it in the colour of a card.
 * A dialog's table sits on the dialog's colour, `--bk-color-popover`, so its
 * header takes that colour.
 */
export const TABLE_HEADER = { backgroundColor: "var(--bk-color-popover)" } as const;
