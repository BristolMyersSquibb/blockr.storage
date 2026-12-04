// The text that the controls show: how long ago a save was, as today's save
// status says it, the time of the save, the label of a record and the user's
// initials. Times are made in the time zone of the test's machine, as the
// browser shows them in the user's.

import { describe, expect, test } from "vitest";
import { ago, initials, recordLabel, savedAgo, savedAt } from "./labels.ts";

// 09:24 on 6 November 2026, in the time zone of the machine.
const NOW = new Date(2026, 10, 6, 9, 24, 30);

// The time the given seconds before NOW, as a backend gives it.
function before(seconds: number): string {
  return new Date(NOW.getTime() - seconds * 1000).toISOString();
}

describe("ago()", () => {
  test.each([
    [0, "Just now"],
    [59, "Just now"],
    [-120, "Just now"],
    [60, "1 min ago"],
    [5 * 60 + 30, "5 mins ago"],
    [3600, "1 hour ago"],
    [3 * 3600, "3 hours ago"],
    [86400, "1 day ago"],
    [2 * 86400, "2 days ago"],
    [604800, "1 week ago"],
    [3 * 604800, "3 weeks ago"],
    [2592000, "Oct 07, 2026"],
  ])("says that a save %d seconds ago was %s", (seconds, said) => {
    expect(ago(before(seconds), NOW)).toBe(said);
  });

  test("says nothing of a string that holds no time", () => {
    expect(ago("yesterday", NOW)).toBe("");
  });
});

describe("savedAgo()", () => {
  test.each([
    [10, "Saved just now"],
    [300, "Saved 5 mins ago"],
    [2592000, "Saved on Oct 07, 2026"],
  ])("gives the tooltip of a save %d seconds ago", (seconds, said) => {
    expect(savedAgo(before(seconds), NOW)).toBe(said);
  });

  test("gives no tooltip for a string that holds no time", () => {
    expect(savedAgo("yesterday", NOW)).toBeUndefined();
  });
});

describe("savedAt()", () => {
  test("gives the time alone for a save of the same day", () => {
    expect(savedAt(new Date(2026, 10, 6, 0, 5).toISOString(), NOW)).toBe("Saved at 00:05");
  });

  test("gives the time and the date for a save of another day", () => {
    expect(savedAt(new Date(2026, 10, 5, 23, 59).toISOString(), NOW)).toBe("Saved at 23:59 on Nov 05, 2026");
  });

  test("gives no tooltip for a string that holds no time", () => {
    expect(savedAt("yesterday", NOW)).toBeUndefined();
  });
});

describe("recordLabel()", () => {
  test("labels the user's own record by its key", () => {
    expect(recordLabel({ owner: "jane", key: "sales-review" }, "jane")).toBe("sales-review");
  });

  test("puts the owner before the key of another user's record", () => {
    expect(recordLabel({ owner: "jane", key: "q3-cohorts" }, "john")).toBe("jane/q3-cohorts");
  });

  test("puts the owner before every key while the user is unknown", () => {
    expect(recordLabel({ owner: "jane", key: "sales-review" }, undefined)).toBe("jane/sales-review");
  });
});

describe("initials()", () => {
  test.each([
    ["Jane Doe", "JD"],
    ["jane.doe", "JD"],
    ["jane_mary-doe", "JM"],
    ["jane@example.com", "JE"],
    ["jane", "JA"],
    ["J", "J"],
    ["_jane", "_J"],
    ["Émile Zola", "ÉZ"],
    ["", ""],
  ])("makes the initials of %j as today's get_initials() does", (name, said) => {
    expect(initials(name)).toBe(said);
  });
});
