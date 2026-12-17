// The client of the storage API against the examples of its description,
// inst/storage-api.json, with fetch() stubbed. Each operation sends the
// example of its args, resolves with the example of its reply, and rejects
// with the example of each of its failures. A board goes as the text that
// core.store.save() writes, and comes back as the text of its JSON. An
// operation that carries a board sends it alone as the body, and its other
// args in the query. R's endpoint takes each operation as a service does, at
// the URL that R's reply to the request backend gives.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Json } from "@blockr/core";
import { afterEach, describe, expect, test, vi } from "vitest";
import { StorageError, createStorageClient } from "./index.ts";
import type { Backend, StorageClient } from "./index.ts";

type JsonObject = Readonly<Record<string, Json>>;

interface Media {
  readonly example: JsonObject;
}

interface Response {
  readonly $ref?: string;
  readonly content?: { readonly "application/json": Media };
}

interface Description {
  readonly paths: Readonly<
    Record<
      string,
      {
        readonly post: {
          readonly parameters?: readonly { readonly name: string; readonly example: Json }[];
          readonly requestBody: { readonly content: { readonly "application/json": Media } };
          readonly responses: Readonly<Record<string, Response>>;
        };
      }
    >
  >;
  readonly components: { readonly responses: Readonly<Record<string, Response>> };
}

// An operation with the examples of its args, of its reply and of each of its
// failures, with the failure's status.
interface Example {
  readonly name: string;
  readonly args: JsonObject;
  readonly reply: JsonObject;
  readonly failures: readonly { readonly status: number; readonly failure: JsonObject }[];
}

const description = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "inst", "storage-api.json"), "utf8")) as Description;

function example(response: Response | undefined): JsonObject {
  const given = response?.$ref === undefined ? response : description.components.responses[response.$ref.replace("#/components/responses/", "")];
  const json = given?.content?.["application/json"].example;
  if (json === undefined) throw new Error("The description gives a response without an example.");
  return json;
}

// The args of an operation as the client takes them: the example of its body,
// or, for an operation whose body is a board, the examples of its query with
// the example board in `board`.
function exampleArgs(post: Description["paths"][string]["post"]): JsonObject {
  const body = post.requestBody.content["application/json"].example;
  if (post.parameters === undefined) return body;
  return { ...Object.fromEntries(post.parameters.map(({ name, example }) => [name, example])), board: body };
}

const EXAMPLES: readonly Example[] = Object.entries(description.paths).map(([path, { post }]) => ({
  name: path.slice(1),
  args: exampleArgs(post),
  reply: example(post.responses["200"]),
  failures: Object.entries(post.responses)
    .filter(([status]) => status !== "200")
    .map(([status, response]) => ({ status: Number(status), failure: example(response) })),
}));

const URL_ = "https://example.com/storage";

// The text of a board as core.store.save() writes it, indented by two spaces
// and ending in a newline.
function saved(board: Json | undefined): string {
  return `${JSON.stringify(board, null, 2)}\n`;
}

// The args as the client takes them, with a board as its text.
function given(args: JsonObject): JsonObject {
  return "board" in args ? { ...args, board: saved(args.board) } : args;
}

// The reply as the client gives it, with a board as the text of its JSON.
function expected(reply: JsonObject): JsonObject {
  return "board" in reply ? { ...reply, board: JSON.stringify(reply.board) } : reply;
}

// Calls the method of the operation, as listRecords() for list_records, with
// the args as the client takes them.
function call(client: StorageClient, { name, args }: Pick<Example, "name" | "args">): Promise<unknown> {
  const method = name.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
  const fn = (client as unknown as Readonly<Record<string, (args: JsonObject) => Promise<unknown>>>)[method];
  if (fn === undefined) throw new Error(`The client has no method ${method}.`);
  return fn(given(args));
}

// The calls of fetch(), which replies with the status and the body.
function stubFetch(status: number, body: string): { url: string; init: RequestInit }[] {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: URL | string, init: RequestInit) => {
      calls.push({ url: String(input), init });
      return Promise.resolve(new Response(body, { status, headers: { "Content-Type": "application/json" } }));
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

// The client of a service at `url`.
function service(url = URL_): StorageClient {
  return createStorageClient({ backend: "service", url });
}

// The URL of R's endpoint as R's reply to the request backend gives it, which
// Shiny makes relative to the page, with a query of its own.
const ENDPOINT = "session/0123abcd/dataobj/blockr-storage?w=&nonce=1f2e3d";

describe.each(EXAMPLES)("the operation $name", (op) => {
  test("goes to a service as a POST of its args to its path, and resolves with its reply", async () => {
    const calls = stubFetch(200, JSON.stringify(op.reply));
    await expect(call(service(), op)).resolves.toEqual(expected(op.reply));
    expect(calls).toHaveLength(1);
    const [{ url, init } = { url: "", init: {} }] = calls;
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Content-Type")).toBe("application/json");
    expect(init.credentials).toBe("include");
    const { board, ...args } = op.args;
    if (board === undefined) {
      expect(url).toBe(`${URL_}/${op.name}`);
      expect(JSON.parse(init.body as string)).toEqual(args);
    } else {
      expect(url).toBe(`${URL_}/${op.name}?${new URLSearchParams(args as Record<string, string>).toString()}`);
      expect(init.body).toBe(saved(board));
    }
  });

  test.each(op.failures)("rejects with the failure that a service replies with the status $status", async ({ status, failure }) => {
    stubFetch(status, JSON.stringify(failure));
    const error = await call(service(), op).catch((error: unknown) => error);
    expect(error).toBeInstanceOf(StorageError);
    const { code, message, sign_in: signIn } = failure.error as JsonObject;
    expect(error).toMatchObject({ code, message, signIn });
  });

  test.each(["connect", "folder"] as const)("goes to R's endpoint of the backend %s as to a service, and resolves with its reply", async (backend) => {
    const calls = stubFetch(200, JSON.stringify(op.reply));
    await expect(call(createStorageClient({ backend, url: ENDPOINT }), op)).resolves.toEqual(expected(op.reply));
    const [{ url, init } = { url: "", init: {} }] = calls;
    const endpoint = new URL(ENDPOINT, document.baseURI);
    endpoint.pathname = `${endpoint.pathname}/${op.name}`;
    const { board, ...args } = op.args;
    if (board !== undefined) {
      for (const [name, value] of Object.entries(args)) endpoint.searchParams.set(name, value as string);
    }
    expect(url).toBe(endpoint.href);
    expect(init.method).toBe("POST");
    expect(board === undefined ? (JSON.parse(init.body as string) as unknown) : init.body).toEqual(board === undefined ? args : saved(board));
  });
});

const LIST = { name: "list_records", args: {} };
const READ = EXAMPLES.find((op) => op.name === "read_version");

describe("a service", () => {
  test("gets each operation at the path of the service's URL with the operation's name appended", async () => {
    const calls = stubFetch(200, JSON.stringify({ records: [] }));
    await call(service(`${URL_}/`), LIST);
    await call(service(`${URL_}?tenant=a`), LIST);
    await call(service("/storage"), LIST);
    expect(calls.map(({ url }) => url)).toEqual([
      `${URL_}/list_records`,
      `${URL_}/list_records?tenant=a`,
      new URL("/storage/list_records", document.baseURI).href,
    ]);
  });

  test("gets no member of the args that is undefined", async () => {
    const calls = stubFetch(200, JSON.stringify(READ?.reply));
    await service().readVersion({ owner: "jane", key: "sales-review", version: undefined });
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({ owner: "jane", key: "sales-review" });
  });

  test.each([
    ["another status", 502, "Bad Gateway", "with the status 502."],
    ["the status 500 without the failure", 500, "Internal Server Error", "with the status 500."],
    ["the status of a code without the failure", 404, "Not Found", "with the status 404, but with no failure of the code not_found"],
    ["the status of one code with the failure of another", 404, JSON.stringify({ error: { code: "forbidden", message: "No." } }), "no failure of the code not_found"],
    ["the status of a code with a failure of a code that the API lacks", 404, JSON.stringify({ error: { code: "gone", message: "Gone." } }), "no failure of the code not_found"],
    ["a failure that gives a sign-in with another code", 403, JSON.stringify({ error: { code: "forbidden", message: "No.", sign_in: "https://example.com" } }), "no failure of the code forbidden"],
    ["the status 401 with the failure of another code", 401, JSON.stringify({ error: { code: "forbidden", message: "No." } }), "no failure of the code unauthorized"],
    ["a reply that is no JSON", 200, "<html></html>", "with no JSON object"],
    ["a reply that is no object", 200, "[]", "with no JSON object"],
  ])("fails with the code failed for %s", async (_, status, body, said) => {
    stubFetch(status, body);
    const error = await call(service(), LIST).catch((error: unknown) => error);
    expect(error).toBeInstanceOf(StorageError);
    expect(error).toMatchObject({ code: "failed", signIn: undefined });
    expect((error as StorageError).message).toContain(said);
  });

  test.each([
    ["a page of HTML, as Posit Connect gives it", "<!DOCTYPE html>\n<html><head><title>Unauthorized</title></head><body></body></html>"],
    ["a failure of a code that the API lacks", JSON.stringify({ error: { code: "expired", message: "The session expired." } })],
  ])("fails with the code unauthorized, and no sign-in, for the status 401 with %s", async (_, body) => {
    stubFetch(401, body);
    const error = await service()
      .user()
      .catch((error: unknown) => error);
    expect(error).toBeInstanceOf(StorageError);
    expect(error).toMatchObject({
      code: "unauthorized",
      message: "Sign in to open and save workflows (401: unauthorized).",
      signIn: undefined,
    });
  });

  test("fails with the code failed for a board that is no JSON object", async () => {
    stubFetch(200, JSON.stringify({ ...READ?.reply, board: "{}" }));
    await expect(service().readVersion({ owner: "jane", key: "sales-review" })).rejects.toMatchObject({
      code: "failed",
      message: "The backend replied to read_version with a board that is no JSON object.",
    });
  });

  test.each([
    ["an error", new TypeError("Failed to fetch"), "Failed to fetch"],
    ["what is no error", "offline", "offline"],
  ])("fails with the code failed where it cannot be reached, as fetch() rejects with %s", async (_, thrown, said) => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(thrown as Error)));
    await expect(service().listRecords()).rejects.toMatchObject({
      code: "failed",
      message: `The storage service at ${URL_} could not be reached: ${said}`,
    });
  });

  test("fails with the code failed where the connection drops while the reply comes", async () => {
    const dropped = new ReadableStream({
      start(controller) {
        controller.error(new TypeError("The connection dropped."));
      },
    });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(dropped, { status: 200 }))));
    const error = await service()
      .listRecords()
      .catch((error: unknown) => error);
    expect(error).toMatchObject({ code: "failed" });
    expect((error as StorageError).message).toMatch(new RegExp(`^The storage service at ${URL_} could not be reached: `));
  });

  test("gets a board alone as the body, as its text, and the other args in the query", async () => {
    const calls = stubFetch(200, JSON.stringify(EXAMPLES.find((op) => op.name === "create_record")?.reply));
    const board = '{\n  "format": 1,\n  "name": "a \\u00fc"\n}\n';
    await service().createRecord({ key: "q3 / cohorts&co", name: "Q3 & Q4 = 50% + #1 ü", board });
    expect(calls[0]?.url).toBe(`${URL_}/create_record?key=q3+%2F+cohorts%26co&name=Q3+%26+Q4+%3D+50%25+%2B+%231+%C3%BC`);
    expect(calls[0]?.init.body).toBe(board);
  });

  test("gets an arg in the query that is no string as its JSON", async () => {
    const calls = stubFetch(200, JSON.stringify(EXAMPLES.find((op) => op.name === "add_version")?.reply));
    await service().addVersion({ owner: ["jane"], key: "sales-review", name: "Sales review", board: "{}" } as unknown as Parameters<StorageClient["addVersion"]>[0]);
    expect(calls[0]?.url).toBe(`${URL_}/add_version?owner=%5B%22jane%22%5D&key=sales-review&name=Sales+review`);
  });
});

describe("R's endpoint", () => {
  test("gets each operation at the endpoint's path, with the endpoint's query", async () => {
    const calls = stubFetch(200, JSON.stringify({ records: [] }));
    await createStorageClient({ backend: "folder", url: ENDPOINT }).listRecords();
    expect(calls.map(({ url }) => url)).toEqual([
      new URL("session/0123abcd/dataobj/blockr-storage/list_records?w=&nonce=1f2e3d", document.baseURI).href,
    ]);
  });

  test("gets the args of an operation that carries a board after the endpoint's query", async () => {
    const calls = stubFetch(200, JSON.stringify(EXAMPLES.find((op) => op.name === "add_version")?.reply));
    await createStorageClient({ backend: "folder", url: ENDPOINT }).addVersion({ owner: "jane", key: "sales-review", name: "Sales review", board: "{}" });
    expect(calls.map(({ url }) => url)).toEqual([
      new URL("session/0123abcd/dataobj/blockr-storage/add_version?w=&nonce=1f2e3d&owner=jane&key=sales-review&name=Sales+review", document.baseURI).href,
    ]);
  });

  test("fails with the code failed, and with the status, where R replies 500 for a fault of its own", async () => {
    stubFetch(500, "The folder is gone.");
    await expect(createStorageClient({ backend: "folder", url: ENDPOINT }).listRecords()).rejects.toMatchObject({
      code: "failed",
      message: "The storage service replied to list_records with the status 500.",
    });
  });
});

describe("createStorageClient()", () => {
  test("throws for a backend for which the plugin makes no client", () => {
    expect(() => createStorageClient({ backend: "none", url: URL_ } as unknown as Backend)).toThrow(
      new TypeError('R\'s reply to the request backend names the backend "none", for which the plugin makes no client.'),
    );
  });

  test("throws for a service whose URL is no URL", () => {
    expect(() => service("http://[")).toThrow(new TypeError('The URL of the storage service, "http://[", is no URL.'));
  });

  test("throws for args that are no object, before anything goes to the backend", async () => {
    const calls = stubFetch(200, "{}");
    await expect(service().deleteRecord(null as unknown as Parameters<StorageClient["deleteRecord"]>[0])).rejects.toThrow(
      new TypeError("The args of delete_record are an object."),
    );
    expect(calls).toEqual([]);
  });

  test("throws for a board that is no text, before anything goes to the backend", async () => {
    const calls = stubFetch(200, "{}");
    await expect(service().createRecord({ key: "sales-review", name: "Sales review", board: {} as unknown as string })).rejects.toThrow(
      new TypeError("The board of create_record is the text of a JSON board, as core.store.save() writes it."),
    );
    expect(calls).toEqual([]);
  });
});
