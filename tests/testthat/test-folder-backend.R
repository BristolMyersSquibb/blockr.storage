# Each operation of the folder backend against the examples of the storage
# API's description, sent to R's endpoint as the client sends it, on a pins
# folder in a temporary directory, owned by the user that the examples name,
# jane.

test_that("capabilities gives saving and versioning alone", {

  ctx <- local_endpoint()
  reply <- storage_reply(ctx, "capabilities")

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

  ctx <- local_endpoint()
  reply <- storage_reply(ctx, "user")

  expect_fits(reply, api_reply("user"))
  expect_identical(reply, list(owner = "jane", name = "jane"))

  testthat::local_mocked_bindings(run_user = function() Sys.info()[["user"]])

  expect_identical(storage_reply(ctx, "user")$owner, Sys.info()[["user"]])
})

test_that("create_record creates a record with the board as its version", {

  ctx <- local_endpoint()
  args <- api_args("create_record")

  reply <- storage_reply(
    ctx,
    "create_record",
    key = args$key,
    name = args$name,
    board = board_text(args$board)
  )

  expect_fits(reply, api_reply("create_record"))
  expect_identical(reply$owner, "jane")
  expect_identical(reply$key, "sales-review")
  expect_match(reply$version, "^[0-9]{8}T[0-9]{6}Z-[0-9a-f]{5}$")
  expect_match(reply$saved, "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:]{8}Z$")

  meta <- pins::pin_meta(pins::board_folder(ctx$folder), "sales-review")

  expect_identical(meta$tags, "blockr-board")
  expect_identical(meta$title, "Sales review")
  expect_identical(meta$file, "sales-review.json")
  expect_identical(meta$local$version, reply$version)
})

test_that("create_record refuses a key that any pin in the folder holds", {

  ctx <- local_endpoint()

  create_example(ctx)
  upload_pin(ctx$folder, "q3-cohorts", "{}", "other-data")

  for (key in c("sales-review", "q3-cohorts")) {
    expect_storage_failure(
      storage_call(ctx, "create_record", key = key, name = example_name(),
                   board = example_board()),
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

  ctx <- local_endpoint()

  expect_identical(storage_reply(ctx, "list_records"), list(records = list()))

  wait_next_second()
  first <- create_example(ctx)
  create_example(ctx, "q3-cohorts", name = "Q3 cohorts")
  wait_next_second()
  latest <- storage_reply(
    ctx,
    "add_version",
    owner = "jane",
    key = "sales-review",
    name = "Sales review, renamed",
    board = board_text(list(format = 1L))
  )

  reply <- storage_reply(ctx, "list_records")

  expect_fits(reply, api_reply("list_records"))
  expect_identical(
    reply$records,
    list(
      list(
        owner = "jane",
        key = "sales-review",
        name = "Sales review, renamed",
        saved = latest$saved,
        writable = TRUE
      ),
      list(
        owner = "jane",
        key = "q3-cohorts",
        name = "Q3 cohorts",
        saved = first$saved,
        writable = TRUE
      )
    )
  )
})

test_that("list_records gives each board's name as the client sent it", {

  ctx <- local_endpoint()

  # A name with each character that the query encodes: a space, which it
  # carries as +, and +, &, =, %, # and a letter beyond ASCII.
  create_example(ctx, "q3-cohorts", name = "Q3 & Q4 = 50% + #1 \u00fc")

  # Names that YAML, in which pins writes a pin's title, would read as a
  # number, a logical, a null, a map or more than one line, were they not
  # quoted.
  yaml <- c("123", "1e5", "yes", "TRUE", "null", "~", "", "a: b", "x\ny")

  for (i in seq_along(yaml)) {
    create_example(ctx, paste0("record-", i), name = yaml[i])
  }

  listed <- storage_reply(ctx, "list_records")$records

  expect_setequal(
    chr_xtr(listed, "name"),
    c("Q3 & Q4 = 50% + #1 \u00fc", yaml)
  )
})

test_that("a listing reads again only the pins whose folder changed", {

  ctx <- local_endpoint()
  keys <- c("ae-listing", "q3-cohorts", "sales-review")

  for (key in keys) {
    create_example(ctx, key)
  }

  upload_pin(ctx$folder, "vitals", "{}", "other-data")

  read <- character()
  read_save <- latest_save

  testthat::local_mocked_bindings(
    latest_save = function(key, board) {
      read <<- c(read, key)
      read_save(key, board)
    }
  )

  # The keys of the records that a listing gives, and the pins that it read.
  listing <- function() {
    read <<- character()
    records <- storage_reply(ctx, "list_records")$records
    list(records = sort(chr_xtr(records, "key")), read = sort(read))
  }

  # R keeps what a listing read about a pin only if the mtime of the pin's
  # folder is four seconds or more before the listing began.
  age <- function(keys) {
    Sys.setFileTime(file.path(ctx$folder, keys), Sys.time() - 10)
  }

  age(c(keys, "vitals"))

  expect_identical(listing(), list(records = keys, read = c(keys, "vitals")))
  expect_identical(listing(), list(records = keys, read = character()))

  storage_reply(
    ctx,
    "add_version",
    owner = "jane",
    key = "q3-cohorts",
    name = "Q3 cohorts, second draft",
    board = renamed_board("Q3 cohorts, second draft")
  )
  age("q3-cohorts")

  expect_identical(listing(), list(records = keys, read = "q3-cohorts"))
  expect_identical(listing(), list(records = keys, read = character()))

  storage_reply(ctx, "delete_record", owner = "jane", key = "ae-listing")

  expect_identical(listing(), list(records = keys[-1L], read = character()))
})

test_that("a listing keeps nothing about a pin whose folder just changed", {

  ctx <- local_endpoint()

  create_example(ctx)
  wait_next_second()
  latest <- storage_reply(
    ctx,
    "add_version",
    owner = "jane",
    key = "sales-review",
    name = "Sales review, second draft",
    board = renamed_board("Sales review, second draft")
  )

  # The moment in the other process's save before pins has written the
  # metadata of the version: its folder holds no data.txt yet.
  # On a disk that keeps mtimes to two seconds, the mtime of the pin's folder
  # can be up to two seconds before the change that set it.
  meta <- file.path(ctx$folder, "sales-review", latest$version, "data.txt")
  file.rename(meta, paste0(meta, ".later"))
  Sys.setFileTime(file.path(ctx$folder, "sales-review"), Sys.time() - 2)

  expect_identical(storage_reply(ctx, "list_records"), list(records = list()))

  file.rename(paste0(meta, ".later"), meta)

  expect_identical(
    storage_reply(ctx, "list_records")$records,
    list(
      list(
        owner = "jane",
        key = "sales-review",
        name = "Sales review, second draft",
        saved = latest$saved,
        writable = TRUE
      )
    )
  )
})

test_that("a listing fails while pins cannot read a pin, and keeps nothing", {

  ctx <- local_endpoint()
  keys <- c("q3-cohorts", "sales-review")

  create_example(ctx)
  create_example(ctx, "q3-cohorts", name = "Q3 cohorts")
  Sys.setFileTime(file.path(ctx$folder, keys), Sys.time() - 10)
  storage_reply(ctx, "list_records")

  latest <- storage_reply(
    ctx,
    "add_version",
    owner = "jane",
    key = "sales-review",
    name = "Sales review, second draft",
    board = renamed_board("Sales review, second draft")
  )

  # This version of pins refuses to read metadata that a later version of
  # pins may write.
  meta <- file.path(ctx$folder, "sales-review", latest$version, "data.txt")
  written <- readLines(meta)
  writeLines("api_version: 2", meta)
  Sys.setFileTime(file.path(ctx$folder, "sales-review"), Sys.time() - 10)

  utils::capture.output(
    res <- storage_call(ctx, "list_records"),
    type = "message"
  )

  expect_identical(res$status, 500L)
  expect_match(
    res$text,
    paste0(
      "The pins package failed to read the metadata of the version ",
      latest$version, " of the pin sales-review: Metadata requires pins 2.0.0"
    ),
    fixed = TRUE
  )

  writeLines(written, meta)

  expect_setequal(
    chr_xtr(storage_reply(ctx, "list_records")$records, "name"),
    c("Q3 cohorts", "Sales review, second draft")
  )
})

test_that("each operation on a record that pins cannot read fails", {

  ctx <- local_endpoint()
  created <- create_example(ctx)

  meta <- file.path(ctx$folder, "sales-review", created$version, "data.txt")
  writeLines("api_version: 2", meta)

  calls <- list(
    list("record_versions", owner = "jane", key = "sales-review"),
    list("read_version", owner = "jane", key = "sales-review"),
    list("add_version", owner = "jane", key = "sales-review",
         name = example_name(), board = example_board()),
    list("delete_version", owner = "jane", key = "sales-review",
         version = created$version),
    list("delete_record", owner = "jane", key = "sales-review")
  )

  for (call in calls) {

    utils::capture.output(
      res <- do.call(storage_call, c(list(ctx), call)),
      type = "message"
    )

    expect_identical(res$status, 500L)
    expect_match(
      res$text,
      "of the pin sales-review: Metadata requires pins 2.0.0",
      fixed = TRUE
    )
  }

  expect_identical(
    pins::pin_versions(pins::board_folder(ctx$folder), "sales-review")$version,
    created$version
  )
})

test_that("after any changes, a listing does what a first listing does", {

  ctx <- local_endpoint()
  board <- pins::board_folder(ctx$folder)
  keys <- c("q3-cohorts", "sales-review", "vitals")
  names_used <- 0L

  # A name that no save gave before, so that the name of a record in a
  # listing shows which save the listing read.
  unused_name <- function() {
    names_used <<- names_used + 1L
    paste("Board", names_used)
  }

  # For each pin, the path of the metadata that the change `unreadable` made
  # unreadable last, and the text that pins wrote into it.
  unreadable <- list()

  # The changes to the pin `key` from which the test draws:
  # - A save or a deletion through the storage API.
  # - A version that another package uploads with the record tag or without
  #   it.
  # - A version with the record tag whose metadata pins cannot read, until the
  #   change `readable` writes back the text that pins wrote.
  # - An mtime of the pin's folder from two to sixty seconds back.
  changes <- list(
    create = function(key) {
      name <- unused_name()
      storage_call(ctx, "create_record", key = key, name = name,
                   board = renamed_board(name))
    },
    add = function(key) {
      name <- unused_name()
      storage_call(ctx, "add_version", owner = "jane", key = key,
                   name = name, board = renamed_board(name))
    },
    delete_version = function(key) {
      versions <- storage_call(ctx, "record_versions", owner = "jane",
                               key = key)$json$versions
      if (length(versions) > 1L) {
        storage_call(ctx, "delete_version", owner = "jane", key = key,
                     version = sample(chr_xtr(versions[-1L], "version"), 1L))
      }
    },
    delete = function(key) {
      storage_call(ctx, "delete_record", owner = "jane", key = key)
    },
    upload = function(key) {
      upload_pin(ctx$folder, key, renamed_board(unused_name()),
                 sample(c(record_tag(), "other-data"), 1L))
    },
    unreadable = function(key) {
      upload_pin(ctx$folder, key, renamed_board(unused_name()), record_tag())
      version <- latest_first(board, key)$version[1L]
      meta <- file.path(ctx$folder, key, version, "data.txt")
      unreadable[[key]] <<- list(path = meta, text = readLines(meta))
      writeLines("api_version: 2", meta)
    },
    readable = function(key) {
      meta <- unreadable[[key]]
      if (not_null(meta) && file.exists(meta$path)) {
        writeLines(meta$text, meta$path)
      }
    },
    age = function(key) {
      path <- file.path(ctx$folder, key)
      if (dir.exists(path)) {
        Sys.setFileTime(path, Sys.time() - stats::runif(1L, 2, 60))
      }
    }
  )

  read <- 0L
  read_save <- latest_save

  testthat::local_mocked_bindings(
    latest_save = function(key, board) {
      read <<- read + 1L
      read_save(key, board)
    }
  )

  # The reply of a listing, or the message of the error with which it failed.
  listing <- function(listed) {
    tryCatch(
      list(reply = folder_list_records(board, listed)),
      error = function(e) list(error = conditionMessage(e))
    )
  }

  withr::local_seed(30L)

  listed <- new.env(parent = emptyenv())
  reused <- 0L
  failed <- 0L

  for (step in seq_len(40L)) {

    # R logs the error of an operation on a pin that pins cannot read.
    utils::capture.output(
      invisible(changes[[sample(names(changes), 1L)]](sample(keys, 1L))),
      type = "message"
    )

    read <- 0L
    got <- listing(listed)

    if (is.null(got$error)) {
      reused <- reused + length(pins::pin_list(board)) - read
    } else {
      failed <- failed + 1L
    }

    expect_identical(got, listing(new.env(parent = emptyenv())))
    expect_true(all(names(listed$pins) %in% pins::pin_list(board)))
  }

  expect_gt(reused, 0L)
  expect_gt(failed, 0L)
})

test_that("record_versions gives every version, the latest first", {

  ctx <- local_endpoint()

  wait_next_second()
  first <- create_example(ctx)
  wait_next_second()
  latest <- storage_reply(
    ctx,
    "add_version",
    owner = "jane",
    key = "sales-review",
    name = example_name(),
    board = board_text(list(format = 1L))
  )

  reply <- storage_reply(
    ctx,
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

  ctx <- local_endpoint()

  wait_next_second()
  first <- create_example(ctx)
  second <- storage_reply(
    ctx,
    "add_version",
    owner = "jane",
    key = "sales-review",
    name = example_name(),
    board = board_text(list(format = 1L))
  )

  skip_if(first$saved != second$saved, "The two saves took two seconds.")

  versions <- function() {
    chr_xtr(
      storage_reply(
        ctx,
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

test_that("R stores the board's text as it came, and gives it back", {

  ctx <- local_endpoint()

  board <- paste0(
    "{\n  \"format\": 1,\n  \"b\": \"\\u00fcber \\\"q\\\"\",\n",
    "  \"a\": {},\n  \"c\": [1],\n  \"d\": [[], {}],\n  \"e\": [1, 2.5],\n",
    "  \"f\": null,\n  \"g\": 0.1\n}\n"
  )

  wait_next_second()
  first <- create_example(ctx, board = board)
  wait_next_second()
  latest <- storage_reply(
    ctx,
    "add_version",
    owner = "jane",
    key = "sales-review",
    name = example_name(),
    board = example_board()
  )

  stored <- pins::pin_download(
    pins::board_folder(ctx$folder),
    "sales-review",
    first$version
  )

  expect_identical(readBin(stored, "raw", file.size(stored)), charToRaw(board))

  res <- storage_call(
    ctx,
    "read_version",
    owner = "jane",
    key = "sales-review",
    version = first$version
  )

  expect_identical(res$status, 200L)
  expect_identical(
    res$text,
    paste0(
      "{\"version\":\"", first$version, "\",\"saved\":\"", first$saved,
      "\",\"board\":", board, "}"
    )
  )
  expect_identical(res$json$board, jsonlite::parse_json(board))
  expect_identical(
    names(res$json$board),
    c("format", "b", "a", "c", "d", "e", "f", "g")
  )

  reply <- storage_reply(ctx, "read_version", owner = "jane",
                         key = "sales-review")

  expect_fits(reply, api_reply("read_version"))
  expect_identical(reply$version, latest$version)
  expect_identical(reply$saved, latest$saved)
  expect_identical(reply$board, api_args("create_record")$board)
})

test_that("read_version refuses a version that the record lacks", {

  ctx <- local_endpoint()
  create_example(ctx)

  args <- api_args("read_version")

  expect_storage_failure(
    storage_call(
      ctx,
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

  ctx <- local_endpoint()

  suggest <- function(name) {
    reply <- storage_reply(ctx, "suggest_key", name = name)
    expect_fits(reply, api_reply("suggest_key"))
    reply$key
  }

  expect_identical(suggest(api_args("suggest_key")$name), "sales-review")

  create_example(ctx)
  expect_identical(suggest("Sales review"), "sales-review-2")

  create_example(ctx, "sales-review-2")
  expect_identical(suggest("Sales review"), "sales-review-3")

  upload_pin(ctx$folder, "q3-cohorts", "{}", "other-data")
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

  ctx <- local_endpoint()

  wait_next_second()
  first <- create_example(ctx)
  wait_next_second()

  args <- api_args("add_version")
  reply <- storage_reply(
    ctx,
    "add_version",
    owner = args$owner,
    key = args$key,
    name = args$name,
    board = board_text(args$board)
  )

  expect_fits(reply, api_reply("add_version"))
  expect_false(identical(reply$version, first$version))

  versions <- storage_reply(
    ctx,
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

  ctx <- local_endpoint()

  wait_next_second()
  first <- create_example(ctx)
  again <- storage_reply(
    ctx,
    "add_version",
    owner = "jane",
    key = "sales-review",
    name = example_name(),
    board = example_board()
  )

  skip_if(first$saved != again$saved, "The two saves took two seconds.")

  expect_identical(again, first[c("version", "saved")])
  expect_length(
    storage_reply(
      ctx,
      "record_versions",
      owner = "jane",
      key = "sales-review"
    )$versions,
    1L
  )
})

test_that("delete_version deletes a version, but for the latest", {

  ctx <- local_endpoint()

  wait_next_second()
  first <- create_example(ctx)
  wait_next_second()
  latest <- storage_reply(
    ctx,
    "add_version",
    owner = "jane",
    key = "sales-review",
    name = example_name(),
    board = board_text(list(format = 1L))
  )

  expect_storage_failure(
    storage_call(
      ctx,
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

  reply <- storage_reply(
    ctx,
    "delete_version",
    owner = "jane",
    key = "sales-review",
    version = first$version
  )

  expect_fits(reply, api_reply("delete_version"))
  expect_identical(reply, set_names(list(), character()))

  expect_storage_failure(
    storage_call(
      ctx,
      "delete_version",
      owner = "jane",
      key = "sales-review",
      version = first$version
    ),
    "not_found"
  )

  versions <- storage_reply(
    ctx,
    "record_versions",
    owner = "jane",
    key = "sales-review"
  )$versions

  expect_identical(chr_xtr(versions, "version"), latest$version)
})

test_that("delete_record deletes the record with every version", {

  ctx <- local_endpoint()
  create_example(ctx)

  args <- api_args("delete_record")
  reply <- storage_reply(ctx, "delete_record", owner = args$owner,
                         key = args$key)

  expect_fits(reply, api_reply("delete_record"))
  expect_identical(reply, set_names(list(), character()))
  expect_false(dir.exists(file.path(ctx$folder, "sales-review")))
  expect_identical(storage_reply(ctx, "list_records"), list(records = list()))

  expect_storage_failure(
    storage_call(ctx, "delete_record", owner = "jane", key = "sales-review"),
    "not_found",
    "The workflow sales-review of jane does not exist."
  )
})

test_that("the operations of sharing fail with unsupported", {

  ctx <- local_endpoint()
  sharing <- c(
    "access", "set_access", "share", "unshare", "find_users", "find_groups"
  )

  for (operation in sharing) {
    expect_storage_failure(
      do.call(storage_call, c(list(ctx, operation), api_args(operation))),
      "unsupported",
      "A pins folder shares no workflow."
    )
  }
})

test_that("each operation gives each failure as the description gives it", {

  ctx <- local_endpoint()
  create_example(ctx)

  failing <- list(
    record_versions = list(not_found = list(owner = "omar", key = "x")),
    read_version = list(not_found = list(owner = "jane", key = "x")),
    create_record = list(
      key_taken = list(key = "sales-review", name = example_name(),
                       board = example_board()),
      invalid_key = list(key = "..", name = example_name(),
                         board = example_board()),
      invalid = list(key = "x")
    ),
    add_version = list(
      not_found = list(owner = "jane", key = "x", name = example_name(),
                       board = example_board())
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
          storage_call,
          c(list(ctx, operation), failing[[operation]][[code]])
        ),
        code
      )
    }
  }
})

test_that("an operation whose args do not fit it fails with invalid", {

  ctx <- local_endpoint()

  cases <- list(
    list(
      storage_call(ctx, "record_versions", owner = "jane"),
      "The args of record_versions lack the key."
    ),
    list(
      storage_call(ctx, "read_version", owner = "jane", key = "a",
                   version = 1),
      "The version in the args of read_version is no string."
    ),
    list(
      storage_call(ctx, "record_versions", owner = list("jane"), key = "a"),
      "The owner in the args of record_versions is no string."
    ),
    list(
      storage_call(ctx, "suggest_key"),
      "The args of suggest_key lack the name."
    ),
    list(
      storage_call(ctx, "list_records", owner = "jane"),
      "The operation list_records takes no arg owner."
    ),
    list(
      storage_call(ctx, "add_version", owner = "jane", key = "a", name = "A"),
      "The args of add_version lack the board."
    ),
    list(
      storage_call(ctx, "add_version", owner = "jane", key = "a",
                   board = example_board()),
      "The args of add_version lack the name."
    ),
    list(
      storage_call(ctx, "create_record", key = "a", board = example_board()),
      "The args of create_record lack the name."
    ),
    list(
      storage_call(ctx, "create_record", key = "a", tag = "b",
                   board = example_board()),
      "The operation create_record takes no arg tag."
    ),
    list(
      storage_call(ctx, "create_record", board = example_board()),
      "The args of create_record lack the key."
    ),
    list(
      storage_call(ctx, "list_records", body = "[]"),
      "The args of list_records are no JSON object."
    ),
    list(
      storage_call(ctx, "list_records", body = "{"),
      "The args of list_records are no JSON object."
    ),
    list(
      storage_call(ctx, "list_records", method = "GET"),
      "The operation list_records goes to R as a POST."
    ),
    list(
      storage_call(ctx, "list_records", type = "text/plain"),
      paste0(
        "The args of list_records come as JSON, with the Content-Type ",
        "application/json."
      )
    ),
    list(
      storage_call(ctx, "list_all"),
      "The storage API has no operation list_all."
    )
  )

  for (case in cases) {
    expect_storage_failure(case[[1L]], "invalid", case[[2L]])
  }

  expect_identical(
    storage_call(
      ctx,
      "list_records",
      type = "application/json; charset=utf-8"
    )$status,
    200L
  )
})

test_that("R answers a fault of its own with the status 500", {

  ctx <- local_endpoint()

  testthat::local_mocked_bindings(
    folder_list_records = function(board, listed) stop("The folder is gone.")
  )

  logged <- utils::capture.output(
    res <- storage_call(ctx, "list_records"),
    type = "message"
  )

  expect_match(logged, "The folder is gone.", fixed = TRUE, all = FALSE)
  expect_identical(res$status, 500L)
  expect_identical(res$text, "The folder is gone.")
  expect_null(res$json)
})

test_that("R refuses a key or a version that leads pins out of its folder", {

  ctx <- local_endpoint()
  root <- dirname(ctx$folder)

  create_example(ctx)

  # What pins would delete for the key or the version "..": the folders beside
  # the board's folder, and the folder of every record in it.
  dir.create(file.path(root, "beside"))
  writeLines("kept", file.path(root, "beside", "kept.txt"))

  keys <- c("", ".", "..", "a/b", "a\\b", "../beside", "..\\beside")

  for (key in keys) {

    expect_storage_failure(
      storage_call(ctx, "create_record", key = key, name = example_name(),
                   board = example_board()),
      "invalid_key",
      paste0(
        "A key is not empty, is neither . nor .., and holds no slash or ",
        "backslash."
      )
    )

    for (operation in c("record_versions", "read_version", "delete_record")) {
      expect_storage_failure(
        storage_call(ctx, operation, owner = "jane", key = key),
        "not_found"
      )
    }

    expect_storage_failure(
      storage_call(ctx, "add_version", owner = "jane", key = key,
                   name = example_name(), board = example_board()),
      "not_found"
    )
    expect_storage_failure(
      storage_call(ctx, "delete_version", owner = "jane", key = key,
                   version = "x"),
      "not_found"
    )
  }

  for (version in c("", ".", "..", "a/b", "a\\b", "../..")) {
    for (operation in c("read_version", "delete_version")) {
      expect_storage_failure(
        storage_call(ctx, operation, owner = "jane", key = "sales-review",
                     version = version),
        "not_found"
      )
    }
  }

  expect_identical(readLines(file.path(root, "beside", "kept.txt")), "kept")
  expect_identical(
    chr_xtr(storage_reply(ctx, "list_records")$records, "key"),
    "sales-review"
  )
})

test_that("R refuses the records of another owner with not_found", {

  ctx <- local_endpoint()
  create_example(ctx)

  expect_storage_failure(
    storage_call(ctx, "read_version", owner = "omar", key = "sales-review"),
    "not_found",
    "The workflow sales-review of omar does not exist."
  )
  expect_storage_failure(
    storage_call(ctx, "delete_record", owner = "omar", key = "sales-review"),
    "not_found"
  )
  expect_true(dir.exists(file.path(ctx$folder, "sales-review")))
})

test_that("a pin without the record tag is no record", {

  ctx <- local_endpoint()
  upload_pin(ctx$folder, "q3-cohorts", "{\"version\": 1}", "other-data")

  said <- "The pin q3-cohorts holds no workflow that blockr.storage can open."

  expect_identical(storage_reply(ctx, "list_records"), list(records = list()))

  for (operation in c("record_versions", "read_version", "delete_record")) {
    expect_storage_failure(
      storage_call(ctx, operation, owner = "jane", key = "q3-cohorts"),
      "not_found",
      said
    )
  }

  expect_storage_failure(
    storage_call(ctx, "add_version", owner = "jane", key = "q3-cohorts",
                 name = example_name(), board = example_board()),
    "not_found",
    said
  )

  expect_identical(
    nrow(pins::pin_versions(pins::board_folder(ctx$folder), "q3-cohorts")),
    1L
  )
})

test_that("read_version refuses an earlier version that lacks the record tag", {

  ctx <- local_endpoint()

  wait_next_second()
  upload_pin(ctx$folder, "sales-review", "{\"blocks\": {}}", "blockr-session")
  wait_next_second()
  upload_pin(ctx$folder, "sales-review", example_board(), "blockr-board")

  versions <- storage_reply(ctx, "record_versions", owner = "jane",
                            key = "sales-review")$versions
  latest <- versions[[1L]]$version
  today <- versions[[2L]]$version

  expect_storage_failure(
    storage_call(ctx, "read_version", owner = "jane", key = "sales-review",
                 version = today),
    "not_found",
    paste0(
      "The version ", today, " of the pin sales-review holds no workflow ",
      "that blockr.storage can open."
    )
  )

  replies <- list(
    storage_reply(ctx, "read_version", owner = "jane", key = "sales-review"),
    storage_reply(ctx, "read_version", owner = "jane", key = "sales-review",
                  version = latest)
  )

  for (reply in replies) {
    expect_identical(reply$version, latest)
    expect_identical(reply$board, jsonlite::parse_json(example_board()))
  }
})
