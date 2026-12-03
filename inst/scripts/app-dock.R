# Runs an app with the dock, whose board saves through Record storage, as
# every app does wherever blockr.storage is installed.
# The dock draws the plugin's controls in its navbar, and the item that
# `navbar_storage("avatar")` appends places the avatar after the options
# button.
# R serves the records on the pins folder that the blockr option
# `storage_folder` names, or else, off Posit Connect, on `pins::board_local()`.

library(blockr.core)
library(blockr.dock)
library(blockr.storage)

serve(
  new_board(
    blocks = c(a = new_dataset_block("iris"), b = new_head_block()),
    links = c(ab = new_link("a", "b", "data")),
    name = "Iris review"
  ),
  navbar = c(default_navbar(), navbar_storage("avatar"))
)
