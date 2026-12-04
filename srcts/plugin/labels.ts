// The text that the controls show: how long ago a version was saved, the time
// of the save, the label of a record, and the initials of the user
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-controls).
// Also the name of the file that Save downloads if the plugin does not save a
// record, and what the plugin says if the backend speaks another version of
// the storage API
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#without-a-backend).

import { API_VERSION } from "../client/index.ts";
import type { Key, Owner, Time } from "../client/index.ts";

// The months, as today's save status writes a date.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// The units of how long ago, each with its length in seconds and the age from
// which the next unit takes over, as today's format_time_ago() has them
// (https://github.com/BristolMyersSquibb/blockr.session/blob/66d950549a905066a2860c1d39da1cf6cf320bc8/R/utils.R#L31-L56).
const UNITS: readonly (readonly [unit: string, seconds: number, below: number])[] = [
  ["min", 60, 3600],
  ["hour", 3600, 86400],
  ["day", 86400, 604800],
  ["week", 604800, 2592000],
];

// How long ago the time was, as today's save status says it: "Just now"
// within a minute, then in minutes, hours, days and weeks, as "5 mins ago",
// and from 30 days on the date, as "Nov 06, 2026".
// A time to come, as a backend whose clock runs ahead gives one, is "Just
// now". A string that holds no time gives "", as a reply that does not keep to
// the storage API may hold one.
export function ago(time: Time, now: Date): string {
  const at = new Date(time);
  if (Number.isNaN(at.getTime())) return "";
  const seconds = (now.getTime() - at.getTime()) / 1000;
  if (seconds < 60) return "Just now";
  for (const [unit, length, below] of UNITS) {
    if (seconds < below) {
      const n = Math.floor(seconds / length);
      return `${String(n)} ${unit}${n > 1 ? "s" : ""} ago`;
    }
  }
  return dateText(at);
}

// The tooltip of a row that names how long ago the save was, as "Saved 5 mins
// ago", "Saved just now" or "Saved on Nov 06, 2026", or undefined where the
// string holds no time.
export function savedAgo(time: Time, now: Date): string | undefined {
  const said = ago(time, now);
  if (said === "") return undefined;
  if (said === "Just now") return "Saved just now";
  return said.endsWith(" ago") ? `Saved ${said}` : `Saved on ${said}`;
}

// The tooltip that gives the time of the save, in the browser's time zone:
// "Saved at 09:24" for a save of the day of `now`, and otherwise with the
// date, as "Saved at 09:24 on Nov 06, 2026". It is undefined where the string
// holds no time.
export function savedAt(time: Time, now: Date): string | undefined {
  const at = new Date(time);
  if (Number.isNaN(at.getTime())) return undefined;
  const clock = `${two(at.getHours())}:${two(at.getMinutes())}`;
  return dateText(at) === dateText(now) ? `Saved at ${clock}` : `Saved at ${clock} on ${dateText(at)}`;
}

// The label of a record: its key, with its owner before it where another user
// owns it, as `jane/q3-cohorts`, as pins names a pin. Where the plugin does not
// know the user, every record shows its owner.
export function recordLabel(record: { readonly owner: Owner; readonly key: Key }, user: Owner | undefined): string {
  return record.owner === user ? record.key : `${record.owner}/${record.key}`;
}

// The initials of a user's name, by the rule of today's get_initials()
// (https://github.com/BristolMyersSquibb/blockr.session/blob/66d950549a905066a2860c1d39da1cf6cf320bc8/R/avatar.R#L55-L68):
// the first letters of the first two words, which dots, underscores, at signs,
// spaces and hyphens part, or else the first two letters of the name, in
// upper case. So "Jane Doe" gives "JD", and "jane" gives "JA".
export function initials(name: string): string {
  const words = name.split(/[._@ -]/).filter((word) => word !== "");
  const [first, second] = words;
  const letters = first !== undefined && second !== undefined ? [firstLetter(first), firstLetter(second)] : Array.from(name).slice(0, 2);
  return letters.join("").toUpperCase();
}

// The name of the board's file that Save downloads if the plugin does not
// save a record, as core's Save names it: the board's id and the local time
// of the save, as "brisk_otter_2026-11-06_14-03-09.json". Core keeps its
// fileName() to itself, so the plugin names the file the same way here.
export function fileName(board: { readonly id: string }, now: Date): string {
  const date = `${String(now.getFullYear())}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const time = `${two(now.getHours())}-${two(now.getMinutes())}-${two(now.getSeconds())}`;
  return `${board.id}_${date}_${time}.json`;
}

// What the plugin says if the backend speaks another version of the storage
// API than the client, naming both versions.
export function otherApi(api: number): string {
  return `The storage service speaks version ${String(api)} of the storage API, but this app speaks version ${String(API_VERSION)}.`;
}

// The first letter of a word that is not empty.
function firstLetter(word: string): string {
  return Array.from(word)[0] ?? "";
}

// The date in the browser's time zone, as "Nov 06, 2026".
function dateText(at: Date): string {
  return `${MONTHS[at.getMonth()] ?? ""} ${two(at.getDate())}, ${String(at.getFullYear())}`;
}

function two(n: number): string {
  return String(n).padStart(2, "0");
}
