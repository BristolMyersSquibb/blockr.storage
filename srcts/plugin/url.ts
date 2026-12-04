// The URLs that "New in a new tab" and the links of the dialog of records
// open.

import type { Key, Owner, Version } from "../client/index.ts";

// The query parameters of a URL that name a record, as today's
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-url).
const RECORD_PARAMS = ["id", "user", "version"];

// The page's URL without a record: without the query parameters that name
// one, and with every other, such as the dock's `view`.
export function withoutRecord(href: string): string {
  const url = new URL(href);
  for (const name of RECORD_PARAMS) url.searchParams.delete(name);
  return url.href;
}

// The page's URL with the record in its query, and every other query
// parameter kept: `id` names the record's key, `user` its owner where the
// owner is not the user, and `version` the version where one is given
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-url).
// Where the plugin does not know the user, the URL names every record's owner.
export function withRecord(href: string, record: { readonly owner: Owner; readonly key: Key }, user: Owner | undefined, version?: Version): string {
  const url = new URL(withoutRecord(href));
  url.searchParams.set("id", record.key);
  if (record.owner !== user) url.searchParams.set("user", record.owner);
  if (version !== undefined) url.searchParams.set("version", version);
  return url.href;
}
