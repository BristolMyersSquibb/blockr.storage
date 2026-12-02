// Writes the types of the storage API from its description,
// inst/storage-api.json, into srcts/client/api.ts, against which the client is
// written, so that the two cannot drift. Git ignores what it writes. The build
// runs it first, and so does every other npm script that reads the client.
// Run: node srcts/build/api-types.ts
//
// - Each schema of the description's components becomes a type of the same
//   name, with the schema's description as its documentation comment. A schema
//   of an object with properties becomes an interface, whose properties are
//   read-only, and optional where the schema does not require them. Every
//   other schema becomes a type alias.
// - The schema Board becomes a string: the client takes and gives a board as
//   the text of its JSON, as blockr.core's store writes and opens it, and sends
//   and reads it as the JSON object that the description gives.
// - The interface Operations names the args and the reply of each operation,
//   by the operation's name: the schema of its request body, and that of its
//   reply of status 200.
// - The interface StorageClient has a method for each operation, named in
//   camelCase, as listRecords() for list_records. A method takes the
//   operation's args, or nothing where the operation takes none, and resolves
//   with its reply. Its comment is the operation's description, with the
//   capability that gives the operation and the codes of its failures.
// - The constant STATUS gives the status of each failure's code. Each
//   operation refers to the failure of a code under the code's status, and
//   the file throws where two of them give one code different statuses.
//
// The description uses a part of JSON Schema, which this file turns into
// types. It throws for any other keyword, so that no schema turns into a type
// that says less than the schema does.

import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// The schema that the client takes and gives as the text of its JSON.
const BOARD = "Board";

// The keywords of the part of JSON Schema that the description uses. The
// keyword `format` names a string's format, such as `date-time`, which the
// type leaves to the schema's description. The keyword `maxProperties` takes
// 0 alone, for the empty object.
const KEYWORDS = new Set(["$ref", "description", "type", "enum", "format", "properties", "required", "items", "maxProperties"]);

const SCHEMA_REF = "#/components/schemas/";
const RESPONSE_REF = "#/components/responses/";

type Schema = Readonly<Record<string, unknown>>;

// The types of the storage API, as the text of srcts/client/api.ts, from its
// description.
export function apiTypes(description: unknown): string {
  const doc = object(description, "The description");
  const components = object(doc.components, "The description's components");
  const schemas = object(components.schemas, "The description's schemas");
  const failures = object(components.responses ?? {}, "The description's responses");

  const names = Object.keys(schemas);
  const types = names.map((name) => declaration(name, object(schemas[name], `The schema ${name}`), schemas));
  const { operations, client, status } = operationTypes(object(doc.paths, "The description's paths"), schemas, failures);

  return [
    "// The types of the storage API, which srcts/build/api-types.ts writes from",
    "// inst/storage-api.json. Edit the description, not this file, and run any",
    "// npm script.",
    "",
    ...types.flatMap((type) => [type, ""]),
    operations,
    "",
    client,
    "",
    status,
    "",
  ].join("\n");
}

// The name of an operation's method, in camelCase, as listRecords for
// list_records.
function camel(name: string): string {
  return name.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

// The declaration of the type of the schema `name`.
function declaration(name: string, schema: Schema, schemas: Schema): string {
  const said = text(schema.description, `The schema ${name}`);
  if (name === BOARD) {
    const asText =
      "The client takes and gives it as the text of its JSON, as blockr.core's store writes and opens it, " +
      "and sends and reads it as the JSON object.";
    return `${comment(`${said} ${asText}`, "")}\nexport type ${name} = string;`;
  }
  const doc = comment(said, "");
  checkKeywords(schema, name);
  if (schema.type === "object" && schema.properties !== undefined) {
    return `${doc}\nexport interface ${name} ${objectType(schema, name, schemas, "")}`;
  }
  return `${doc}\nexport type ${name} = ${typeOf(schema, name, schemas, "")};`;
}

// The type of a schema, at the path `at`, which the errors name, for a line
// indented by `indent`.
function typeOf(schema: Schema, at: string, schemas: Schema, indent: string): string {
  checkKeywords(schema, at);
  if (schema.$ref !== undefined) {
    return refName(schema.$ref, at, schemas);
  }
  if (schema.enum !== undefined) {
    const values = schema.enum;
    if (schema.type !== "string" || !Array.isArray(values) || values.length === 0 || !values.every((value) => typeof value === "string")) {
      throw new Error(`The schema ${at} gives an enum other than of strings.`);
    }
    return values.map((value) => JSON.stringify(value)).join(" | ");
  }
  switch (schema.type) {
    case "string":
      return "string";
    case "integer":
    case "number":
      return "number";
    case "boolean":
      return "boolean";
    case "array":
      return `readonly ${typeOf(object(schema.items, `The items of the schema ${at}`), `${at}.items`, schemas, indent)}[]`;
    case "object":
      if (schema.properties !== undefined) return objectType(schema, at, schemas, indent);
      if (schema.maxProperties === 0) return "Readonly<Record<string, never>>";
      throw new Error(`The schema ${at} gives an object without properties, which only the empty object may.`);
    default:
      throw new Error(`The schema ${at} has the type ${JSON.stringify(schema.type)}, which srcts/build/api-types.ts does not turn into a type.`);
  }
}

// The type of an object with properties, each read-only, and optional where
// the schema does not require it, with its description as its comment, or
// else the description of the schema that it refers to.
function objectType(schema: Schema, at: string, schemas: Schema, indent: string): string {
  const properties = object(schema.properties, `The properties of the schema ${at}`);
  const required = schema.required ?? [];
  if (!Array.isArray(required) || !required.every((name) => typeof name === "string" && Object.hasOwn(properties, name))) {
    throw new Error(`The schema ${at} requires a property that it does not give.`);
  }
  const inner = `${indent}  `;
  const members = Object.entries(properties).map(([name, value]) => {
    const property = object(value, `The property ${name} of the schema ${at}`);
    const path = `${at}.${name}`;
    const said = property.description ?? (property.$ref === undefined ? undefined : referred(property.$ref, path, schemas).description);
    const optional = required.includes(name) ? "" : "?";
    return `${comment(text(said, `The property ${path}`), inner)}\n${inner}readonly ${name}${optional}: ${typeOf(property, path, schemas, inner)};`;
  });
  return `{\n${members.join("\n")}\n${indent}}`;
}

// The name of the schema that `ref` refers to, which the description must give.
function refName(ref: unknown, at: string, schemas: Schema): string {
  if (typeof ref !== "string" || !ref.startsWith(SCHEMA_REF)) {
    throw new Error(`The schema ${at} refers to ${JSON.stringify(ref)}, where it refers to one of the description's schemas.`);
  }
  const name = ref.slice(SCHEMA_REF.length);
  if (!Object.hasOwn(schemas, name)) {
    throw new Error(`The schema ${at} refers to the schema ${name}, which the description does not give.`);
  }
  return name;
}

// The schema that `ref` refers to.
function referred(ref: unknown, at: string, schemas: Schema): Schema {
  const name = refName(ref, at, schemas);
  return object(schemas[name], `The schema ${name}`);
}

// The interfaces Operations and StorageClient and the constant STATUS, from the
// operations that the description's paths give.
function operationTypes(paths: Schema, schemas: Schema, failures: Schema): { operations: string; client: string; status: string } {
  const members: string[] = [];
  const methods: string[] = [];
  const statuses = new Map<string, string>();

  for (const [path, value] of Object.entries(paths)) {
    const name = path.slice(1);
    const at = `The operation ${path}`;
    const item = object(value, at);
    if (!/^\/[a-z_]+$/.test(path) || Object.keys(item).join() !== "post") {
      throw new Error(`${at} is no POST to a path of the operation's name, such as /list_records.`);
    }
    const post = object(item.post, at);
    if (post.operationId !== name) {
      throw new Error(`${at} has the operationId ${JSON.stringify(post.operationId)}, where it has its name.`);
    }

    const body = object(post.requestBody, `The request body of ${name}`);
    const args = refName(jsonSchema(body, `the request body of ${name}`).$ref, `${name}.requestBody`, schemas);
    const responses = object(post.responses, `The responses of ${name}`);
    const reply = refName(jsonSchema(object(responses["200"], `The reply of ${name}`), `the reply of ${name}`).$ref, `${name}.responses.200`, schemas);

    const codes: string[] = [];
    for (const [status, response] of Object.entries(responses)) {
      if (status === "200") continue;
      const ref = object(response, `The response ${status} of ${name}`).$ref;
      if (typeof ref !== "string" || !ref.startsWith(RESPONSE_REF) || !Object.hasOwn(failures, ref.slice(RESPONSE_REF.length))) {
        throw new Error(`The response ${status} of ${name} refers to no failure of the description's responses.`);
      }
      const code = ref.slice(RESPONSE_REF.length);
      const known = statuses.get(code);
      if (known !== undefined && known !== status) {
        throw new Error(`The failure ${code} has the status ${known} in one operation and ${status} in ${name}.`);
      }
      statuses.set(code, status);
      codes.push(`\`${code}\``);
    }

    members.push(
      `${comment(`The operation ${name}.`, "  ")}\n  readonly ${name}: {\n    readonly args: ${args};\n    readonly reply: ${reply};\n  };`,
    );

    const capability = post["x-capability"];
    const said = [
      text(post.description, `The operation ${name}`),
      capability === undefined ? "Every backend gives it." : `The capability \`${text(capability, `The capability of ${name}`)}\` gives it.`,
      codes.length === 0 ? "" : `It fails with ${listing(codes, "or")}.`,
    ];
    const takesNone = object(schemas[args], `The schema ${args}`).maxProperties === 0;
    methods.push(`${comment(said.join(" "), "  ")}\n  ${camel(name)}(${takesNone ? "" : `args: ${args}`}): Promise<${reply}>;`);
  }

  const codes = object(schemas.Code, "The schema Code").enum;
  if (!Array.isArray(codes) || codes.length !== statuses.size || !codes.every((code) => typeof code === "string" && statuses.has(code))) {
    throw new Error(`The codes of the schema Code are not those of the failures that the operations give: ${[...statuses.keys()].join(", ")}.`);
  }

  const client = [
    "The client of the storage API, with a method for each operation, named in camelCase, as `listRecords()` for `list_records`.",
    "A method takes the operation's args as one object, and resolves with its reply.",
    "It rejects with a `StorageError`, which carries the code of the failure.",
  ];
  return {
    operations: `${comment("The args and the reply of each operation, by its name.", "")}\nexport interface Operations {\n${members.join("\n")}\n}`,
    client: `${comment(client.join(" "), "")}\nexport interface StorageClient {\n${methods.join("\n")}\n}`,
    status: [
      comment("The status of each failure's code, with which a service replies over HTTP.", ""),
      "export const STATUS: Readonly<Record<Code, number>> = {",
      ...codes.map((code) => `  ${String(code)}: ${statuses.get(String(code)) ?? ""},`),
      "};",
    ].join("\n"),
  };
}

// The items as a list in prose, as "a, b or c".
function listing(items: readonly string[], last: string): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${last} ${items.at(-1) ?? ""}`;
}

// The schema of the JSON of a request body or a response.
function jsonSchema(content: Schema, what: string): Schema {
  const json = object(object(content.content, `The content of ${what}`)["application/json"], `The JSON of ${what}`);
  return object(json.schema, `The schema of ${what}`);
}

// Throws where the schema at `at` has a keyword outside the part of JSON
// Schema that the description uses.
function checkKeywords(schema: Schema, at: string): void {
  const unknown = Object.keys(schema).filter((key) => !KEYWORDS.has(key));
  if (unknown.length > 0) {
    throw new Error(`The schema ${at} has the keyword ${unknown.join(", ")}, which srcts/build/api-types.ts does not turn into a type.`);
  }
  if (schema.maxProperties !== undefined && schema.maxProperties !== 0) {
    throw new Error(`The schema ${at} has a maxProperties other than 0.`);
  }
}

// The value, which `what` names in the error where it is no JSON object.
function object(value: unknown, what: string): Schema {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${what} is no JSON object.`);
  }
  return value as Schema;
}

// The description, which `what` names in the error where it is no text.
function text(value: unknown, what: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${what} has no description.`);
  }
  return value;
}

// A documentation comment that holds `said`, its lines wrapped at 80
// characters, for a line indented by `indent`.
function comment(said: string, indent: string): string {
  const width = 80 - indent.length - 3;
  const lines: string[] = [];
  for (const paragraph of said.replaceAll("*/", "*\\/").split(/\n\s*\n/)) {
    if (lines.length > 0) lines.push("");
    let line = "";
    for (const word of paragraph.split(/\s+/).filter((part) => part !== "")) {
      if (line !== "" && line.length + 1 + word.length > width) {
        lines.push(line);
        line = word;
      } else {
        line = line === "" ? word : `${line} ${word}`;
      }
    }
    lines.push(line);
  }
  return [`${indent}/**`, ...lines.map((line) => (line === "" ? `${indent} *` : `${indent} * ${line}`)), `${indent} */`].join("\n");
}

// Writes the types of the storage API of the package at `root` into
// srcts/client/api.ts, and gives that file's path from `root`.
export async function writeApiTypes(root: string): Promise<string> {
  const description = JSON.parse(await readFile(join(root, "inst", "storage-api.json"), "utf8")) as unknown;
  const file = join(root, "srcts", "client", "api.ts");
  await writeFile(file, apiTypes(description));
  return relative(root, file);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(await writeApiTypes(resolve(dirname(fileURLToPath(import.meta.url)), "../..")));
}
