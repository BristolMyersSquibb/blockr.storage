// TypeDoc writes the reference of the TypeScript of blockr.storage into
// vignettes/articles/typescript, as Markdown pages that pkgdown builds into
// articles of its site, with the options that blockr.ui offers every package
// as `@blockr/ui/docs`.
// Run: npm run docs

import { typedocOptions } from "@blockr/ui/docs";

// The package does not offer an entry that another package imports.
// Its build bundles the client of the storage API into the module of its
// plugin class.
// So the reference documents only that module, which core mounts, by the name
// of its folder in srcts/modules.
// TypeDoc warns about a module that no page holds.
export default typedocOptions({
  reference: {},
  modules: {
    title: "Record storage's module",
    description:
      "The module of Record storage's plugin class, which core mounts. " +
      "It gives the major of core's JS API that it was built against, and the class without its id as its default export.",
    pages: [{ title: "Record storage", modules: ["record-storage"] }],
  },
});
