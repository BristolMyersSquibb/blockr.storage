# Deploys an app script of this folder to Posit Connect, with the packages of
# the new stack installed from GitHub at their `js-state` branches, so that
# Connect installs the same.
# It deploys the app under the name given, and lets every user who signs in
# open it.
# The app sets the blockr option `pins_backend` to "connect", without which R
# refuses to start on Connect, so that R serves the storage API on each
# visitor's own key.
# R gets that key through the app's Visitor API Key integration, which the
# app's owner associates with the app on Connect.
# The script needs the packages connectapi, pak, rsconnect and withr, and the
# environment variables CONNECT_SERVER and CONNECT_API_KEY, which
# `connectapi::connect()` reads.

deploy_to_connect <- function(app, name, pkgs) {

  lib <- withr::local_tempdir()
  withr::local_libpaths(lib, "prefix")

  pak::pkg_install(pkgs, lib = lib, upgrade = FALSE, ask = FALSE)

  dir <- withr::local_tempdir()

  writeLines(
    c(
      "options(blockr.pins_backend = \"connect\")",
      "",
      readLines(system.file("scripts", app, package = "blockr.storage"))
    ),
    file.path(dir, "app.R")
  )

  rsconnect::writeManifest(dir, appPrimaryDoc = "app.R", appMode = "shiny")

  bundle <- connectapi::bundle_dir(dir)

  con <- connectapi::connect()

  task <- con |>
    connectapi::deploy(bundle, name = name) |>
    connectapi::poll_task()

  connectapi::content_update_access_type(task, access_type = "logged_in")

  invisible(task)
}

deploy_to_connect(
  app = "app-dock.R",
  name = "blockr-storage",
  pkgs = c(
    "BristolMyersSquibb/blockr.ui@js-state",
    "BristolMyersSquibb/blockr.core@js-state",
    "BristolMyersSquibb/blockr.dock@js-state",
    "BristolMyersSquibb/blockr.storage@js-state"
  )
)
