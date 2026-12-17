# Runs an app with the dock, whose board saves through Record storage.
# The board holds the plugin, so that `serve()` stops if the app's plugins
# lack it.
# The default of `serve()` runs the plugin wherever blockr.storage is
# installed, but that default may change.
# The dock draws the plugin's controls in its navbar, and the item that
# `navbar_storage("avatar")` appends places the avatar after the options
# button.
# The blockr option `pins_backend` is the pins backend on which R serves the
# records: a pins folder board, or "connect" for Connect's pins on the
# visitor's own key.
# If the option is unset, R serves the records on `pins::board_local()`,
# except on Posit Connect, where R refuses to start.

library(blockr.core)
library(blockr.dock)
library(blockr.storage)

serve(
  new_board(
    blocks = c(a = new_dataset_block("iris"), b = new_head_block()),
    links = c(ab = new_link("a", "b", "data")),
    plugins = list(new_record_storage_plugin()),
    name = "Iris review"
  ),
  navbar = c(default_navbar(), navbar_storage("avatar"))
)
