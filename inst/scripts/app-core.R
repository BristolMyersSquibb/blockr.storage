# Runs an app with core's basic frontend, whose board saves through Record
# storage, as every app does wherever blockr.storage is installed.
# The rows of `plugins` leave out the dock, which would otherwise draw the
# board wherever blockr.dock is installed.
# R serves the records on the pins folder that the blockr option
# `storage_folder` names, or else on `pins::board_local()`.

library(blockr.core)
library(blockr.storage)

serve(
  new_board(
    blocks = c(a = new_dataset_block("iris"), b = new_head_block()),
    links = c(ab = new_link("a", "b", "data")),
    name = "Iris review"
  ),
  plugins = subset(available_plugins(), package != "blockr.dock")
)
