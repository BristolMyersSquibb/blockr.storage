// How the plugin's dialogs open and close, and the look that they share.
// A dialog opens at the end of the document's body, and stays open until the
// user closes it or the next board opens.

export { openOverlay } from "./overlay.tsx";
export { StorageDialog, TABLE_BOX, TABLE_HEADER, TITLE } from "./dialog.tsx";
