// R's reply to the request backend, with each value as an array of one, as core
// writes the answer of every request, and the URL that "New in a new tab"
// opens.

import { describe, expect, test } from "vitest";
import { backendOf } from "./backend.ts";
import { withoutRecord } from "./files.ts";

const URL_ = "session/0123abcd/dataobj/blockr-storage?w=&nonce=1f2e3d";

describe("backendOf()", () => {
  test.each(["service", "connect", "folder"])("reads the backend %s and its URL", (kind) => {
    expect(backendOf({ backend: [kind], url: [URL_] })).toEqual({ backend: kind, url: URL_ });
  });

  test.each([
    ["a backend of no client", { backend: ["none"], missing: ["sign_in"] }],
    ["a reply without a URL", { backend: ["folder"] }],
    ["a value that is no array of one", { backend: "folder", url: URL_ }],
    ["an array of two", { backend: ["folder", "service"], url: [URL_] }],
    ["an array", [{ backend: ["folder"], url: [URL_] }]],
    ["null", null],
  ])("refuses %s", (_, reply) => {
    expect(() => backendOf(reply)).toThrow(/names no backend that the plugin reaches/);
  });

  test("refuses a file", () => {
    expect(() => backendOf(new Blob(["{}"]))).toThrow("R's reply to the request backend, a file, names no backend that the plugin reaches.");
  });
});

describe("withoutRecord()", () => {
  test("drops the parameters that name a record, and keeps every other", () => {
    expect(withoutRecord("https://example.com/app/?id=sales-review&user=jane&version=7&view=main")).toBe("https://example.com/app/?view=main");
  });

  test("leaves a URL that names no record as it is", () => {
    expect(withoutRecord("https://example.com/app/")).toBe("https://example.com/app/");
  });
});
