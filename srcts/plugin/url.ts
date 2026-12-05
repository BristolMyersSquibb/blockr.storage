// The page's URL, which names the open record in the query parameters `id`,
// `user` and `version`, as today's does
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-url).
// The plugin reads and writes these three alone, and keeps every other
// parameter, such as the dock's `view`, and those of today's URLs that the
// plugin no longer reads, such as `board_name`, `new` and `recover`.

import type { Key, Owner, Version } from "../client/index.ts";

/**
 * A record as a URL names it: by its key, and by its owner and its version
 * if the URL names them.
 */
export interface NamedRecord {
  /** The record's key, in `id`. */
  readonly key: Key;
  /** The record's owner, in `user`. */
  readonly owner?: Owner;
  /** The record's version, in `version`. */
  readonly version?: Version;
}

// The query parameters that name a record, each with the member of
// NamedRecord that it holds.
const RECORD_PARAMS = [
  ["id", "key"],
  ["user", "owner"],
  ["version", "version"],
] as const;

/**
 * The record that the URL names, or undefined if it names none, as a URL
 * without `id` does. An empty parameter counts as missing.
 */
export function namedRecord(href: string): NamedRecord | undefined {
  const params = new URL(href).searchParams;
  const key = given(params.get("id"));
  if (key === undefined) return undefined;
  const owner = given(params.get("user"));
  const version = given(params.get("version"));
  return { key, ...(owner === undefined ? {} : { owner }), ...(version === undefined ? {} : { version }) };
}

/**
 * The URL with the record given in `id`, `user` and `version`, each left out
 * if the record lacks it, and with every other parameter as it was.
 * Without a record, the URL holds none of the three.
 * If the URL names that record already, it comes back as it was given.
 */
export function withRecord(href: string, record: NamedRecord | undefined): string {
  const url = new URL(href);
  const wanted = (member: keyof NamedRecord): string | undefined => record?.[member];
  if (RECORD_PARAMS.every(([name, member]) => given(url.searchParams.get(name)) === wanted(member))) return href;
  for (const [name, member] of RECORD_PARAMS) {
    const value = wanted(member);
    if (value === undefined) url.searchParams.delete(name);
    else url.searchParams.set(name, value);
  }
  return url.href;
}

/**
 * The URL without a record, as "New in a new tab" opens it: without `id`,
 * `user` and `version`, and with every other parameter.
 */
export function withoutRecord(href: string): string {
  return withRecord(href, undefined);
}

// The value of a query parameter, or undefined if it is missing or empty.
function given(value: string | null): string | undefined {
  return value === null || value === "" ? undefined : value;
}
