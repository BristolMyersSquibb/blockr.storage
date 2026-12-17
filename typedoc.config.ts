// TypeDoc writes the reference of the TypeScript of blockr.storage into
// vignettes/articles/typescript, as Markdown pages that pkgdown builds into
// articles of its site, with the options that blockr.ui offers every package
// as `@blockr/ui/docs`.
// Run: npm run docs

import { typedocOptions } from "@blockr/ui/docs";

// Other packages do not import from blockr.storage, so the reference documents
// the package's module alone, by the name of its folder in srcts/modules.
// The client of the storage API is internal to the package, since the build
// bundles it into the module's file.
// TypeDoc warns about a module that no page holds, and about a module here
// that it does not find in srcts/modules.
export default typedocOptions({
  reference: {},
  modules: {
    title: "The module of blockr.storage",
    description:
      "The module that core mounts, with the major of core's JS API that it was built against and its default export.",
    pages: [{ title: "Record storage", modules: ["record-storage"] }],
  },
});
