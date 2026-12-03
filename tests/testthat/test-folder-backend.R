# Each operation of the folder backend against the examples of the storage
# API's description, on a pins folder in a temporary directory, owned by the
# user that the examples name, jane.

test_that("capabilities gives saving and versioning alone", {

  reqs <- local_folder_requests()$reqs
  reply <- storage_request(reqs, "capabilities")

  expect_fits(reply, api_reply("capabilities"))
  expect_identical(
    reply,
    list(
      api = 1L,
      saving = TRUE,
      versioning = TRUE,
      sharing = FALSE,
      visibility = FALSE,
      user_discovery = FALSE,
      group_discovery = FALSE
    )
  )
})

test_that("user gives the user under whom R runs", {

  reqs <- local_folder_requests()$reqs
  reply <- storage_request(reqs, "user")

  expect_fits(reply, api_reply("user"))
  expect_identical(reply, list(owner = "jane", name = "jane"))

  testthat::local_mocked_bindings(run_user = function() Sys.info()[["user"]])

  expect_identical(
    storage_request(reqs, "user")$owner,
    Sys.info()[["user"]]
  )
})

test_that("create_record creates a record with the board as its version", {

  ctx <- local_folder_requests()
  args <- api_args("create_record")

  reply <- storage_request(
    ctx$reqs,
    "create_record",
    key = args$key,
    board = board_text(args$board)
  )

  expect_fits(reply, api_reply("create_record"))
  expect_identical(reply$owner, "jane")
  expect_identical(reply$key, "sales-review")
  expect_match(reply$version, "^[0-9]{8}T[0-9]{6}Z-[0-9a-f]{5}$")
  expect_match(reply$saved, "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:]{8}Z$")

  meta <- pins::pin_meta(pins::board_folder(ctx$folder), "sales-review")

  expect_identical(meta$tags, "blockr-board")
  expect_identical(meta$title, "sales-review")
  expect_identical(meta$file, "sales-review.json")
  expect_identical(meta$local$version, reply$version)
})

test_that("create_record refuses a key that any pin in the folder holds", {

  ctx <- local_folder_requests()

  create_example(ctx$reqs)
  upload_pin(ctx$folder, "q3-cohorts", "{}", "blockr-session")

  for (key in c("sales-review", "q3-cohorts")) {
    expect_storage_failure(
      create_example(ctx$reqs, key),
      "key_taken",
      paste0("A pin in the folder holds the key ", key, " already.")
    )
  }

  expect_identical(
    nrow(pins::pin_versions(pins::board_folder(ctx$folder), "q3-cohorts")),
    1L
  )
})

test_that("list_records gives every record, the latest save first", {

  ctx <- local_folder_requests()

  expect_identical(
    storage_request(ctx$reqs, "list_records"),
    list(records = list())
  )

  wait_next_second()
  first <- create_example(ctx$reqs)
  create_example(ctx$reqs, "q3-cohorts")
  wait_next_second()
  latest <- storage_request(
    ctx$reqs,
    "add_version",
    owner = "jane",
    key = "sales-review",
    board = board_text(list(format = 1L))
  )

  reply <- storage_request(ctx$reqs, "list_records")

  expect_fits(reply, api_reply("list_records"))
  expect_identical(
    reply$records,
    list(
      list(
        owner = "jane",
        key = "sales-review",
        saved = latest$saved,
        writable = TRUE
      ),
      list(
        owner = "jane",
        key = "q3-cohorts",
        saved = first$saved,
        writable = TRUE
      )
    )
  )
})

test_that("record_versions gives every version, the latest first", {

  ctx <- local_folder_requests()

  wait_next_second()
  first <- create_example(ctx$reqs)
  wait_next_second()
  latest <- storage_request(
    ctx$reqs,
    "add_version",
    owner = "jane",
    key = "sales-review",
    board = board_text(list(format = 1L))
  )

  reply <- storage_request(
    ctx$reqs,
    "record_versions",
    owner = "jane",
    key = "sales-review"
  )

  expect_fits(reply, api_reply("record_versions"))
  expect_identical(
    reply$versions,
    list(
      list(version = latest$version, saved = latest$saved),
      list(version = first$version, saved = first$saved)
    )
  )
})

test_that("of two versions of one second, the one written last comes first", {

  ctx <- local_folder_requests()

  wait_next_second()
  first <- create_example(ctx$reqs)
  second <- storage_request(
    ctx$reqs,
    "add_version",
    owner = "jane",
    key = "sales-review",
    board = board_text(list(format = 1L))
  )

  skip_if(first$saved != second$saved, "The two saves took two seconds.")

  versions <- function() {
    chr_xtr(
      storage_request(
        ctx$reqs,
        "record_versions",
        owner = "jane",
        key = "sales-review"
      )$versions,
      "version"
    )
  }

  Sys.setFileTime(
    file.path(ctx$folder, "sales-review", second$version),
    Sys.time() + 10
  )

  expect_identical(versions(), c(second$version, first$version))

  Sys.setFileTime(
    file.path(ctx$folder, "sales-review", first$version),
    Sys.time() + 20
  )

  expect_identical(versions(), c(first$version, second$version))
})

test_that("read_version gives the board's text as the client sent it", {

  ctx <- local_folder_requests()

  board <- "{\n  \"format\": 1,\n  \"b\": \"über\",\n  \"a\": {}\n}\n"

  wait_next_second()
  first <- create_example(ctx$reqs, board = board)
  wait_next_second()
  latest <- storage_request(
    ctx$reqs,
    "add_version",
    owner = "jane",
    key = "sales-review",
    board = example_board()
  )

  read <- function(...) {
    run_request(ctx$reqs, "read_version", owner = "jane", key = "sales-review",
                ...)
  }

  reply <- read(version = first$version)

  expect_s3_class(reply, "reply_body")
  expect_identical(reply$type, "application/json")
  expect_identical(
    reply_text(reply),
    paste0(
      "{\"version\":\"", first$version, "\",\"saved\":\"", first$saved,
      "\",\"board\":", board, "}"
    )
  )

  reply <- jsonlite::parse_json(reply_text(read()))

  expect_fits(reply, api_reply("read_version"))
  expect_identical(reply$version, latest$version)
  expect_identical(reply$saved, latest$saved)
  expect_identical(reply$board, api_args("create_record")$board)
})

test_that("read_version refuses a version that the record lacks", {

  ctx <- local_folder_requests()
  create_example(ctx$reqs)

  args <- api_args("read_version")

  expect_storage_failure(
    storage_request(
      ctx$reqs,
      "read_version",
      owner = args$owner,
      key = args$key,
      version = args$version
    ),
    "not_found",
    paste0(
      "The workflow sales-review of jane has no version ", args$version, "."
    )
  )
})

test_that("suggest_key makes a key from the name, free in the folder", {

  ctx <- local_folder_requests()

  suggest <- function(name) {
    reply <- storage_request(ctx$reqs, "suggest_key", name = name)
    expect_fits(reply, api_reply("suggest_key"))
    reply$key
  }

  expect_identical(suggest(api_args("suggest_key")$name), "sales-review")

  create_example(ctx$reqs)
  expect_identical(suggest("Sales review"), "sales-review-2")

  create_example(ctx$reqs, "sales-review-2")
  expect_identical(suggest("Sales review"), "sales-review-3")

  upload_pin(ctx$folder, "q3-cohorts", "{}", "blockr-session")
  expect_identical(suggest("Q3 cohorts"), "q3-cohorts-2")
})

test_that("R makes a key from a name by its rule", {

  expect_identical(key_from_name("Sales review"), "sales-review")
  expect_identical(key_from_name("sales-review (1)"), "sales-review-1")
  expect_identical(key_from_name("Données été 2026"),
                   "donnees-ete-2026")
  expect_identical(key_from_name("Straße"), "strasse")
  expect_identical(key_from_name("--My__Board--"), "my__board")
  expect_identical(key_from_name("a  .  b"), "a-b")
  expect_identical(key_from_name(""), "workflow")
  expect_identical(key_from_name("!?"), "workflow")
  expect_identical(key_from_name("数据"), "workflow")
})

test_that("add_version adds the board to the record as its latest version", {

  ctx <- local_folder_requests()

  wait_next_second()
  first <- create_example(ctx$reqs)
  wait_next_second()

  args <- api_args("add_version")
  reply <- storage_request(
    ctx$reqs,
    "add_version",
    owner = args$owner,
    key = args$key,
    board = board_text(args$board)
  )

  expect_fits(reply, api_reply("add_version"))
  expect_false(identical(reply$version, first$version))

  versions <- storage_request(
    ctx$reqs,
    "record_versions",
    owner = "jane",
    key = "sales-review"
  )$versions

  expect_identical(
    chr_xtr(versions, "version"),
    c(reply$version, first$version)
  )
})

test_that("a board that the latest version of the second holds adds none", {

  ctx <- local_folder_requests()

  wait_next_second()
  first <- create_example(ctx$reqs)
  again <- storage_request(
    ctx$reqs,
    "add_version",
    owner = "jane",
    key = "sales-review",
    board = example_board()
  )

  skip_if(first$saved != again$saved, "The two saves took two seconds.")

  expect_identical(again, first[c("version", "saved")])
  expect_length(
    storage_request(
      ctx$reqs,
      "record_versions",
      owner = "jane",
      key = "sales-review"
    )$versions,
    1L
  )
})

test_that("delete_version deletes a version, but for the latest", {

  ctx <- local_folder_requests()

  wait_next_second()
  first <- create_example(ctx$reqs)
  wait_next_second()
  latest <- storage_request(
    ctx$reqs,
    "add_version",
    owner = "jane",
    key = "sales-review",
    board = board_text(list(format = 1L))
  )

  expect_storage_failure(
    storage_request(
      ctx$reqs,
      "delete_version",
      owner = "jane",
      key = "sales-review",
      version = latest$version
    ),
    "invalid",
    paste0(
      "The latest version of the workflow sales-review cannot be deleted, ",
      "only the workflow as a whole."
    )
  )

  reply <- storage_request(
    ctx$reqs,
    "delete_version",
    owner = "jane",
    key = "sales-review",
    version = first$version
  )

  expect_fits(reply, api_reply("delete_version"))
  expect_identical(reply, set_names(list(), character()))

  expect_storage_failure(
    storage_request(
      ctx$reqs,
      "delete_version",
      owner = "jane",
      key = "sales-review",
      version = first$version
    ),
    "not_found"
  )

  versions <- storage_request(
    ctx$reqs,
    "record_versions",
    owner = "jane",
    key = "sales-review"
  )$versions

  expect_identical(chr_xtr(versions, "version"), latest$version)
})

test_that("delete_record deletes the record with every version", {

  ctx <- local_folder_requests()
  create_example(ctx$reqs)

  args <- api_args("delete_record")
  reply <- storage_request(
    ctx$reqs,
    "delete_record",
    owner = args$owner,
    key = args$key
  )

  expect_fits(reply, api_reply("delete_record"))
  expect_identical(reply, set_names(list(), character()))
  expect_false(dir.exists(file.path(ctx$folder, "sales-review")))
  expect_identical(
    storage_request(ctx$reqs, "list_records"),
    list(records = list())
  )

  expect_storage_failure(
    storage_request(
      ctx$reqs,
      "delete_record",
      owner = "jane",
      key = "sales-review"
    ),
    "not_found",
    "The workflow sales-review of jane does not exist."
  )
})

test_that("the operations of sharing fail with unsupported", {

  reqs <- local_folder_requests()$reqs
  sharing <- c(
    "access", "set_access", "share", "unshare", "find_users", "find_groups"
  )

  for (operation in sharing) {

    reply <- do.call(
      storage_request,
      c(list(reqs, operation), api_args(operation))
    )

    expect_storage_failure(
      reply,
      "unsupported",
      "A pins folder shares no workflow."
    )
  }
})

test_that("each operation gives each failure as the description's example", {

  ctx <- local_folder_requests()
  create_example(ctx$reqs)

  failing <- list(
    record_versions = list(not_found = list(owner = "omar", key = "x")),
    read_version = list(not_found = list(owner = "jane", key = "x")),
    create_record = list(
      key_taken = list(key = "sales-review", board = example_board()),
      invalid_key = list(key = "..", board = example_board()),
      invalid = list(key = "x")
    ),
    add_version = list(
      not_found = list(owner = "jane", key = "x", board = example_board())
    ),
    delete_version = list(
      not_found = list(owner = "jane", key = "sales-review", version = "x")
    ),
    delete_record = list(not_found = list(owner = "jane", key = "x"))
  )

  for (operation in names(failing)) {

    expect_true(all(names(failing[[operation]]) %in%
                      api_failure_codes(operation)))

    for (code in names(failing[[operation]])) {
      expect_storage_failure(
        do.call(
          storage_request,
          c(list(ctx$reqs, operation), failing[[operation]][[code]])
        ),
        code
      )
    }
  }
})

test_that("an operation whose args do not fit it fails with invalid", {

  reqs <- local_folder_requests()$reqs

  expect_storage_failure(
    storage_request(reqs, "record_versions", owner = "jane"),
    "invalid",
    "The args of record_versions lack the key."
  )
  expect_storage_failure(
    storage_request(reqs, "read_version", owner = "jane", key = "a",
                    version = 1),
    "invalid",
    "The version in the args of read_version is no string."
  )
  expect_storage_failure(
    storage_request(reqs, "suggest_key"),
    "invalid",
    "The args of suggest_key lack the name."
  )
  expect_storage_failure(
    storage_request(reqs, "add_version", owner = "jane", key = "a"),
    "invalid",
    "The args of add_version lack the board."
  )
})

test_that("R refuses a key or a version that leads pins out of its folder", {

  ctx <- local_folder_requests()
  root <- dirname(ctx$folder)

  create_example(ctx$reqs)

  # What pins would delete for the key or the version "..": the folders beside
  # the board's folder, and the folder of every record in it.
  dir.create(file.path(root, "beside"))
  writeLines("kept", file.path(root, "beside", "kept.txt"))

  keys <- c("", ".", "..", "a/b", "a\\b", "../beside", "..\\beside")

  for (key in keys) {

    expect_storage_failure(
      create_example(ctx$reqs, key),
      "invalid_key",
      paste0(
        "A key is not empty, is neither . nor .., and holds no slash or ",
        "backslash."
      )
    )

    for (operation in c("record_versions", "read_version", "delete_record")) {
      expect_storage_failure(
        storage_request(ctx$reqs, operation, owner = "jane", key = key),
        "not_found"
      )
    }

    expect_storage_failure(
      storage_request(ctx$reqs, "add_version", owner = "jane", key = key,
                      board = example_board()),
      "not_found"
    )
    expect_storage_failure(
      storage_request(ctx$reqs, "delete_version", owner = "jane", key = key,
                      version = "x"),
      "not_found"
    )
  }

  for (version in c("", ".", "..", "a/b", "a\\b", "../..")) {
    for (operation in c("read_version", "delete_version")) {
      expect_storage_failure(
        storage_request(ctx$reqs, operation, owner = "jane",
                        key = "sales-review", version = version),
        "not_found"
      )
    }
  }

  expect_identical(readLines(file.path(root, "beside", "kept.txt")), "kept")
  expect_identical(
    chr_xtr(storage_request(ctx$reqs, "list_records")$records, "key"),
    "sales-review"
  )
})

test_that("R refuses the records of another owner with not_found", {

  ctx <- local_folder_requests()
  create_example(ctx$reqs)

  expect_storage_failure(
    storage_request(ctx$reqs, "read_version", owner = "omar",
                    key = "sales-review"),
    "not_found",
    "The workflow sales-review of omar does not exist."
  )
  expect_storage_failure(
    storage_request(ctx$reqs, "delete_record", owner = "omar",
                    key = "sales-review"),
    "not_found"
  )
  expect_true(dir.exists(file.path(ctx$folder, "sales-review")))
})

test_that("a pin that blockr.session saved is no record", {

  ctx <- local_folder_requests()
  upload_pin(ctx$folder, "q3-cohorts", "{\"version\": 1}", "blockr-session")

  said <- "The pin q3-cohorts holds no workflow that blockr.storage can open."

  expect_identical(
    storage_request(ctx$reqs, "list_records"),
    list(records = list())
  )

  for (operation in c("record_versions", "read_version", "delete_record")) {
    expect_storage_failure(
      storage_request(ctx$reqs, operation, owner = "jane", key = "q3-cohorts"),
      "not_found",
      said
    )
  }

  expect_storage_failure(
    storage_request(ctx$reqs, "add_version", owner = "jane",
                    key = "q3-cohorts", board = example_board()),
    "not_found",
    said
  )

  expect_identical(
    nrow(pins::pin_versions(pins::board_folder(ctx$folder), "q3-cohorts")),
    1L
  )
})

test_that("a converted record lists its versions of blockr.session too", {

  ctx <- local_folder_requests()

  wait_next_second()
  upload_pin(ctx$folder, "q3-cohorts", "{\"version\": 1}", "blockr-session")
  wait_next_second()
  upload_pin(ctx$folder, "q3-cohorts", example_board(), "blockr-board")

  versions <- storage_request(
    ctx$reqs,
    "record_versions",
    owner = "jane",
    key = "q3-cohorts"
  )$versions

  expect_length(versions, 2L)
  expect_identical(
    chr_xtr(storage_request(ctx$reqs, "list_records")$records, "key"),
    "q3-cohorts"
  )

  expect_storage_failure(
    storage_request(ctx$reqs, "read_version", owner = "jane",
                    key = "q3-cohorts", version = versions[[2L]]$version),
    "not_found",
    paste0(
      "The version ", versions[[2L]]$version, " of the pin q3-cohorts holds ",
      "no workflow that blockr.storage can open."
    )
  )

  reply <- storage_request(ctx$reqs, "read_version", owner = "jane",
                           key = "q3-cohorts")

  expect_identical(reply$version, versions[[1L]]$version)
  expect_identical(reply$board, api_args("create_record")$board)
})
