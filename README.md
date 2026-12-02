# blockr.storage

<!-- badges: start -->
[![lifecycle](https://img.shields.io/badge/lifecycle-experimental-orange.svg)](https://lifecycle.r-lib.org/articles/stages.html#experimental)
<!-- badges: end -->

This package holds Record storage, a plugin that saves [blockr](https://github.com/BristolMyersSquibb/blockr) boards as records and opens them again.
A record keeps every version of its board that a user saved.
The plugin reaches every backend through one storage API.
A deployment can run a service of its own that speaks that API.
Otherwise R serves it, and keeps the records as pins on Posit Connect or in a folder.

The plugin is written for the next version of blockr.
In that version, the browser holds the state of a board, and R evaluates its blocks.
Until that version is released, the package is developed on the [`js-state`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state) branch.
The main branch holds only this README and the licence.
For the current version of blockr, [blockr.session](https://github.com/BristolMyersSquibb/blockr.session) saves and opens boards.
