// The dialogs of Record storage: the dialog of records, which "All workflows…"
// opens, and the dialog of versions, which "All versions…" opens, with what
// they ask of the plugin.

export { openRecords, search } from "./records.tsx";
export { sameRecord } from "./source.ts";
export type { Listed, ListedVersion, RecordName, RecordsSource, RecordsState } from "./source.ts";
export { openVersions } from "./versions.tsx";
