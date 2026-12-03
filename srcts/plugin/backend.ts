// Reads R's reply to the plugin's request backend, which names the backend and
// the URL to which the client of the storage API sends each operation
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1#the-once-per-page-request).
// R answers the request as core answers every request, with each value as an
// array of one, as
// { "backend": ["folder"], "url": ["session/0123abcd/dataobj/blockr-storage?w=&nonce=1f2e3d"] }.

import type { Json } from "@blockr/core";
import { isObject } from "@blockr/core/util";
import type { Backend } from "../client/index.ts";

// The backends of which the plugin makes a client.
const KINDS: readonly string[] = ["service", "connect", "folder"] satisfies readonly Backend["backend"][];

// The backend that R's reply names. It throws a TypeError for a reply that
// names no backend that the plugin makes a client of, or no URL.
export function backendOf(reply: Json | Blob): Backend {
  if (!(reply instanceof Blob) && isObject(reply)) {
    const kind = only(reply.backend);
    const url = only(reply.url);
    if (kind !== undefined && url !== undefined && KINDS.includes(kind)) {
      return { backend: kind as Backend["backend"], url };
    }
  }
  const said = reply instanceof Blob ? "a file" : JSON.stringify(reply);
  throw new TypeError(`R's reply to the request backend, ${said}, names no backend that the plugin reaches.`);
}

// The string that an array of one holds, as R writes a value of the reply.
function only(value: Json | undefined): string | undefined {
  return Array.isArray(value) && value.length === 1 && typeof value[0] === "string" ? value[0] : undefined;
}
