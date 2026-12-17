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

# The example of the operation's args, as the client takes them: the example
# of its body, or, for an operation whose body is a board, the examples of its
# query with the example board in `board`.
api_args <- function(operation) {

  post <- api_post(operation)
  body <- post[["requestBody"]][["content"]][["application/json"]][["example"]]
  params <- post[["parameters"]]

  if (is.null(params)) {
    return(body)
  }

  c(
    set_names(lst_xtr(params, "example"), chr_xtr(params, "name")),
    list(board = body)
  )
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

# The status of the failure of the code, under which the description gives
# that failure for each operation.
api_status <- function(code) {

  ref <- paste0("#/components/responses/", code)

  for (path in storage_api()[["paths"]]) {
    for (status in names(path[["post"]][["responses"]])) {
      if (identical(path[["post"]][["responses"]][[status]][["$ref"]], ref)) {
        return(as.integer(status))
      }
    }
  }

  stop("The description gives no operation the failure ", code, ".")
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

# The example board's name, which the client sends beside the board.
example_name <- function() {
  api_args("create_record")[["name"]]
}

# Sets the blockr options of blockr.storage as R options, with the pins
# backend `pins`, unsets their environment variables, and puts R on Posit
# Connect or off it, for the duration of the calling test.
local_storage_options <- function(backend = NULL, pins = NULL, tag = NULL,
                                  connect = FALSE, env = parent.frame()) {

  withr::local_options(
    blockr.storage_backend = backend,
    blockr.pins_backend = pins,
    blockr.storage_tag = tag,
    .local_envir = env
  )

  withr::local_envvar(
    BLOCKR_STORAGE_BACKEND = NA,
    BLOCKR_PINS_BACKEND = NA,
    BLOCKR_STORAGE_TAG = NA,
    POSIT_PRODUCT = if (connect) "CONNECT" else NA,
    RSTUDIO_PRODUCT = NA,
    .local_envir = env
  )
}

# Replaces the request backend on Connect, for the duration of the calling
# test, with one that gives the Connect tag that the plugin passes it, so that
# a test of the blockr options calls no Connect.
local_connect_backend_stub <- function(env = parent.frame()) {
  testthat::local_mocked_bindings(
    connect_backend = function(tag = NULL) list(backend = "connect", tag = tag),
    .env = env
  )
}

# A stand-in for the page's Shiny session, which keeps the function of each
# endpoint that a request registers on it, as Shiny's session does, and gives
# a URL of the shape that Shiny gives.
# On Connect, its `user` is the visitor who is signed in, which Shiny takes
# from the header `Shiny-Server-Credentials`, and the HTTP request that opened
# it carries the visitor's session token `token`.
fake_session <- function(user = NULL, token = NULL) {

  endpoints <- new.env(parent = emptyenv())

  list(
    endpoints = endpoints,
    registerDataObj = function(name, data, filterFunc) {
      endpoints[[name]] <- function(req) filterFunc(data, req)
      paste0("session/0123abcd/dataobj/", name, "?w=&nonce=1f2e3d")
    },
    user = user,
    request = list(HTTP_POSIT_CONNECT_USER_SESSION_TOKEN = token)
  )
}

# Sends the plugin's request backend inside the Shiny session `session`.
send_backend <- function(reqs, session = fake_session()) {
  shiny::withReactiveDomain(session, reqs[["backend"]]())
}

# The endpoint at which R serves the storage API on a pins folder board, of
# the folder `records` in a temporary directory.
# The user under whom R runs is `user`, the owner that the description's
# examples name.
# It gives the reply to the request backend in `backend`, the folder's path in
# `folder`, and the endpoint's function in `endpoint`.
local_endpoint <- function(user = "jane", env = parent.frame()) {

  folder <- file.path(withr::local_tempdir(.local_envir = env), "records")

  local_storage_options(pins = pins::board_folder(folder), env = env)
  testthat::local_mocked_bindings(run_user = function() user, .env = env)

  session <- fake_session()
  backend <- send_backend(plugin_requests(new_record_storage_plugin()), session)

  list(
    backend = backend,
    folder = folder,
    endpoint = session$endpoints[[endpoint_name()]]
  )
}

# Sends the operation to the endpoint as the client sends it: a POST of the
# args as JSON, or for an operation that carries a board, a POST of the
# board's text alone, with the other args in the URL's query (see
# `query_value()`).
# The query always holds Shiny's own args, `w` and `nonce`, as the URL of the
# endpoint does.
# It gives the response's status in `status`, its text in `text`, and its
# JSON in `json`, with each object as a list by name and each array as a list
# without names.
storage_call <- function(ctx, operation, ..., board = NULL, method = "POST",
                         type = "application/json", body = NULL) {

  args <- list(...)
  query <- "?w=&nonce=1f2e3d"

  if (operation %in% c("create_record", "add_version")) {

    if (length(args)) {
      query <- paste0(
        query,
        paste0(
          "&", names(args), "=",
          chr_ply(args, query_value),
          collapse = ""
        )
      )
    }

    body <- coal(body, board, "", fail_all = FALSE)

  } else if (is.null(body)) {

    if (!length(args)) {
      args <- set_names(list(), character())
    }

    body <- as.character(jsonlite::toJSON(args, auto_unbox = TRUE))
  }

  bytes <- charToRaw(enc2utf8(body))

  res <- ctx$endpoint(
    list(
      REQUEST_METHOD = method,
      PATH_INFO = paste0("/dataobj/", endpoint_name(), "/", operation),
      QUERY_STRING = query,
      CONTENT_TYPE = type,
      rook.input = list(read = function(...) bytes)
    )
  )

  text <- if (is.raw(res$content)) rawToChar(res$content) else res$content
  Encoding(text) <- "UTF-8"

  list(
    status = res$status,
    text = text,
    json = if (startsWith(res$content_type, "application/json")) {
      jsonlite::parse_json(text)
    }
  )
}

# The text `x` as a value of a URL's query: a space as `+`, and every other
# byte of its UTF-8 but letters, digits and `-._~` as `%` and the byte's hex.
# The client's URLSearchParams writes `~` as `%7E` and `*` as it is, and the
# endpoint decodes either form to the same text.
query_value <- function(x) {
  gsub(
    "%20",
    "+",
    utils::URLencode(enc2utf8(x), reserved = TRUE, repeated = TRUE),
    fixed = TRUE
  )
}

# The JSON of the reply to the operation, which has to come with the status
# 200.
storage_reply <- function(ctx, operation, ..., board = NULL) {
  res <- storage_call(ctx, operation, ..., board = board)
  testthat::expect_identical(res$status, 200L)
  res$json
}

# Creates the record of the description's example, sales-review, or another
# under the key `key`, and gives the reply of create_record.
create_example <- function(ctx, key = "sales-review",
                           board = example_board(), name = example_name()) {
  storage_reply(ctx, "create_record", key = key, name = name, board = board)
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

# Expects the response to be the failure of the code, with the status that
# the description gives it, in the shape of the description's example of that
# failure, and with the message `message` where given.
expect_storage_failure <- function(res, code, message = NULL) {

  testthat::expect_identical(res$status, api_status(code))
  expect_fits(res$json, api_failure(code))
  testthat::expect_identical(res$json[["error"]][["code"]], code)

  if (!is.null(message)) {
    testthat::expect_identical(res$json[["error"]][["message"]], message)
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

# The example board of the description under another name, so that two
# versions of a record hold two boards.
renamed_board <- function(name) {
  board <- api_args("create_record")[["board"]]
  board[["board"]][["name"]] <- name
  board_text(board)
}

# Adds a version to the record `key` of `owner`, by default the visitor's, with
# the example board under the name `name`, and gives the response as
# `storage_call()` gives it.
add_renamed <- function(ctx, name = "Sales review, second draft",
                        key = "sales-review", owner = ctx$owner) {
  storage_call(
    ctx,
    "add_version",
    owner = owner,
    key = key,
    name = name,
    board = renamed_board(name)
  )
}

# A function of a test's context that creates the record `key` with the
# example board, and adds a second version a second later if `second` is
# set, as a test's setup.
record_setup <- function(key = "sales-review", second = FALSE) {
  function(ctx) {

    create_example(ctx, key)

    if (second) {
      wait_next_second()
      testthat::expect_identical(add_renamed(ctx, key = key)$status, 200L)
    }
  }
}
