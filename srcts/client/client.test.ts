// The client of the storage API against the examples of its description,
// inst/storage-api.json: for a service, with fetch() stubbed, and for R, with
// core's stub of CoreApi answering the plugin's requests. Each operation sends
// the example of its args, resolves with the example of its reply, and
// rejects with the example of each of its failures. A board goes as the text
// that core.store.save() writes, and comes back as the text of its JSON.
// R's answer is the JSON of a reply as the one element of an array, as core
// writes the answer of every request, or the JSON itself in a reply's body.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CoreApi, Json } from "@blockr/core";
import { HELLO, stubCore } from "@blockr/core/stubs";
import type { Answer, StubCore, StubCoreOptions } from "@blockr/core/stubs";
import { expectedWarnings } from "@blockr/ui/stubs";
import { afterEach, describe, expect, onTestFinished, test, vi } from "vitest";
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

const EXAMPLES: readonly Example[] = Object.entries(description.paths).map(([path, { post }]) => ({
  name: path.slice(1),
  args: post.requestBody.content["application/json"].example,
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

// The client of a service at `url`, which reaches no R.
function service(url = URL_): StorageClient {
  return createStorageClient({ backend: "service", url }, {} as CoreApi);
}

// Core on the board of the fixture hello, in an app that runs the plugin of
// blockr.storage, whose requests R answers with `answer`, with the other
// options of the stub that `more` gives. Core stops as the test finishes.
async function started(answer: Answer, more: Omit<StubCoreOptions, "hello" | "offered" | "answer"> = {}): Promise<StubCore> {
  const stubbed = await stubCore({
    hello: {
      ...HELLO,
      plugins: [
        ...HELLO.plugins,
        { package: "blockr.storage", id: "record_storage_plugin", name: "Record storage", version: 1, module: "blockr.storage/record_storage_plugin.js" },
      ],
    },
    offered: { "blockr.storage": { record_storage_plugin: { api: 1, default: {} } } },
    answer,
    ...more,
  });
  onTestFinished(() => {
    stubbed.stop();
  });
  return stubbed;
}

// What R received of each plugin's request: its name, its args and the text
// of its body.
interface Received {
  readonly name: string;
  readonly args: JsonObject;
  readonly body: string | undefined;
}

// What answers each request of the plugin with `reply`, and records what R
// received into `received`.
function answering(reply: (name: string) => Json | Blob | undefined, received: Received[]): Answer {
  return async (request, body) => {
    if (request.kind !== "request" || request.type !== "plugin") return undefined;
    received.push({ name: request.name, args: request.args, body: body === undefined ? undefined : await body.text() });
    return reply(request.name);
  };
}

describe.each(EXAMPLES)("the operation $name", (op) => {
  test("goes to a service as a POST of its args to its path, and resolves with its reply", async () => {
    const calls = stubFetch(200, JSON.stringify(op.reply));
    await expect(call(service(), op)).resolves.toEqual(expected(op.reply));
    expect(calls).toHaveLength(1);
    const [{ url, init } = { url: "", init: {} }] = calls;
    expect(url).toBe(`${URL_}/${op.name}`);
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Content-Type")).toBe("application/json");
    expect(init.credentials).toBe("include");
    expect(JSON.parse(init.body as string)).toEqual(op.args);
  });

  test.each(op.failures)("rejects with the failure that a service replies with the status $status", async ({ status, failure }) => {
    stubFetch(status, JSON.stringify(failure));
    const error = await call(service(), op).catch((error: unknown) => error);
    expect(error).toBeInstanceOf(StorageError);
    const { code, message, sign_in: signIn } = failure.error as JsonObject;
    expect(error).toMatchObject({ code, message, signIn });
  });

  test("goes to R as the plugin's request, with a board in its body, and resolves with its reply", async () => {
    const received: Received[] = [];
    const reply = (name: string) => (name === "read_version" ? new Blob([JSON.stringify(op.reply)]) : [op.reply]);
    const { core } = await started(answering(reply, received));
    await expect(call(createStorageClient({ backend: "folder" }, core), op)).resolves.toEqual(expected(op.reply));
    const { board, ...args } = op.args;
    expect(received).toEqual([{ name: op.name, args, body: board === undefined ? undefined : saved(board) }]);
    expect(core.notifications.get()).toEqual([]);
  });

  test.each(op.failures)("rejects with the failure that R replies, as a service does with the status $status", async ({ failure }) => {
    const { core } = await started(answering(() => [failure], []));
    const error = await call(createStorageClient({ backend: "connect" }, core), op).catch((error: unknown) => error);
    expect(error).toBeInstanceOf(StorageError);
    const { code, message, sign_in: signIn } = failure.error as JsonObject;
    expect(error).toMatchObject({ code, message, signIn });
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
    ["another status", 500, "Internal Server Error", "with the status 500"],
    ["the status of a code without the failure", 404, "Not Found", "with the status 404, but with no failure of the code not_found"],
    ["the status of one code with the failure of another", 404, JSON.stringify({ error: { code: "forbidden", message: "No." } }), "no failure of the code not_found"],
    ["a failure that gives a sign-in with another code", 403, JSON.stringify({ error: { code: "forbidden", message: "No.", sign_in: "https://example.com" } }), "no failure of the code forbidden"],
    ["a reply that is no JSON", 200, "<html></html>", "with no JSON object"],
    ["a reply that is no object", 200, "[]", "with no JSON object"],
  ])("fails with the code failed for %s", async (_, status, body, said) => {
    stubFetch(status, body);
    const error = await call(service(), LIST).catch((error: unknown) => error);
    expect(error).toBeInstanceOf(StorageError);
    expect(error).toMatchObject({ code: "failed", signIn: undefined });
    expect((error as StorageError).message).toContain(said);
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

  test("gets a board as the JSON object that its text holds, beside no other args too", async () => {
    const calls = stubFetch(422, JSON.stringify({ error: { code: "invalid", message: "The args lack the key." } }));
    const board = '{\n  "format": 1\n}\n';
    await expect(service().createRecord({ board } as unknown as Parameters<StorageClient["createRecord"]>[0])).rejects.toMatchObject({ code: "failed" });
    expect(calls[0]?.init.body).toBe(`{"board":${board}}`);
  });
});

describe("R", () => {
  test("fails with the code failed, and with R's message, where its request fails, and raises no notification", async () => {
    const { core } = await started(() => {
      throw new Error("The pins folder /srv/boards does not exist.");
    });
    await expect(createStorageClient({ backend: "folder" }, core).listRecords()).rejects.toMatchObject({
      code: "failed",
      message: "R failed to answer the request list_records: The pins folder /srv/boards does not exist.",
    });
    expect(core.notifications.get()).toEqual([]);
  });

  test("fails with the code failed where the request goes nowhere", async () => {
    const { core } = await started(() => [{ records: [] }], { refuse: ["request"] });
    await expect(createStorageClient({ backend: "folder" }, core).listRecords()).rejects.toMatchObject({ code: "failed" });
  });

  test.each([
    ["a reply that is no object", ["records"], "with no JSON object"],
    ["an object that is not the one element of an array", { records: [] }, "with no JSON object"],
    ["an array of more than one object", [{ records: [] }, { records: [] }], "with no JSON object"],
    ["a body that is no JSON", new Blob(["<html></html>"]), "with no JSON object"],
    ["an error that is no failure of the storage API", [{ error: { code: "gone", message: "Gone." } }], "with no failure of the storage API"],
  ])("fails with the code failed for %s", async (_, reply, said) => {
    const { core } = await started(() => reply);
    const error = await createStorageClient({ backend: "folder" }, core)
      .listRecords()
      .catch((error: unknown) => error);
    expect(error).toMatchObject({ code: "failed" });
    expect((error as StorageError).message).toContain(said);
  });

  test("logs the warnings of a reply of error, beside the StorageError of its error", async () => {
    const warned = expectedWarnings(/The folder is read-only/);
    const { core, logged } = await started(
      () => {
        throw new Error("Cannot write the version.");
      },
      { conditions: () => [{ severity: "warning", class: ["simpleWarning", "warning", "condition"], message: "The folder is read-only." }] },
    );
    await expect(createStorageClient({ backend: "folder" }, core).deleteRecord({ owner: "jane", key: "sales-review" })).rejects.toMatchObject({
      code: "failed",
      message: "R failed to answer the request delete_record: Cannot write the version.",
    });
    expect(logged.filter((line) => line.package === "blockr.storage").map(({ level, message }) => ({ level, message }))).toEqual([
      { level: "warn", message: "The folder is read-only." },
    ]);
    expect(warned).toHaveLength(1);
  });

  test("logs the messages and warnings of a reply, and raises no notification for them", async () => {
    const warned = expectedWarnings(/The board was saved by a newer version of pins/);
    const { core, logged } = await started(() => [{ records: [] }], {
      conditions: () => [
        { severity: "message", class: ["simpleMessage", "message", "condition"], message: "Listing the folder." },
        { severity: "warning", class: ["simpleWarning", "warning", "condition"], message: "The board was saved by a newer version of pins." },
      ],
    });
    await expect(createStorageClient({ backend: "folder" }, core).listRecords()).resolves.toEqual({ records: [] });
    expect(logged.filter((line) => line.package === "blockr.storage").map(({ level, message, attributes }) => ({ level, message, attributes }))).toEqual([
      { level: "info", message: "Listing the folder.", attributes: { "blockr.storage.operation": "list_records" } },
      { level: "warn", message: "The board was saved by a newer version of pins.", attributes: { "blockr.storage.operation": "list_records" } },
    ]);
    expect(warned).toHaveLength(1);
    expect(core.notifications.get()).toEqual([]);
  });
});

describe("createStorageClient()", () => {
  test("throws for a backend for which the plugin makes no client", () => {
    expect(() => createStorageClient({ backend: "none" } as unknown as Backend, {} as CoreApi)).toThrow(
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
    await expect(service().createRecord({ key: "sales-review", board: {} as unknown as string })).rejects.toThrow(
      new TypeError("The board of create_record is the text of a JSON board, as core.store.save() writes it."),
    );
    expect(calls).toEqual([]);
  });
});
