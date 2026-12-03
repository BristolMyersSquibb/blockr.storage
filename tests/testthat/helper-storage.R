# The description of the storage API, inst/storage-api.json, with each JSON
# object as a list by name and each array as a list without names.
storage_api <- function() {
  jsonlite::read_json(
    system.file("storage-api.json", package = "blockr.storage"),
    simplifyVector = FALSE
  )
}

# The names of the operations of the storage API, in the order of its
# description.
api_operations <- function() {
  sub("^/", "", names(storage_api()[["paths"]]))
}

api_post <- function(operation) {
  storage_api()[["paths"]][[paste0("/", operation)]][["post"]]
}

# The example of the operation's args.
api_args <- function(operation) {
  api_post(operation)[["requestBody"]][["content"]][["application/json"]][[
    "example"
  ]]
}

# The example of the operation's reply.
api_reply <- function(operation) {
  api_post(operation)[["responses"]][["200"]][["content"]][[
    "application/json"
  ]][["example"]]
}

# The example of the failure of the code.
api_failure <- function(code) {
  storage_api()[["components"]][["responses"]][[code]][["content"]][[
    "application/json"
  ]][["example"]]
}

# The codes of the failures that the description gives the operation.
api_failure_codes <- function(operation) {
  refs <- chr_xtr(api_post(operation)[["responses"]][-1L], "$ref")
  sub("^#/components/responses/", "", refs)
}

# The text of a board, as the client sends it, which core.store.save() writes
# indented by two spaces and ending in a newline.
board_text <- function(board) {
  paste0(jsonlite::toJSON(board, auto_unbox = TRUE, pretty = TRUE), "\n")
}

# The example board of the description, as its text.
example_board <- function() {
  board_text(api_args("create_record")[["board"]])
}

# Creates the record of the description's example, sales-review, or another
# under the key `key`, and gives the reply of create_record.
create_example <- function(reqs, key = "sales-review",
                           board = example_board()) {
  storage_request(reqs, "create_record", key = key, board = board)
}

# Sets the blockr options of blockr.storage as R options, unsets their
# environment variables, and puts R on Posit Connect or off it, for the
# duration of the calling test.
local_storage_options <- function(backend = NULL, folder = NULL, tag = NULL,
                                  connect = FALSE, env = parent.frame()) {

  withr::local_options(
    blockr.storage_backend = backend,
    blockr.storage_folder = folder,
    blockr.storage_tag = tag,
    .local_envir = env
  )

  withr::local_envvar(
    BLOCKR_STORAGE_BACKEND = NA,
    BLOCKR_STORAGE_FOLDER = NA,
    BLOCKR_STORAGE_TAG = NA,
    POSIT_PRODUCT = if (connect) "CONNECT" else NA,
    RSTUDIO_PRODUCT = NA,
    .local_envir = env
  )
}

# The plugin's requests on a pins folder, `records` in a temporary directory,
# which the requests create once one needs it, with the user under whom R runs
# as `user`, the owner that the description's examples name.
# It gives the requests in `reqs` and the folder's path in `folder`.
local_folder_requests <- function(user = "jane", env = parent.frame()) {

  folder <- file.path(withr::local_tempdir(.local_envir = env), "records")

  local_storage_options(folder = folder, env = env)
  testthat::local_mocked_bindings(run_user = function() user, .env = env)

  list(reqs = plugin_requests(new_record_storage_plugin()), folder = folder)
}

# Runs the plugin's request `op` as core runs it: with the args by name, and
# with the board's text, where there is one, in `file`, as core passes the
# request's body.
# It gives what the request's function returns.
# The request is `op` rather than `name`, which is an arg of `suggest_key`.
run_request <- function(reqs, op, ..., board = NULL) {

  args <- list(...)

  if (!is.null(board)) {
    path <- tempfile(fileext = ".json")
    on.exit(unlink(path))
    writeBin(charToRaw(board), path)
    args[["file"]] <- list(
      datapath = path,
      name = "board.json",
      type = "application/json",
      size = file.size(path)
    )
  }

  do.call(reqs[[op]], args)
}

# The text of the JSON that a request's function returns, as JSON text or in
# a reply's body.
reply_text <- function(x) {

  if (inherits(x, "reply_body")) {
    x <- rawToChar(x[["content"]])
    Encoding(x) <- "UTF-8"
    return(x)
  }

  testthat::expect_s3_class(x, "json")

  unclass(x)
}

# Runs the request as `run_request()` does, and reads its reply as the client
# does, as JSON, here with each object as a list by name and each array as a
# list without names.
storage_request <- function(reqs, op, ..., board = NULL) {
  jsonlite::parse_json(reply_text(run_request(reqs, op, ..., board = board)))
}

# The shape of a JSON value: each member of an object with its shape, by
# name, the shape of the first element of an array, and the type of a scalar.
json_shape <- function(x) {

  if (is.list(x) && !is.null(names(x))) {
    return(lapply(x[order(names(x))], json_shape))
  }

  if (is.list(x)) {
    return(lapply(utils::head(x, 1L), json_shape))
  }

  typeof(x)
}

# Expects the reply to have the shape of the description's example: the same
# members, each of the same JSON type.
expect_fits <- function(reply, example) {
  testthat::expect_identical(json_shape(reply), json_shape(example))
}

# Expects the reply to be the failure of the code, in the shape of the
# description's example of that failure, with the message `message` where
# given.
expect_storage_failure <- function(reply, code, message = NULL) {

  expect_fits(reply, api_failure(code))
  testthat::expect_identical(reply[["error"]][["code"]], code)

  if (!is.null(message)) {
    testthat::expect_identical(reply[["error"]][["message"]], message)
  }
}

# Waits until a new second starts, so that what follows runs in a second of
# its own, as pins names versions by the second.
wait_next_second <- function() {
  Sys.sleep(1.05 - as.numeric(Sys.time()) %% 1)
}

# Uploads the text to the pin `key` in the folder with pins, as another
# package would, with the pin tag `tag`.
upload_pin <- function(folder, key, text, tag) {

  withr::local_options(pins.quiet = TRUE)

  path <- file.path(withr::local_tempdir(), paste0(key, ".json"))
  writeLines(text, path)

  pins::pin_upload(
    pins::board_folder(folder),
    path,
    key,
    tags = tag,
    versioned = TRUE
  )
}
