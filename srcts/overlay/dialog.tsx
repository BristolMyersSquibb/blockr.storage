// The look that the plugin's dialogs share: a modal dialog of blockr.ui with
// its title and Close, and a table whose rows scroll under its header.
// The dialog of records, the dialog of versions, the drafts dialog and the
// sharing settings draw themselves with it.
// The key chooser draws a modal of its own, since it ends with Cancel and Save
// in a form, and takes the look of its title from here.

import type { ReactElement, ReactNode } from "react";
import { Button, Dialog, Heading, Modal } from "@blockr/ui";

/**
 * A dialog of Record storage's own: a modal dialog of blockr.ui with the title
 * given, what it holds, and Close at its end. It calls `onClose` when the user
 * presses Close or Escape, or clicks outside the dialog.
 * It is as wide as blockr.ui's modal, unless it is `wide`: a wide dialog may
 * grow to 48rem, for the columns of a table.
 */
export function StorageDialog({ title, wide = false, onClose, children }: { readonly title: string; readonly wide?: boolean; readonly onClose: () => void; readonly children: ReactNode }): ReactElement {
  return (
    <Modal
      isOpen
      isDismissable
      style={wide ? WIDE : undefined}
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
 * The look of a dialog's title, without the margin of a heading, in the size
 * and the weight that blockr.ui's AlertDialog gives its title.
 * The size is the theme variable `--bk-text-lg`, so a theme that sets the
 * variable sets the size of the title too.
 */
export const TITLE = { margin: 0, fontSize: "var(--bk-text-lg)", fontWeight: 600 } as const;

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
// A wide modal may grow beyond blockr.ui's default, for the tables' columns.
const WIDE = { maxWidth: "48rem" } as const;
const FOOT = { display: "flex", justifyContent: "flex-end", marginTop: "0.75rem" } as const;
