// TypeDoc writes the reference of the TypeScript of blockr.storage into
// vignettes/articles/typescript, as Markdown pages that pkgdown builds into
// articles of its site, with the options that blockr.ui offers every package
// as `@blockr/ui/docs`.
// Run: npm run docs

import { typedocOptions } from "@blockr/ui/docs";
import type { Reference } from "@blockr/ui/docs";

// The entries of the client, each with the pages of its reference.
// Each page documents related declarations, as a page of the R reference
// documents related functions.
// TypeDoc warns about an export that no page holds, and about a name here
// that the entry does not export.
const reference: Reference = {
  "srcts/client": {
    source: "srcts/client/index.ts",
    pages: {
      "The client": [
        {
          title: "Storage client",
          description:
            "The client of the storage API, which the plugin makes from R's reply to its request `backend`, " +
            "the version of the storage API that it speaks, and the error with which its methods reject.",
          members: {
            Client: ["createStorageClient", "StorageClient", "Backend", "API_VERSION"],
            Failures: ["StorageError", "Code"],
          },
        },
      ],
      "Args and replies": [
        {
          title: "Records and versions",
          description: "What names a record and a version, the JSON board that a version holds, and the empty args and reply.",
          members: ["Owner", "Key", "Version", "Time", "Board", "Empty"],
        },
        {
          title: "The backend and its user",
          description: "The replies of `capabilities` and `user`.",
          members: ["CapabilitiesReply", "UserReply"],
        },
        {
          title: "Listing and reading",
          description: "The args and the replies of `list_records`, `record_versions` and `read_version`.",
          members: ["ListRecordsReply", "RecordVersionsArgs", "RecordVersionsReply", "ReadVersionArgs", "ReadVersionReply"],
        },
        {
          title: "Saving",
          description:
            "The args and the replies of `suggest_key`, `create_record`, `add_version`, `delete_version` and `delete_record`, " +
            "which the capability `saving` gives.",
          members: [
            "SuggestKeyArgs",
            "SuggestKeyReply",
            "CreateRecordArgs",
            "CreateRecordReply",
            "AddVersionArgs",
            "AddVersionReply",
            "DeleteVersionArgs",
            "DeleteRecordArgs",
          ],
        },
        {
          title: "Sharing",
          description:
            "The args and the replies of `access` and `set_access`, which the capability `visibility` gives, " +
            "of `share` and `unshare`, which `sharing` gives, and of `find_users` and `find_groups`, " +
            "which `user_discovery` and `group_discovery` give.",
          members: [
            "Principal",
            "Access",
            "AccessArgs",
            "AccessReply",
            "SetAccessArgs",
            "ShareArgs",
            "UnshareArgs",
            "FindUsersArgs",
            "FindUsersReply",
            "FindGroupsArgs",
            "FindGroupsReply",
          ],
        },
      ],
    },
  },
};

export default typedocOptions({ reference });
