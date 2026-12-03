// Copies what the site's page of the storage API needs into pkgdown/assets,
// which pkgdown copies into the root of the site. Runs after TypeDoc, as the
// script postdocs, so that CI runs it before it builds the site.
// Run: npm run docs
//
// - The page, vignettes/articles/storage-api.qmd, renders the description of
//   the storage API, inst/storage-api.json, with Scalar. It loads both from
//   the site, as storage-api.json and scalar/standalone.js, so that it fetches
//   nothing from another host.
// - Scalar's standalone bundle holds all of Scalar's code, so the site needs
//   no other file of its package.
// - Git ignores the copies, as it ignores the TypeScript reference.
//
// The script owns what it writes into pkgdown/assets and removes it first, so
// that nothing is left of a file that it no longer copies.

import { copyFile, mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// The files of the page, by their paths under pkgdown/assets, each with the
// file that it copies, relative to the root of the package.
const files: Readonly<Record<string, string>> = {
  "storage-api.json": "inst/storage-api.json",
  "scalar/standalone.js": "node_modules/@scalar/api-reference/dist/browser/standalone.js",
};

// What the script owns under pkgdown/assets: the description, and the
// directory of Scalar's bundle.
const owned = ["storage-api.json", "scalar"];

// Copies the files of the page into pkgdown/assets of the package at `root`,
// and gives the files that it wrote, relative to `root`.
export async function copyAssets(root: string): Promise<string[]> {
  const assets = join(root, "pkgdown", "assets");

  for (const path of owned) {
    await rm(join(assets, path), { recursive: true, force: true });
  }

  for (const [to, from] of Object.entries(files)) {
    await mkdir(dirname(join(assets, to)), { recursive: true });
    await copyFile(join(root, from), join(assets, to));
  }

  return Object.keys(files)
    .map((to) => join("pkgdown", "assets", to))
    .sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const file of await copyAssets(resolve(dirname(fileURLToPath(import.meta.url)), "../.."))) {
    console.log(file);
  }
}
