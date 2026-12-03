// Builds the client of blockr.storage, whose bundles R ships in inst/js and
// git keeps, since R CMD check and CRAN run no Node. Run: npm run build
//
// - Before it runs, the script prebuild has Hey API write the types of the
//   storage API from its description, inst/storage-api.json, into srcts/api,
//   as every other npm script that reads the client does, so that the client
//   and the description cannot drift (openapi-ts.config.ts).
// - A module, srcts/modules/<name>/index.ts, is bundled into <name>.js, as the
//   module of Record storage's plugin class is into record-storage.js.
// - Each module takes the build preset that blockr.core ships as
//   `@blockr/core/build`, which extends blockr.ui's, `@blockr/ui/build`, with
//   core's own entry points. It leaves the imports that the page's import map
//   names, such as React, blockr.ui's components and core's helpers in
//   `@blockr/core/util`, imports, so that no bundle holds any of them.
// - The build of the modules takes the vendor check that blockr.ui ships beside
//   its preset. It fails the build where a bundle would hold code from
//   node_modules, so that it holds only the package's own code, unminified, and
//   a diff of inst/js shows what an edit of srcts changed.
// - What each bundle imports up front goes into preload.json, by
//   staticImports() from `@blockr/ui/build`, as core's build writes its own.
//   R names those files in the head of the page that it serves.
//   So the browser fetches them as the page loads, rather than each once the
//   file that imports it has loaded.
//
// The build owns inst/js and empties it first, so that nothing is left of a
// file that it no longer writes.

import { existsSync } from "node:fs";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { preset } from "@blockr/core/build";
import { staticImports, vendorCheck } from "@blockr/ui/build";
import * as esbuild from "esbuild";

interface Entry {
  readonly name: string;
  readonly file: string;
}

// The modules, each by the name of the file that it is bundled into and the
// file that it starts from.
async function modules(src: string): Promise<Entry[]> {
  const dir = join(src, "modules");
  const dirs = existsSync(dir) ? await readdir(dir, { withFileTypes: true }) : [];
  return dirs
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({ name: entry.name, file: join(dir, entry.name, "index.ts") }));
}

// Builds the client of the package at `root` and gives the files it wrote,
// relative to `root`.
export async function build(root: string): Promise<string[]> {
  const out = join(root, "inst", "js");
  const entries = await modules(join(root, "srcts"));

  await rm(out, { recursive: true, force: true });
  if (entries.length === 0) return [];
  await mkdir(out, { recursive: true });

  const result = await esbuild.build({
    ...preset,
    absWorkingDir: root,
    outdir: out,
    logLevel: "warning",
    metafile: true,
    plugins: [...preset.plugins, vendorCheck],
    entryPoints: entries.map((entry) => ({ in: entry.file, out: entry.name })),
  });
  if (result.warnings.length > 0) {
    throw new Error("esbuild warned, as printed above");
  }

  const preload = join(out, "preload.json");
  await writeFile(preload, `${JSON.stringify(staticImports([result.metafile]), null, 2)}\n`);

  return [...Object.keys(result.metafile.outputs), relative(root, preload)].sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const file of await build(resolve(dirname(fileURLToPath(import.meta.url)), "../.."))) {
    console.log(file);
  }
}
