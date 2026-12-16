// The look that every dialog of the plugin shares: a modal dialog of
// blockr.ui with its title and Close, and a table whose rows scroll under its
// header. The dialog of records, the dialog of versions and the drafts dialog
// draw themselves with it.

import type { ReactElement, ReactNode } from "react";
import { Button, Dialog, Heading, Modal } from "@blockr/ui";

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

// The dialog's look.
// The plugin does not build a stylesheet of its own, so the parts that
// blockr.ui's components leave to their caller take inline styles.
// The modal is wider than blockr.ui's default, for the tables' columns.
const MODAL = { maxWidth: "48rem" } as const;
const TITLE = { margin: 0, fontSize: "1.125rem", fontWeight: 600 } as const;
const FOOT = { display: "flex", justifyContent: "flex-end", marginTop: "0.75rem" } as const;
