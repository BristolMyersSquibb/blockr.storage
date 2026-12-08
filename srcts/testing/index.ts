// What the tests of the plugin share: a backend in memory, which speaks the
// storage API, Record storage started on blockr.core's CoreApi for tests,
// with stand-ins for the key chooser, the drafts dialog, the sharing settings
// and the Web Locks API, and promises that a test settles itself.

export { KNOWN_GROUPS, KNOWN_USERS, memoryBackend } from "./backend.ts";
export { deferred } from "./deferred.ts";
export type { Deferred } from "./deferred.ts";
export type { MemoryBackend, StoredRecord, StoredShare, StoredVersion } from "./backend.ts";
export { before, boardText, ENDPOINT, FOLDER, helloWith, NOW, PAGE, started, stopAll, USER } from "./started.ts";
export type { Chooser, Choosing, DraftsDialog, DraftsDialogs, OpenSharing, Started, StartedOptions } from "./started.ts";
export { standInLocks } from "./locks.ts";
export type { StandInLocks } from "./locks.ts";
