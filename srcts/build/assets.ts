// Copies what the site's page of the storage API needs into pkgdown/assets,
// which pkgdown copies into the root of the site. Runs after TypeDoc, as the
// script postdocs, so that CI runs it before it builds the site.
// Run: npm run docs
//
// - The page, vignettes/articles/storage-api.qmd, renders the description of
//   the storage API, inst/storage-api.json, with Scalar. It loads both from
//   the site, as storage-api.json and scalar/standalone.js, so that it fetches
//   nothing from another host.
// - Scalar's standalone bundle holds all of Scalar's code, that of its
//   dependencies included. So the script takes that one file from Scalar's
//   package, which npm pack fetches at the version that the script pins, and
//   installs none of the packages that Scalar's package depends on.
// - The script checks the package against the integrity that it pins. The
//   min-release-age of the .npmrc holds for the version, as it does for every
//   package that npm installs, since npm pack runs in the package's root.
// - Git ignores the copies, as it ignores the TypeScript reference.
//
// The script owns what it writes into pkgdown/assets and removes it first, so
// that nothing is left of a file that it no longer copies.

import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);

// Scalar's package, at the version whose bundle the site serves, with the
// integrity that the registry gives for its tarball, and the path of the
// bundle in it. An update of Scalar changes the version and the integrity, and
// `npm view @scalar/api-reference@<version> dist.integrity` prints the latter.
const scalar = {
  spec: "@scalar/api-reference@1.84.0",
  integrity: "sha512-LWKCEg4aI13tsPrYPfNESZnvN/oSSvwv/g9Gt530/Fx61rjIYGBuk5hqYe/XWfKIIZNageax1NC0NCW1byEk4w==",
  bundle: "package/dist/browser/standalone.js",
};

// What the script owns under pkgdown/assets: the description, and the
// directory of Scalar's bundle.
const owned = ["storage-api.json", "scalar"];

// What npm pack prints, as JSON, for each package that it fetches.
interface Packed {
  readonly filename: string;
  readonly integrity: string;
}

// Fetches Scalar's package into `dir`, checks it, and gives the path of the
// bundle that it extracts from it. Runs npm in the package at `root`, so that
// npm reads its .npmrc.
async function scalarBundle(root: string, dir: string): Promise<string> {
  const { stdout } = await run(
    "npm",
    ["pack", scalar.spec, "--json", "--ignore-scripts", "--pack-destination", dir],
    { cwd: root },
  );
  const packed = (JSON.parse(stdout) as Packed[])[0];
  if (packed?.integrity !== scalar.integrity) {
    throw new Error(
      `The tarball of ${scalar.spec} that npm pack fetched has the integrity ${packed?.integrity ?? "none"}, not ${scalar.integrity}.`,
    );
  }
  await run("tar", ["-xzf", join(dir, packed.filename), "-C", dir, scalar.bundle]);
  return join(dir, scalar.bundle);
}

// Copies the files of the page into pkgdown/assets of the package at `root`,
// and gives the files that it wrote, relative to `root`.
export async function copyAssets(root: string): Promise<string[]> {
  const assets = join(root, "pkgdown", "assets");
  const dir = await mkdtemp(join(tmpdir(), "blockr-storage-"));

  try {
    // The files of the page, by their paths under pkgdown/assets, each with
    // the file that it copies.
    const files: Readonly<Record<string, string>> = {
      "storage-api.json": join(root, "inst", "storage-api.json"),
      "scalar/standalone.js": await scalarBundle(root, dir),
    };

    for (const path of owned) {
      await rm(join(assets, path), { recursive: true, force: true });
    }

    for (const [to, from] of Object.entries(files)) {
      await mkdir(dirname(join(assets, to)), { recursive: true });
      await copyFile(from, join(assets, to));
    }

    return Object.keys(files)
      .map((to) => join("pkgdown", "assets", to))
      .sort();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const file of await copyAssets(resolve(dirname(fileURLToPath(import.meta.url)), "../.."))) {
    console.log(file);
  }
}
