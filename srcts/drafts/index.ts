// The drafts of unsaved work in the browser's own storage, the locks that tell
// which page still writes each, and the dialog that lists those that wait.

export { showDrafts } from "./dialog.tsx";
export type { DraftRow, DraftsChoice } from "./dialog.tsx";
export { holdLock, lockedDrafts } from "./locks.ts";
export { draftStore, mintDraftId } from "./store.ts";
export type { Draft, DraftRecord, DraftStore } from "./store.ts";
