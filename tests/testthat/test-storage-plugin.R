test_that("the plugin is a storage plugin of its own class, without state", {

  plugin <- new_record_storage_plugin()

  expect_s3_class(
    plugin,
    c("record_storage_plugin", "storage_plugin", "plugin"),
    exact = TRUE
  )
  expect_identical(
    plugin_class_id(plugin),
    list(package = "blockr.storage", id = "record_storage_plugin")
  )
  expect_length(plugin_state(plugin), 0L)
})

test_that("the package lists the class with its name and module", {

  expect_identical(
    ._BLOCKR_MODULES_[["plugins"]],
    list(
      new_record_storage_plugin = list(
        id = "record_storage_plugin",
        name = "Record storage",
        module = "js/record-storage.js"
      )
    )
  )

  expect_true(
    nzchar(system.file("js/record-storage.js", package = "blockr.storage"))
  )
})

test_that("core finds the plugin's class in the package's listing", {

  plugins <- available_plugins()

  expect_identical(
    plugins[plugins[["package"]] == "blockr.storage", "id"],
    "record_storage_plugin"
  )
})

test_that("backend registers the endpoint of a folder board, and names it", {

  local_storage_options(pins = pins::board_folder(withr::local_tempdir()))

  reqs <- plugin_requests(new_record_storage_plugin())
  session <- fake_session()

  expect_named(reqs, "backend")
  expect_identical(
    send_backend(reqs, session),
    list(
      backend = "folder",
      url = "session/0123abcd/dataobj/blockr-storage?w=&nonce=1f2e3d"
    )
  )
  expect_identical(ls(session$endpoints), endpoint_name())

  ctx <- list(endpoint = session$endpoints[[endpoint_name()]])

  expect_identical(storage_reply(ctx, "list_records"), list(records = list()))
})

test_that("backend fails outside a Shiny session", {

  local_storage_options(pins = pins::board_folder(withr::local_tempdir()))

  expect_error(
    plugin_requests(new_record_storage_plugin())$backend(),
    class = "storage_session_missing"
  )
})

test_that("R serves a folder board on Posit Connect too", {

  for (product in c("POSIT_PRODUCT", "RSTUDIO_PRODUCT")) {

    local_storage_options(pins = pins::board_folder(withr::local_tempdir()))
    withr::local_envvar(set_names(list("CONNECT"), product))

    reqs <- plugin_requests(new_record_storage_plugin())

    expect_named(reqs, "backend")
    expect_identical(send_backend(reqs)$backend, "folder")
  }
})

test_that("R serves the local board off Connect without pins_backend", {

  folder <- file.path(withr::local_tempdir(), "records")

  local_storage_options()
  local_mocked_bindings(
    board_local = function(...) pins::board_folder(folder),
    .package = "pins"
  )

  reqs <- plugin_requests(new_record_storage_plugin())
  session <- fake_session()

  expect_named(reqs, "backend")
  expect_identical(send_backend(reqs, session)$backend, "folder")
  expect_false(dir.exists(folder))

  ctx <- list(endpoint = session$endpoints[[endpoint_name()]])

  expect_identical(storage_reply(ctx, "list_records"), list(records = list()))
  expect_true(dir.exists(folder))
})

test_that("R refuses to start on Posit Connect without pins_backend", {

  for (product in c("POSIT_PRODUCT", "RSTUDIO_PRODUCT")) {

    local_storage_options()
    withr::local_envvar(set_names(list("CONNECT"), product))

    expect_error(
      plugin_requests(new_record_storage_plugin()),
      class = "pins_backend_invalid"
    )
  }
})

test_that("R serves Connect's pins where pins_backend is \"connect\"", {

  local_storage_options(pins = "connect", connect = TRUE)
  local_connect_backend_stub()

  reqs <- plugin_requests(new_record_storage_plugin())

  expect_named(reqs, "backend")
  expect_identical(reqs[["backend"]](), list(backend = "connect", tag = NULL))
})

test_that("R refuses pins_backend \"connect\" off Posit Connect", {

  local_storage_options(pins = "connect")

  expect_error(
    plugin_requests(new_record_storage_plugin()),
    class = "pins_backend_invalid"
  )
})

test_that("backend names the service that storage_backend gives", {

  urls <- c(
    "https://example.com/storage",
    "http://localhost:8080",
    "HTTPS://example.com"
  )

  for (url in urls) {

    local_storage_options(backend = url)

    reqs <- plugin_requests(new_record_storage_plugin())
    session <- fake_session()

    expect_named(reqs, "backend")
    expect_identical(
      send_backend(reqs, session),
      list(backend = "service", url = url)
    )
    expect_length(ls(session$endpoints), 0L)
  }
})

test_that("environment variables set the blockr options too", {

  local_storage_options()
  withr::local_envvar(BLOCKR_STORAGE_BACKEND = "https://example.com/storage")

  expect_identical(
    send_backend(plugin_requests(new_record_storage_plugin())),
    list(backend = "service", url = "https://example.com/storage")
  )

  withr::local_envvar(BLOCKR_STORAGE_BACKEND = "pin")

  expect_error(
    plugin_requests(new_record_storage_plugin()),
    class = "storage_backend_invalid"
  )

  withr::local_envvar(
    BLOCKR_STORAGE_BACKEND = NA,
    BLOCKR_PINS_BACKEND = "connect",
    BLOCKR_STORAGE_TAG = "blockr",
    POSIT_PRODUCT = "CONNECT"
  )

  local_connect_backend_stub()

  expect_identical(
    plugin_requests(new_record_storage_plugin())[["backend"]](),
    list(backend = "connect", tag = "blockr")
  )

  withr::local_envvar(
    BLOCKR_PINS_BACKEND = withr::local_tempdir(),
    BLOCKR_STORAGE_TAG = NA
  )

  expect_error(
    plugin_requests(new_record_storage_plugin()),
    class = "pins_backend_invalid"
  )
})

test_that("R refuses a storage_backend other than \"pins\" or a URL", {

  values <- list(
    "pin", "Pins", "", "storage", "./storage", "/storage",
    "//example.com/storage", "ftp://example.com",
    "https://", NA_character_, c("pins", "pins"), 1, list()
  )

  for (value in values) {

    local_storage_options(backend = value)

    expect_error(
      plugin_requests(new_record_storage_plugin()),
      class = "storage_backend_invalid"
    )
  }
})

test_that("R refuses a pins_backend beside a URL, or one of another kind", {

  for (pins in list(pins::board_folder(withr::local_tempdir()), "connect")) {

    local_storage_options(
      backend = "https://example.com/storage",
      pins = pins,
      connect = TRUE
    )

    expect_error(
      plugin_requests(new_record_storage_plugin()),
      class = "pins_backend_invalid"
    )
  }

  values <- list(
    "", NA_character_, "Connect", "folder", withr::local_tempdir(),
    c("connect", "connect"), 1, list(),
    structure(list(), class = c("pins_board_connect", "pins_board")),
    structure(list(), class = c("pins_board_s3", "pins_board"))
  )

  for (value in values) {

    local_storage_options(pins = value)

    expect_error(
      plugin_requests(new_record_storage_plugin()),
      class = "pins_backend_invalid"
    )
  }
})

test_that("R refuses a storage_tag where it serves no Connect backend", {

  cases <- list(
    list(backend = "https://example.com/storage", connect = TRUE),
    list(pins = pins::board_folder(withr::local_tempdir()), connect = TRUE),
    list(connect = FALSE)
  )

  for (case in cases) {

    do.call(local_storage_options, c(case, list(tag = "blockr")))

    expect_error(
      plugin_requests(new_record_storage_plugin()),
      class = "storage_tag_invalid"
    )
  }

  for (value in list("", NA_character_, 1)) {

    local_storage_options(tag = value, pins = "connect", connect = TRUE)

    expect_error(
      plugin_requests(new_record_storage_plugin()),
      class = "storage_tag_invalid"
    )
  }
})

test_that("R takes a storage_tag where pins_backend is \"connect\"", {

  local_storage_options(tag = "blockr", pins = "connect", connect = TRUE)
  local_connect_backend_stub()

  reqs <- plugin_requests(new_record_storage_plugin())

  expect_named(reqs, "backend")
  expect_identical(
    reqs[["backend"]](),
    list(backend = "connect", tag = "blockr")
  )
})
