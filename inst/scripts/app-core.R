# Runs an app with core's basic frontend, whose board saves through Record
# storage.
# The board holds both plugins, so that `serve()` stops if the app would run
# without one of them.
# The rows of `plugins` leave out the dock, which would otherwise draw the
# board wherever blockr.dock is installed.
# The blockr option `pins_backend` is the pins backend on which R serves the
# records: a pins folder board, or "connect" for Connect's pins on the
# visitor's own key.
# If the option is unset, R serves the records on `pins::board_local()`,
# except on Posit Connect, where R refuses to start.

library(blockr.core)
library(blockr.storage)

serve(
  new_board(
    blocks = c(a = new_dataset_block("iris"), b = new_head_block()),
    links = c(ab = new_link("a", "b", "data")),
    plugins = list(new_basic_frontend_plugin(), new_record_storage_plugin()),
    name = "Iris review"
  ),
  plugins = subset(available_plugins(), package != "blockr.dock")
)
