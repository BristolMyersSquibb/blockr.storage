// The URL that "New in a new tab" opens.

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
