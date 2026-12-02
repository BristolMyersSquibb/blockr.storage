// The types that srcts/build/api-types.ts writes from a description of the
// storage API: a type for each schema, Operations, StorageClient and STATUS,
// and the errors for a description that it does not turn into types.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { apiTypes } from "./api-types.ts";

type JsonRecord = Record<string, unknown>;

// The object at the path of keys within `value`.
function at(value: unknown, ...path: readonly string[]): JsonRecord {
  const found = path.reduce<unknown>((current, key) => (current as JsonRecord)[key], value);
  if (typeof found !== "object" || found === null) throw new Error(`Nothing at ${path.join(".")}.`);
  return found as JsonRecord;
}

// A description with the operation list_records, which takes no args, and
// read_version, which fails with not_found, of the capability `saving`, as
// `change` changes it.
function described(change: (doc: JsonRecord) => void = () => undefined): JsonRecord {
  const failure = (description: string) => ({
    description,
    content: { "application/json": { schema: { $ref: "#/components/schemas/Failure" } } },
  });
  const doc: JsonRecord = {
    openapi: "3.1.0",
    paths: {
      "/list_records": {
        post: {
          operationId: "list_records",
          summary: "The records",
          description: "Every record that the user may open.",
          requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/Empty" } } } },
          responses: {
            "200": { description: "The reply.", content: { "application/json": { schema: { $ref: "#/components/schemas/ListRecordsReply" } } } },
            "400": { $ref: "#/components/responses/invalid" },
          },
        },
      },
      "/read_version": {
        post: {
          operationId: "read_version",
          summary: "A version",
          description: "The version, with its board.",
          "x-capability": "saving",
          requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/ReadVersionArgs" } } } },
          responses: {
            "200": { description: "The reply.", content: { "application/json": { schema: { $ref: "#/components/schemas/ReadVersionReply" } } } },
            "400": { $ref: "#/components/responses/invalid" },
            "404": { $ref: "#/components/responses/not_found" },
          },
        },
      },
    },
    components: {
      schemas: {
        Key: { type: "string", description: "A key." },
        Time: { type: "string", format: "date-time", description: "A time." },
        Board: { type: "object", description: "A board." },
        Empty: { type: "object", maxProperties: 0, description: "Nothing." },
        Code: { type: "string", enum: ["not_found", "invalid"], description: "A code." },
        ListRecordsReply: {
          type: "object",
          description: "The records.",
          required: ["records"],
          properties: {
            records: {
              type: "array",
              description: "Each record.",
              items: {
                type: "object",
                description: "A record.",
                required: ["key"],
                properties: {
                  key: { $ref: "#/components/schemas/Key" },
                  writable: { type: "boolean", description: "Whether the user may save." },
                },
              },
            },
          },
        },
        ReadVersionArgs: {
          type: "object",
          description: "The version to read.",
          required: ["key"],
          properties: { key: { $ref: "#/components/schemas/Key", description: "The record's key." }, version: { type: "integer", description: "The version." } },
        },
        ReadVersionReply: {
          type: "object",
          description: "The version.",
          required: ["saved", "board"],
          properties: { saved: { $ref: "#/components/schemas/Time" }, board: { $ref: "#/components/schemas/Board" } },
        },
      },
      responses: { not_found: failure("Nothing."), invalid: failure("Wrong args.") },
    },
  };
  change(doc);
  return doc;
}

test("a schema becomes a type of its name, and an object with properties an interface of read-only properties", () => {
  const types = apiTypes(described());
  expect(types).toContain("/**\n * A key.\n */\nexport type Key = string;\n");
  expect(types).toContain('export type Code = "not_found" | "invalid";');
  expect(types).toContain("export type Empty = Readonly<Record<string, never>>;");
  expect(types).toContain(
    [
      "export interface ListRecordsReply {",
      "  /**",
      "   * Each record.",
      "   */",
      "  readonly records: readonly {",
      "    /**",
      "     * A key.",
      "     */",
      "    readonly key: Key;",
      "    /**",
      "     * Whether the user may save.",
      "     */",
      "    readonly writable?: boolean;",
      "  }[];",
      "}",
    ].join("\n"),
  );
  expect(types).toContain("   * The record's key.\n   */\n  readonly key: Key;\n");
  expect(types).toContain("  readonly version?: number;\n");
});

test("a board becomes the text of its JSON", () => {
  expect(apiTypes(described())).toContain(
    [
      "/**",
      " * A board. The client takes and gives it as the text of its JSON, as",
      " * blockr.core's store writes and opens it, and sends and reads it as the JSON",
      " * object.",
      " */",
      "export type Board = string;",
    ].join("\n"),
  );
});

test("each operation has its args and its reply in Operations, and a method of StorageClient", () => {
  const types = apiTypes(described());
  expect(types).toContain(
    "  readonly read_version: {\n    readonly args: ReadVersionArgs;\n    readonly reply: ReadVersionReply;\n  };\n",
  );
  expect(types).toContain(
    "  /**\n   * Every record that the user may open. Every backend gives it. It fails with\n   * `invalid`.\n   */\n  listRecords(): Promise<ListRecordsReply>;\n",
  );
  expect(types).toContain(
    "  /**\n   * The version, with its board. The capability `saving` gives it. It fails\n   * with `invalid` or `not_found`.\n   */\n  readVersion(args: ReadVersionArgs): Promise<ReadVersionReply>;\n",
  );
  expect(types).toContain("export const STATUS: Readonly<Record<Code, number>> = {\n  not_found: 404,\n  invalid: 400,\n};\n");
});

test("the types of the description in inst/ are those that srcts/client/api.ts holds", async () => {
  const root = join(import.meta.dirname, "..", "..");
  const description = JSON.parse(await readFile(join(root, "inst", "storage-api.json"), "utf8")) as unknown;
  expect(apiTypes(description)).toBe(await readFile(join(root, "srcts", "client", "api.ts"), "utf8"));
});

describe("a description that the file does not turn into types", () => {
  test.each([
    [
      "a keyword outside the part of JSON Schema that it reads",
      (doc: JsonRecord) => {
        at(doc, "components", "schemas", "Key").minLength = 1;
      },
      "The schema Key has the keyword minLength, which srcts/build/api-types.ts does not turn into a type.",
    ],
    [
      "a reference to a schema that it does not give",
      (doc: JsonRecord) => {
        at(doc, "components", "schemas", "ReadVersionReply", "properties", "saved").$ref = "#/components/schemas/Date";
      },
      "The schema ReadVersionReply.saved refers to the schema Date, which the description does not give.",
    ],
    [
      "a schema without a description",
      (doc: JsonRecord) => {
        delete at(doc, "components", "schemas", "Time").description;
      },
      "The schema Time has no description.",
    ],
    [
      "a property that it requires but does not give",
      (doc: JsonRecord) => {
        at(doc, "components", "schemas", "ReadVersionArgs").required = ["owner"];
      },
      "The schema ReadVersionArgs requires a property that it does not give.",
    ],
    [
      "an object without properties",
      (doc: JsonRecord) => {
        at(doc, "components", "schemas").ReadVersionArgs = { type: "object", description: "Anything." };
      },
      "The schema ReadVersionArgs gives an object without properties, which only the empty object may.",
    ],
    [
      "an enum of other than strings",
      (doc: JsonRecord) => {
        at(doc, "components", "schemas", "Code").enum = [404];
      },
      "The schema Code gives an enum other than of strings.",
    ],
    [
      "a type that it does not know",
      (doc: JsonRecord) => {
        at(doc, "components", "schemas", "Key").type = "null";
      },
      'The schema Key has the type "null", which srcts/build/api-types.ts does not turn into a type.',
    ],
    [
      "an operation that is no POST",
      (doc: JsonRecord) => {
        at(doc, "paths")["/list_records"] = { get: at(doc, "paths", "/list_records").post };
      },
      "The operation /list_records is no POST to a path of the operation's name, such as /list_records.",
    ],
    [
      "an operation whose operationId is not its name",
      (doc: JsonRecord) => {
        at(doc, "paths", "/list_records", "post").operationId = "listRecords";
      },
      'The operation /list_records has the operationId "listRecords", where it has its name.',
    ],
    [
      "a failure that is no reference to one of the description's responses",
      (doc: JsonRecord) => {
        at(doc, "paths", "/list_records", "post", "responses")["500"] = { description: "Broken." };
      },
      "The response 500 of list_records refers to no failure of the description's responses.",
    ],
    [
      "a failure under two statuses",
      (doc: JsonRecord) => {
        at(doc, "paths", "/read_version", "post", "responses")["422"] = { $ref: "#/components/responses/invalid" };
      },
      "The failure invalid has the status 400 in one operation and 422 in read_version.",
    ],
    [
      "a code that no operation fails with",
      (doc: JsonRecord) => {
        at(doc, "components", "schemas", "Code").enum = ["not_found", "invalid", "forbidden"];
      },
      "The codes of the schema Code are not those of the failures that the operations give: invalid, not_found.",
    ],
  ])("throws for %s", (_, change, said) => {
    expect(() => apiTypes(described(change))).toThrow(new Error(said));
  });
});
