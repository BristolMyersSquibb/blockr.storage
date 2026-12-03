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

test_that("R gives the request backend and each operation on a pins folder", {

  folder <- file.path(withr::local_tempdir(), "records")
  local_storage_options(folder = folder)

  reqs <- plugin_requests(new_record_storage_plugin())

  expect_named(reqs, c("backend", api_operations()))
  expect_identical(storage_request(reqs, "backend"), list(backend = "folder"))
  expect_false(dir.exists(folder))

  storage_request(reqs, "list_records")
  expect_true(dir.exists(folder))
})

test_that("R serves the folder of storage_folder on Posit Connect too", {

  for (product in c("POSIT_PRODUCT", "RSTUDIO_PRODUCT")) {

    local_storage_options(folder = withr::local_tempdir())
    withr::local_envvar(set_names(list("CONNECT"), product))

    reqs <- plugin_requests(new_record_storage_plugin())

    expect_named(reqs, c("backend", api_operations()))
    expect_identical(storage_request(reqs, "backend"), list(backend = "folder"))
  }
})

test_that("R serves a local pins board off Connect without storage_folder", {

  local_storage_options()

  reqs <- plugin_requests(new_record_storage_plugin())

  expect_named(reqs, c("backend", api_operations()))
  expect_identical(storage_request(reqs, "backend"), list(backend = "folder"))
})

test_that("R gives backend alone on Connect without storage_folder", {

  local_storage_options(connect = TRUE)

  reqs <- plugin_requests(new_record_storage_plugin())

  expect_named(reqs, "backend")
  expect_error(reqs$backend(), class = "storage_backend_unavailable")
})

test_that("R gives backend alone where storage_backend names a service", {

  urls <- c(
    "https://example.com/storage",
    "http://localhost:8080",
    "HTTPS://example.com",
    "/storage"
  )

  for (url in urls) {

    local_storage_options(backend = url)

    reqs <- plugin_requests(new_record_storage_plugin())

    expect_named(reqs, "backend")
    expect_identical(
      storage_request(reqs, "backend"),
      list(backend = "service", url = url)
    )
  }
})

test_that("environment variables set the blockr options too", {

  local_storage_options()
  withr::local_envvar(BLOCKR_STORAGE_BACKEND = "https://example.com/storage")

  reqs <- plugin_requests(new_record_storage_plugin())

  expect_identical(
    storage_request(reqs, "backend"),
    list(backend = "service", url = "https://example.com/storage")
  )

  withr::local_envvar(BLOCKR_STORAGE_BACKEND = "pin")

  expect_error(
    plugin_requests(new_record_storage_plugin()),
    class = "storage_backend_invalid"
  )
})

test_that("R refuses a storage_backend other than \"pins\" or a URL", {

  values <- list(
    "pin", "Pins", "", "storage", "./storage", "ftp://example.com",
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

test_that("R refuses a storage_folder beside a URL, or one that is no path", {

  local_storage_options(
    backend = "https://example.com/storage",
    folder = withr::local_tempdir()
  )

  expect_error(
    plugin_requests(new_record_storage_plugin()),
    class = "storage_folder_invalid"
  )

  for (value in list("", NA_character_, c("a", "b"), 1, list())) {

    local_storage_options(folder = value)

    expect_error(
      plugin_requests(new_record_storage_plugin()),
      class = "storage_folder_invalid"
    )
  }
})

test_that("R refuses a storage_tag where it serves no Connect backend", {

  cases <- list(
    list(backend = "https://example.com/storage", connect = TRUE),
    list(folder = withr::local_tempdir(), connect = TRUE),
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

    local_storage_options(tag = value, connect = TRUE)

    expect_error(
      plugin_requests(new_record_storage_plugin()),
      class = "storage_tag_invalid"
    )
  }
})

test_that("R takes a storage_tag on Connect without storage_folder", {

  local_storage_options(tag = "blockr", connect = TRUE)

  expect_named(plugin_requests(new_record_storage_plugin()), "backend")
})

test_that("R reads none of the blockr options of blockr.session", {

  local_storage_options()
  withr::local_options(
    blockr.session_mgmt_backend = "https://example.com/storage",
    blockr.session_connect_tag = "blockr"
  )

  reqs <- plugin_requests(new_record_storage_plugin())

  expect_identical(storage_request(reqs, "backend"), list(backend = "folder"))
})
