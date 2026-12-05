// The description of the storage API, inst/storage-api.json, against the
// tables of The operations and Failures
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1#the-operations):
// its sixteen operations, the capability that gives each, the failures of
// each, and the examples of their args, their replies and their failures,
// which must fit the schemas that they are examples of. The tests of the
// client run against those examples (./client.test.ts), and so do the tests
// of R.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Validator } from "@cfworker/json-schema";
import type { Schema } from "@cfworker/json-schema";
import { describe, expect, test } from "vitest";
import type { Code } from "../api/index.ts";
import { API_VERSION } from "./client.ts";
import { STATUS } from "./reply.ts";

interface Media {
  readonly schema: Schema;
  readonly example: unknown;
}

interface Response {
  readonly $ref?: string;
  readonly content?: { readonly "application/json": Media };
}

interface Parameter {
  readonly name: string;
  readonly in: string;
  readonly required: boolean;
  readonly schema: Schema;
  readonly example: unknown;
}

interface Operation {
  readonly operationId: string;
  readonly "x-capability"?: string;
  readonly parameters?: readonly Parameter[];
  readonly requestBody: { readonly required: boolean; readonly content: { readonly "application/json": Media } };
  readonly responses: Readonly<Record<string, Response>>;
}

interface Description {
  readonly openapi: string;
  readonly info: { readonly version: string };
  readonly paths: Readonly<Record<string, { readonly post: Operation }>>;
  readonly components: {
    readonly schemas: Readonly<Record<string, Schema>>;
    readonly responses: Readonly<Record<string, Response>>;
  };
}

const description = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "inst", "storage-api.json"), "utf8")) as Description;

// The operations that carry a board, which take it alone as the body of the
// request, and their other args in the URL's query, by the names of those
// args.
const BOARD_QUERIES: Readonly<Record<string, readonly string[]>> = {
  create_record: ["key", "name"],
  add_version: ["owner", "key", "name"],
};

// The operations in the order of the table of The operations, each with the
// capability that gives it, where not every backend gives it, and the codes
// that the table says it fails with.
const OPERATIONS: readonly (readonly [string, string | undefined, readonly Code[]])[] = [
  ["capabilities", undefined, []],
  ["user", undefined, ["unauthorized"]],
  ["list_records", undefined, []],
  ["record_versions", undefined, ["not_found"]],
  ["read_version", undefined, ["not_found"]],
  ["suggest_key", "saving", []],
  ["create_record", "saving", ["key_taken", "invalid_key", "forbidden"]],
  ["add_version", "saving", ["not_found", "forbidden"]],
  ["delete_version", "saving", ["not_found", "forbidden", "invalid"]],
  ["delete_record", "saving", ["not_found", "forbidden"]],
  ["access", "visibility", ["not_found"]],
  ["set_access", "visibility", ["not_found", "forbidden"]],
  ["share", "sharing", ["not_found", "forbidden"]],
  ["unshare", "sharing", ["not_found", "forbidden"]],
  ["find_users", "user_discovery", []],
  ["find_groups", "group_discovery", []],
];

// The JSON of a request body or a response, with the failure that a response
// refers to in its place.
function media(response: Response): Media {
  const ref = response.$ref;
  const given = ref === undefined ? response : description.components.responses[ref.replace("#/components/responses/", "")];
  const json = given?.content?.["application/json"];
  if (json === undefined) throw new Error(`No JSON for ${JSON.stringify(response)}.`);
  return json;
}

// The schemas of the description, each of which allows no property of an
// object that it does not give, so that an example with a misspelt property
// does not fit. The description itself allows them, as JSON Schema does by
// default.
function closed(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(closed);
  if (typeof schema !== "object" || schema === null) return schema;
  const copy = Object.fromEntries(Object.entries(schema).map(([key, value]) => [key, closed(value)]));
  return "properties" in copy ? { ...copy, additionalProperties: false } : copy;
}

const schemas = closed(description.components.schemas);

// Why the example does not fit the schema, by each error of the validator.
function misfits(example: unknown, schema: Schema): string[] {
  const validator = new Validator({ ...schema, components: { schemas } }, "2020-12");
  return validator.validate(example).errors.map((error) => `${error.instanceLocation}: ${error.error}`);
}

test("the description is of OpenAPI 3.1, and of version 1 of the storage API, the version that the client speaks", () => {
  expect(description.openapi).toMatch(/^3\.1\.\d+$/);
  expect(description.info.version).toBe("1");
  expect(API_VERSION).toBe(1);
  expect(media(description.paths["/capabilities"]?.post.responses["200"] ?? {}).example).toMatchObject({ api: API_VERSION });
});

test("the description gives the sixteen operations, each as a POST to the path of its name", () => {
  expect(Object.keys(description.paths)).toEqual(OPERATIONS.map(([name]) => `/${name}`));
  for (const [name] of OPERATIONS) {
    expect(Object.keys(description.paths[`/${name}`] ?? {})).toEqual(["post"]);
    expect(description.paths[`/${name}`]?.post.operationId).toBe(name);
    expect(description.paths[`/${name}`]?.post.requestBody.required).toBe(true);
  }
});

describe.each(OPERATIONS)("the operation %s", (name, capability, fails) => {
  const operation = description.paths[`/${name}`]?.post;
  if (operation === undefined) throw new Error(`The description lacks ${name}.`);
  const failures = Object.entries(operation.responses).filter(([status]) => status !== "200");

  test("names the capability that gives it, where not every backend gives it", () => {
    expect(operation["x-capability"]).toBe(capability);
    if (capability !== undefined) {
      expect(Object.keys(description.components.schemas.CapabilitiesReply?.properties ?? {})).toContain(capability);
    }
  });

  test("fails with the codes of the table, and with those of every operation", () => {
    const codes = failures.map(([, response]) => response.$ref?.replace("#/components/responses/", ""));
    const every: Code[] = capability === undefined ? ["unauthorized", "invalid", "failed"] : ["unauthorized", "unsupported", "invalid", "failed"];
    expect(new Set(codes)).toEqual(new Set([...fails, ...every]));
  });

  test("gives each failure under the status of its code", () => {
    for (const [status, response] of failures) {
      const code = response.$ref?.replace("#/components/responses/", "") as Code;
      expect(Number(status)).toBe(STATUS[code]);
      expect(media(response).example).toMatchObject({ error: { code } });
    }
  });

  test("takes its args as a JSON body, or a board alone as the body and its other args in the query", () => {
    const body = operation.requestBody.content["application/json"].schema as { readonly $ref?: string };
    const query = BOARD_QUERIES[name];
    if (query === undefined) {
      expect(operation.parameters).toBeUndefined();
      expect(body.$ref).not.toBe("#/components/schemas/Board");
      return;
    }
    expect(body.$ref).toBe("#/components/schemas/Board");
    expect(operation.parameters?.map((parameter) => [parameter.name, parameter.in, parameter.required])).toEqual(
      query.map((arg) => [arg, "query", true]),
    );
  });

  test("gives examples of its args, its reply and its failures that fit their schemas", () => {
    const args = operation.requestBody.content["application/json"];
    expect(misfits(args.example, args.schema)).toEqual([]);
    for (const parameter of operation.parameters ?? []) {
      expect(misfits(parameter.example, parameter.schema)).toEqual([]);
    }
    const reply = media(operation.responses["200"] ?? {});
    expect(misfits(reply.example, reply.schema)).toEqual([]);
    for (const [, response] of failures) {
      const failure = media(response);
      expect(misfits(failure.example, failure.schema)).toEqual([]);
    }
  });
});

test("a board as a string, and a misspelt property, fit no schema", () => {
  const read = media(description.paths["/read_version"]?.post.responses["200"] ?? {});
  expect(misfits({ ...(read.example as object), board: "{}" }, read.schema)).not.toEqual([]);
  const listed = media(description.paths["/list_records"]?.post.responses["200"] ?? {});
  expect(misfits({ records: [{ owner: "jane", key: "k", name: "K", saved: "2026-12-01T09:30:15Z", writeable: true }] }, listed.schema)).not.toEqual([]);
});
