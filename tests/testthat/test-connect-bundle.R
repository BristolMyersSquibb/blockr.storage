# Writes the bundle of the record `key` with the board's text `text`, a raw
# vector, of the board named `name`, and gives its path, the folder that it
# unpacks into, and the text.
local_bundle <- function(text, key = "sales.review", name = "Sales review",
                         env = parent.frame()) {

  dir <- withr::local_tempdir(.local_envir = env)
  path <- file.path(dir, "bundle.tar.gz")

  write_bundle(path, key, name, text)

  out <- file.path(dir, "bundle")
  utils::untar(path, exdir = out, tar = "internal")

  list(path = path, dir = out, text = text)
}

test_that("write_bundle writes the files of a pin's version", {

  bundle <- local_bundle(charToRaw(example_board()))

  expect_identical(
    utils::untar(bundle$path, list = TRUE, tar = "internal"),
    c("sales.review.json", "data.txt", "index.html", "manifest.json")
  )

  board <- file.path(bundle$dir, "sales.review.json")

  expect_identical(readBin(board, "raw", 1e6), bundle$text)

  meta <- yaml::read_yaml(file.path(bundle$dir, "data.txt"))

  expect_identical(meta$file, "sales.review.json")
  expect_identical(meta$file_size, length(bundle$text))
  expect_identical(
    meta$pin_hash,
    digest::digest(file = board, algo = "xxhash64")
  )
  expect_identical(meta$type, "file")
  expect_identical(meta$title, "Sales review")
  expect_identical(meta$tags, "blockr-board")
  expect_identical(meta$api_version, 1L)
  expect_match(meta$created, "^[0-9]{8}T[0-9]{6}Z$")

  manifest <- jsonlite::read_json(file.path(bundle$dir, "manifest.json"))

  expect_identical(
    manifest$metadata,
    list(
      appmode = "static",
      primary_html = "index.html",
      content_category = "pin"
    )
  )
  expect_identical(
    unlist(manifest$files),
    c("sales.review.json", "data.txt", "index.html", "manifest.json")
  )

  expect_match(
    paste(readLines(file.path(bundle$dir, "index.html")), collapse = "\n"),
    "<a href=\"sales.review.json\">sales.review.json</a>",
    fixed = TRUE
  )
})

test_that("pins reads the version that write_bundle writes", {

  bundle <- local_bundle(charToRaw(example_board()))
  meta <- yaml::read_yaml(file.path(bundle$dir, "data.txt"))

  folder <- withr::local_tempdir()
  version <- file.path(
    folder,
    "sales.review",
    paste0(meta$created, "-", substr(meta$pin_hash, 1L, 5L))
  )

  dir.create(version, recursive = TRUE)
  file.copy(list.files(bundle$dir, full.names = TRUE), version)

  board <- pins::board_folder(folder)

  expect_identical(pins::pin_meta(board, "sales.review")$title, "Sales review")
  expect_identical(pins::pin_meta(board, "sales.review")$tags, "blockr-board")
  expect_identical(
    readBin(pins::pin_download(board, "sales.review"), "raw", 1e6),
    bundle$text
  )
})

test_that("write_bundle writes any board's name as a title that reads back", {

  names <- c("123", "1e5", "yes", "TRUE", "null", "~", "", "a: b", "x\ny")

  for (name in names) {
    bundle <- local_bundle(charToRaw(example_board()), name = name)
    meta <- yaml::read_yaml(file.path(bundle$dir, "data.txt"))
    expect_identical(meta$title, name)
  }
})

test_that("holds_board takes the metadata of a record alone", {

  meta <- read_pin_metadata(
    paste(
      "file: sales-review.json",
      "tags:",
      "- blockr-board",
      "created: 20261204T143207Z",
      sep = "\n"
    )
  )

  expect_true(holds_board(meta))
  expect_identical(
    time_text(pin_created(meta)),
    "2026-12-04T14:32:07Z"
  )

  others <- list(
    utils::modifyList(meta, list(tags = "blockr-session")),
    utils::modifyList(meta, list(tags = NULL)),
    utils::modifyList(meta, list(file = "../sales-review.json")),
    utils::modifyList(meta, list(file = c("a.json", "b.json"))),
    utils::modifyList(meta, list(created = "yesterday")),
    list()
  )

  for (other in others) {
    expect_false(holds_board(other))
  }
})

test_that("read_pin_metadata gives NULL for text that holds no metadata", {
  expect_null(read_pin_metadata(": : :"))
  expect_null(read_pin_metadata("- file\n- tags"))
  expect_null(read_pin_metadata("404 page not found"))
})
