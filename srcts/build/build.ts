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
// - The icons of Lucide that the package draws, which srcts/icons/index.ts
//   lists from `@blockr/ui/icons`, go into a file of their own, minified,
//   vendor-<hash>.js, which the modules import them from by its name
//   (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.7.3#the-icons).
//   So a module's bundle holds only the package's own code, as the vendor
//   check asks. R serves the vendor file beside the modules, with no hash in
//   its URL, so its name holds a hash of its content, and no browser runs an
//   old copy from its cache.
// - The licenses of what the vendor file holds go into LICENSES beside it, by
//   licenses() of `@blockr/ui/build`, from the npm packages that
//   bundledPackages() reads from the metafile of its build.
// - What each bundle imports up front goes into preload.json, by
//   staticImports() from `@blockr/ui/build`, as core's build writes its own,
//   the vendor file included. R names those files in the head of the page
//   that it serves.
//   So the browser fetches them as the page loads, rather than each once the
//   file that imports it has loaded.
//
// The build owns inst/js and empties it first, so that nothing is left of a
// file that it no longer writes.

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { preset } from "@blockr/core/build";
import { bundledPackages, licenses, staticImports, vendorCheck } from "@blockr/ui/build";
import type { BundledPackage } from "@blockr/ui/build";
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

// The module of the package's code that lists the icons of Lucide that the
// package draws, from `@blockr/ui/icons`, or undefined where srcts holds no
// such module.
function iconsEntry(root: string): string | undefined {
  const file = join(root, "srcts", "icons", "index.ts");
  return existsSync(file) ? file : undefined;
}

// A vendor file that vendorBundle() wrote: its name, and the npm packages whose
// code it holds, as bundledPackages() gives them.
interface Vendor {
  readonly file: string;
  readonly packages: readonly BundledPackage[];
}

// Bundles what the module of the icons, `icons`, exports, minified, into a
// vendor file in `out`, and gives the file's name and the npm packages whose
// code it holds. The name holds a hash of the file's content, as
// vendor-3f2a9c1d.js. The bundle takes the build preset, which resolves
// `@blockr/ui/icons`.
async function vendorBundle(root: string, out: string, icons: string): Promise<Vendor> {
  const result = await esbuild.build({
    ...preset,
    absWorkingDir: root,
    stdin: { contents: `export * from ${JSON.stringify(icons)};`, resolveDir: root, loader: "js" },
    write: false,
    metafile: true,
    minify: true,
    logLevel: "warning",
  });
  if (result.warnings.length > 0) {
    throw new Error("esbuild warned, as printed above");
  }

  const text = result.outputFiles[0]?.text ?? "";
  const file = `vendor-${createHash("sha256").update(text).digest("hex").slice(0, 8)}.js`;
  await writeFile(join(out, file), text);
  // The build has no path for its output, so its metafile names it after
  // stdin, as stdin.js, and the packages go under the file's name instead.
  return { file, packages: [...bundledPackages(result.metafile, root).values()].flat() };
}

// Leaves each import of the module of the icons, `icons`, in a module an
// import of the vendor file, `file`, by its name beside the module.
function iconImports(icons: string, file: string): esbuild.Plugin {
  return {
    name: "blockr.storage-icon-imports",
    setup(build) {
      build.onResolve({ filter: /^\.\.?\// }, (args) => (resolve(args.resolveDir, args.path) === icons ? { path: `./${file}`, external: true } : undefined));
    },
  };
}

// Builds the client of the package at `root` and gives the files it wrote,
// relative to `root`.
export async function build(root: string): Promise<string[]> {
  const out = join(root, "inst", "js");
  const entries = await modules(join(root, "srcts"));

  await rm(out, { recursive: true, force: true });
  if (entries.length === 0) return [];
  await mkdir(out, { recursive: true });

  const icons = iconsEntry(root);
  const vendor = icons === undefined ? undefined : await vendorBundle(root, out, icons);

  const result = await esbuild.build({
    ...preset,
    absWorkingDir: root,
    outdir: out,
    logLevel: "warning",
    metafile: true,
    plugins: [...(icons === undefined || vendor === undefined ? [] : [iconImports(icons, vendor.file)]), ...preset.plugins, vendorCheck],
    entryPoints: entries.map((entry) => ({ in: entry.file, out: entry.name })),
  });
  if (result.warnings.length > 0) {
    throw new Error("esbuild warned, as printed above");
  }

  // The vendor check keeps code from node_modules out of the modules, so the
  // licenses are those of the vendor file's packages.
  const listed = vendor === undefined ? undefined : await licenses(out, new Map([[join(out, vendor.file), vendor.packages]]));

  const preload = join(out, "preload.json");
  await writeFile(preload, `${JSON.stringify(staticImports([result.metafile]), null, 2)}\n`);

  return [
    ...Object.keys(result.metafile.outputs),
    ...(vendor === undefined ? [] : [relative(root, join(out, vendor.file))]),
    ...(listed === undefined ? [] : [relative(root, listed)]),
    relative(root, preload),
  ].sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const file of await build(resolve(dirname(fileURLToPath(import.meta.url)), "../.."))) {
    console.log(file);
  }
}
