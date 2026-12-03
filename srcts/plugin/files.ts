// What the controls hand the browser: a board to download, and the URL that
// "New in a new tab" opens.

// Has the browser download the text as a JSON file of the name given, as core's
// own storage plugin downloads a board.
export function download(text: string, name: string, doc: Document): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = doc.createElement("a");
  link.href = url;
  link.download = name;
  link.hidden = true;
  doc.body.append(link);
  link.click();
  link.remove();
  // The download has started once click() returns.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}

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
