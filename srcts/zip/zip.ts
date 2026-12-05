// The zip file in which Download gives several records of the dialog of
// records, which the browser builds itself
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-dialogs).
// The library fflate writes it, with each file compressed, since a JSON board
// compresses well. The build bundles fflate into the package's vendor file,
// and leaves each import of fflate an import of that file (../build/build.ts).

import { strToU8, zipSync } from "fflate";
import type { ZipOptions, Zippable } from "fflate";

/** A file of a zip file. */
export interface ZipEntry {
  /**
   * The file's path in the zip file, with `/` between folders, as
   * `john/q3-cohorts.json`.
   */
  readonly name: string;
  /** The file's text, which the zip file holds as UTF-8. */
  readonly text: string;
  /** When the file was last changed, in the browser's time zone. */
  readonly modified: Date;
}

/**
 * The zip file that holds the files, in order, as a Blob of the type
 * `application/zip`.
 * A zip file holds the times from 1980 to 2099 alone, so a file whose time is
 * outside them, or no time at all, takes the time now.
 */
export function zip(entries: readonly ZipEntry[]): Blob {
  const files: Zippable = Object.fromEntries(
    entries.map((entry): [string, [Uint8Array, ZipOptions]] => {
      const year = entry.modified.getFullYear();
      const time: ZipOptions = year >= 1980 && year <= 2099 ? { mtime: entry.modified } : {};
      return [entry.name, [strToU8(entry.text), time]];
    }),
  );
  return new Blob([zipSync(files)], { type: "application/zip" });
}

/**
 * Has the browser download the files as a zip file of the name given, as
 * blockr.core's `download()` downloads a JSON file.
 * It reaches for `doc`, the page's document unless given, only as it runs.
 */
export function downloadZip(entries: readonly ZipEntry[], name: string, doc: Document = document): void {
  const url = URL.createObjectURL(zip(entries));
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
