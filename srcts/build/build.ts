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
// - The packages that the plugin bundles from other projects are those that
//   package.json lists in `dependencies`: fflate, which writes the zip file
//   of the dialog of records. The build bundles them, minified, into a file
//   of their own, vendor-<hash>.js, with every name that they export, as
//   blockr.dock's build does. The modules import them from that file by its
//   name.
// - The icons of Lucide that the plugin draws, which srcts/icons/index.ts
//   lists from `@blockr/ui/icons`, go into that file as well, and no others
//   of the entry's icons. The modules import them from that file by its name
//   too.
// - R serves the vendor file beside the modules, with no hash in its URL. So
//   the file's name holds a hash of its content, as blockr.core names the file
//   that holds React, and no browser runs an old copy from its cache. The
//   license comments of what it holds stay, at its end.
// - The build of the modules takes the vendor check that blockr.ui ships beside
//   its preset. It fails the build where a module's bundle would hold code
//   from node_modules, so that it holds only the package's own code,
//   unminified, and a diff of inst/js shows what an edit of srcts changed.
// - The licenses of what the vendor file holds go into LICENSES beside it, by
//   licenses() of `@blockr/ui/build`, as blockr.ui's build writes its own.
//   It has a line for each npm package whose code reached the vendor file,
//   with its version, its author where its package.json names one, and the
//   file, and the text of each license follows the lines that share it.
//   The build reads the packages from the metafile of the vendor file's
//   build, with bundledPackages() of `@blockr/ui/build`.
//   It fails for a package that npm installs without a license file, so that
//   no code ships without its license.
// - What each file that the build writes imports up front goes into
//   preload.json, by staticImports() from `@blockr/ui/build`, as core's build
//   writes its own.
//   R names those files in the head of the page that it serves, as the vendor
//   file that record-storage.js imports.
//   So the browser fetches them as the page loads, rather than each once the
//   file that imports it has loaded.
//
// The build owns inst/js and empties it first, so that nothing is left of a
// file that it no longer writes.

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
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

// The packages that the build bundles into the vendor file, by their names:
// those that package.json lists in `dependencies`.
async function vendorPackages(root: string): Promise<string[]> {
  const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8")) as {
    readonly dependencies?: Readonly<Record<string, string>>;
  };
  return Object.keys(manifest.dependencies ?? {});
}

// The module of the package's code that lists the icons of Lucide that the
// plugin draws, from `@blockr/ui/icons`, which offers some 2,100 of them, and
// the one module that imports them, or undefined where srcts holds no such
// module (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.7.3#the-icons).
// The build bundles what it exports into vendor-<hash>.js, so that the vendor
// file holds those icons alone, and the package's own files import them from
// there.
function iconsEntry(root: string): string | undefined {
  const file = join(root, "srcts", "icons", "index.ts");
  return existsSync(file) ? file : undefined;
}

// Builds the client of the package at `root` and gives the files it wrote,
// relative to `root`.
export async function build(root: string): Promise<string[]> {
  const out = join(root, "inst", "js");
  const entries = await modules(join(root, "srcts"));
  const packages = await vendorPackages(root);
  const icons = iconsEntry(root);
  // What the vendor file exports: the names of the packages and of the icons
  // that srcts/icons/index.ts lists.
  const vendored = icons === undefined ? packages : [...packages, icons];

  await rm(out, { recursive: true, force: true });
  if (entries.length === 0) return [];
  await mkdir(out, { recursive: true });

  const vendor =
    vendored.length === 0 ? undefined : await vendorBundle(root, out, vendored.map((name) => `export * from ${JSON.stringify(name)};`));

  const result = await esbuild.build({
    ...preset,
    absWorkingDir: root,
    outdir: out,
    logLevel: "warning",
    metafile: true,
    plugins: [...(vendor === undefined ? [] : [vendorImports(packages, icons, vendor.file)]), ...preset.plugins, vendorCheck],
    entryPoints: entries.map((entry) => ({ in: entry.file, out: entry.name })),
  });
  if (result.warnings.length > 0) {
    throw new Error("esbuild warned, as printed above");
  }

  // The vendor check keeps code from node_modules out of the modules, so the
  // licenses are those of the vendor file's packages.
  const listed =
    vendor === undefined ? undefined : await licenses(out, new Map<string, readonly BundledPackage[]>([[join(out, vendor.file), vendor.packages]]));

  return [
    ...Object.keys(result.metafile.outputs),
    ...(vendor === undefined ? [] : [relative(root, join(out, vendor.file))]),
    ...(listed === undefined ? [] : [relative(root, listed)]),
    await preloadList(root, out, result.metafile, vendor),
  ].sort();
}

// The vendor file that vendorBundle() wrote: its name, what it imports up
// front, as staticImports() lists it, and the npm packages whose code it
// holds, as bundledPackages() gives them.
interface Vendor {
  readonly file: string;
  readonly imports: readonly string[];
  readonly packages: readonly BundledPackage[];
}

// Bundles what the lines import from the vendored packages and the icons,
// minified, into the vendor file in `out`, and gives the file.
// The name holds a hash of the file's content, as vendor-3f2a9c1d.js.
// The build takes the preset, so that an import of React by a vendored
// package stays an import, and the icons of `@blockr/ui/icons` are bundled.
async function vendorBundle(root: string, out: string, lines: readonly string[]): Promise<Vendor> {
  const result = await esbuild.build({
    ...preset,
    absWorkingDir: root,
    stdin: { contents: lines.join("\n"), resolveDir: root, loader: "js" },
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
  // stdin, as stdin.js.
  // The file's imports and packages go under the file's name instead.
  return {
    file,
    imports: Object.values(staticImports([result.metafile])).flat(),
    packages: [...bundledPackages(result.metafile, root).values()].flat(),
  };
}

// Writes what the files in `out` import up front into `out`, as preload.json,
// and gives its path from `root`.
// The file holds the static imports of the modules, which the build of
// `metafile` wrote, and those of the vendor file where it imports any, under
// the vendor file's name.
async function preloadList(root: string, out: string, metafile: esbuild.Metafile, vendor: Vendor | undefined): Promise<string> {
  const lists: Record<string, readonly string[]> = {
    ...staticImports([metafile]),
    ...(vendor === undefined || vendor.imports.length === 0 ? {} : { [vendor.file]: vendor.imports }),
  };
  const file = join(out, "preload.json");
  const sorted = Object.entries(lists).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  await writeFile(file, `${JSON.stringify(Object.fromEntries(sorted), null, 2)}\n`);
  return relative(root, file);
}

// Leaves each import of a vendored package in a module, and each import of
// the module that lists the plugin's icons, `icons`, an import of the vendor
// file, `file`, by its name beside the module.
function vendorImports(packages: readonly string[], icons: string | undefined, file: string): esbuild.Plugin {
  const vendor = { path: `./${file}`, external: true };
  return {
    name: "blockr.storage-vendor-imports",
    setup(build) {
      build.onResolve({ filter: /^[^./]/ }, (args) => (packages.includes(args.path) ? vendor : undefined));
      build.onResolve({ filter: /^\.\.?\// }, (args) =>
        icons !== undefined && resolve(args.resolveDir, args.path) === icons ? vendor : undefined,
      );
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const file of await build(resolve(dirname(fileURLToPath(import.meta.url)), "../.."))) {
    console.log(file);
  }
}
