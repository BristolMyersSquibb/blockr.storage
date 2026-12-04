// What the tests of the plugin share: a backend in memory, which speaks the
// storage API, and Record storage started on blockr.core's CoreApi for tests,
// with a stand-in for the key chooser.

export { memoryBackend } from "./backend.ts";
export type { MemoryBackend, StoredRecord, StoredVersion } from "./backend.ts";
export { before, boardText, ENDPOINT, FOLDER, helloWith, NOW, started, stopAll, USER } from "./started.ts";
export type { Chooser, Choosing, Started, StartedOptions } from "./started.ts";
