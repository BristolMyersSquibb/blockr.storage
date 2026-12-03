// Hey API writes the types of the storage API from its description,
// inst/storage-api.json, into srcts/api, through its plugin
// @hey-api/typescript alone. The client is written against those types, so
// that the two cannot drift. Git ignores what Hey API writes, and every npm
// script that reads the client runs it first: typecheck, lint, test, build and
// docs. Run: npx openapi-ts
//
// The patch makes the schema Board a string in the types alone: the client
// takes and gives a board as the text of its JSON, as blockr.core's store
// writes and opens it, and sends and reads it as the JSON object that the
// description gives.

import { defineConfig } from "@hey-api/openapi-ts";

export default defineConfig({
  input: "./inst/storage-api.json",
  output: {
    path: "./srcts/api",
    module: { extension: ".ts" },
    tsConfigPath: "tsconfig.client.json",
  },
  parser: {
    patch: {
      schemas: {
        Board: (schema) => {
          Object.assign(schema, {
            type: "string",
            description:
              `${schema.description ?? ""} The client takes and gives it as the text of its JSON, ` +
              "as blockr.core's store writes and opens it, and sends and reads it as the JSON object.",
          });
        },
      },
    },
  },
  plugins: ["@hey-api/typescript"],
});
