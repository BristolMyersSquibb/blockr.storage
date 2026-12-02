import eslint from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  // The types of the storage API, srcts/client/api.ts, are written by
  // srcts/build/api-types.ts, whose tests check what it writes.
  globalIgnores(["inst/", "docs/", "coverage/", "srcts/client/api.ts"]),
  eslint.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // Each directory of srcts is a module, and its index.ts names what it
    // offers. Every file outside the module imports from that file alone, as
    // in blockr.core's client.
    files: ["srcts/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: String.raw`^(\.\.?/)+(?!\.)[^/]+/(?!index\.ts$)`,
              message: "Import another module through its index.ts.",
            },
          ],
        },
      ],
    },
  },
);
