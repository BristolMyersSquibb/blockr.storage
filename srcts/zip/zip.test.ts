// The zip file that Download gives for several records. The tests read it back
// with fflate, which wrote it, and read each file's time from its local header,
// as a reader of zip files does.

import { strFromU8, unzipSync } from "fflate";
import { afterEach, describe, expect, test, vi } from "vitest";
import { downloadZip, zip } from "./index.ts";
import type { ZipEntry } from "./index.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

// The files of a zip file, by their names, in order, with their texts.
async function unzipped(blob: Blob): Promise<[string, string][]> {
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  return Object.entries(files).map(([name, data]) => [name, strFromU8(data)]);
}

// The time of the first file, as its local header holds it in the format of
// MS-DOS, by its parts: the year, month, day, hours, minutes and seconds, the
// seconds in steps of two.
async function firstTime(blob: Blob): Promise<number[]> {
  const view = new DataView(await blob.arrayBuffer());
  const time = view.getUint16(10, true);
  const date = view.getUint16(12, true);
  return [(date >> 9) + 1980, (date >> 5) & 15, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2];
}

const MODIFIED = new Date(2026, 10, 6, 9, 24, 31);

describe("zip()", () => {
  test("holds each file under its name, in order, with its text, a name with folders included", async () => {
    const entries: ZipEntry[] = [
      { name: "sales-review.json", text: '{"board":1}\n', modified: MODIFIED },
      { name: "john/q3-cohorts.json", text: '{"board":2}\n', modified: MODIFIED },
      { name: "empty.json", text: "", modified: MODIFIED },
    ];

    const blob = zip(entries);

    expect(blob.type).toBe("application/zip");
    expect(await unzipped(blob)).toEqual([
      ["sales-review.json", '{"board":1}\n'],
      ["john/q3-cohorts.json", '{"board":2}\n'],
      ["empty.json", ""],
    ]);
  });

  test("holds a name and a text beyond ASCII as UTF-8", async () => {
    const blob = zip([{ name: "jürgen/übersicht-é.json", text: '{"name":"Übersicht ✓"}', modified: MODIFIED }]);

    expect(await unzipped(blob)).toEqual([["jürgen/übersicht-é.json", '{"name":"Übersicht ✓"}']]);
  });

  test("compresses each file", async () => {
    const text = JSON.stringify({ blocks: Array.from({ length: 200 }, (_, i) => ({ id: `block-${String(i)}`, class: "filter_block" })) });

    const blob = zip([{ name: "big.json", text, modified: MODIFIED }]);

    expect(blob.size).toBeLessThan(text.length / 5);
    expect(await unzipped(blob)).toEqual([["big.json", text]]);
  });

  test("holds the time of each file, in the browser's time zone", async () => {
    expect(await firstTime(zip([{ name: "a.json", text: "", modified: MODIFIED }]))).toEqual([2026, 11, 6, 9, 24, 30]);
  });

  test.each([
    ["before 1980", new Date(1970, 0, 1)],
    ["after 2099", new Date(2100, 0, 1)],
    ["that is no time", new Date("not a time")],
  ])("gives a file whose time is %s the time now", async (_, modified) => {
    vi.useFakeTimers({ now: MODIFIED, toFake: ["Date"] });
    try {
      expect(await firstTime(zip([{ name: "a.json", text: "", modified }]))).toEqual([2026, 11, 6, 9, 24, 30]);
    } finally {
      vi.useRealTimers();
    }
  });

  test("holds no file where it is given none", async () => {
    expect(await unzipped(zip([]))).toEqual([]);
  });
});

describe("downloadZip()", () => {
  test("has the browser download the zip file under the name given, and then lets the file go", async () => {
    let blob: Blob | undefined;
    vi.spyOn(URL, "createObjectURL").mockImplementation((made) => {
      blob = made as Blob;
      return "blob:test/1";
    });
    const revoked = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    const clicked: { href: string; download: string; connected: boolean }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.href, download: this.download, connected: this.isConnected });
    });

    downloadZip([{ name: "a.json", text: "{}", modified: MODIFIED }], "workflows.zip");

    expect(clicked).toEqual([{ href: "blob:test/1", download: "workflows.zip", connected: true }]);
    expect(document.querySelector("a[download]")).toBeNull();
    expect(await unzipped(blob ?? new Blob())).toEqual([["a.json", "{}"]]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(revoked).toHaveBeenCalledWith("blob:test/1");
  });
});
