// R's reply to the request backend, with each value as an array of one, as core
// writes the answer of every request, the URL that "New in a new tab" opens,
// and the URLs of the links of the dialog of records.

import { describe, expect, test } from "vitest";
import { backendOf } from "./backend.ts";
import { withoutRecord, withRecord } from "./url.ts";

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

describe("withRecord()", () => {
  const PAGE = "https://example.com/app/?id=q3-cohorts&user=john&version=3&view=main";

  test("names the user's own record by its key, in place of the record that the page names, and keeps every other parameter", () => {
    expect(withRecord(PAGE, { owner: "jane", key: "sales-review" }, "jane")).toBe("https://example.com/app/?view=main&id=sales-review");
  });

  test("names another user's record by its owner too", () => {
    expect(withRecord(PAGE, { owner: "john", key: "q3-cohorts" }, "jane")).toBe("https://example.com/app/?view=main&id=q3-cohorts&user=john");
  });

  test("names the version where one is given", () => {
    expect(withRecord(PAGE, { owner: "jane", key: "sales-review" }, "jane", "6")).toBe("https://example.com/app/?view=main&id=sales-review&version=6");
  });

  test("names every record's owner while the plugin does not know the user", () => {
    expect(withRecord("https://example.com/app/", { owner: "jane", key: "sales-review" }, undefined)).toBe("https://example.com/app/?id=sales-review&user=jane");
  });

  test("encodes a key that holds characters of a URL's own", () => {
    expect(withRecord("https://example.com/app/", { owner: "jane", key: "q3 & q4" }, "jane")).toBe("https://example.com/app/?id=q3+%26+q4");
  });
});
