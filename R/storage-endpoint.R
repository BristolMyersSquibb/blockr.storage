# The endpoint at which R serves the storage API over HTTP, as a service
# serves it, after the section A deployment's own service of The storage API
# (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1).
# The plugin's request `backend` registers the endpoint on the page's Shiny
# session, with `session$registerDataObj()`, and replies with its URL.
# The client then sends each operation to that URL, as it sends it to a
# service:
# 1. The client POSTs the operation's args as JSON to the URL, with the
#    operation's name appended to its path. An operation that carries a
#    board, `create_record` or `add_version`, sends the board alone as the
#    body instead, and its other args in the URL's query.
# 2. Shiny hands the endpoint's function the whole HTTP request, inside the
#    session.
# 3. R runs the operation, and replies with the status 200 and the reply, or
#    with the status of a failure's code and the failure, as
#    `{ "error": { "code", "message" } }`.

# The name of the endpoint among those of the session, which is none of the
# names of core's own endpoints.
endpoint_name <- function() {
  "blockr-storage"
}

# Registers the endpoint of `operations`, a list of functions by the names of
# the operations, on the Shiny session in which the request runs, and gives
# its URL, relative to the page.
# Registering it again replaces the endpoint of the session.
register_endpoint <- function(operations) {
  request_session()$registerDataObj(
    endpoint_name(),
    operations,
    serve_operation
  )
}

# The Shiny session in which the request `backend` runs, which core gives the
# plugin's requests.
request_session <- function() {

  session <- get_session()

  if (is.null(session)) {
    blockr_abort(
      "R serves the storage API at an endpoint of the page's Shiny session, ",
      "while the request backend runs outside a Shiny session.",
      class = "storage_session_missing"
    )
  }

  session
}

# Answers the HTTP request `req` with the operation that its path names, as
# the response that Shiny sends.
# An error other than a failure of the storage API is a fault of R.
# R logs it, and answers with the status 500 and the error's message as text,
# rather than as a failure, since that message may name internal paths.
# The client then fails with the code `failed` and a message of its own.
serve_operation <- function(operations, req) {
  tryCatch(
    {
      operation <- operation_name(req, names(operations))
      args <- request_args(req, operation)
      json_response(200L, operations[[operation]](args))
    },
    storage_failure = function(cnd) {
      json_response(
        failure_status(cnd$code),
        json_text(
          list(error = list(code = cnd$code, message = conditionMessage(cnd)))
        )
      )
    },
    error = function(e) {
      log_error(
        "blockr.storage failed to serve an operation: ",
        conditionMessage(e),
        use_glue = FALSE
      )
      shiny::httpResponse(
        500L,
        "text/plain; charset=UTF-8",
        conditionMessage(e)
      )
    }
  )
}

# The operation that the path of the request names, after the endpoint's own
# path, as `/dataobj/blockr-storage/list_records`.
operation_name <- function(req, operations) {

  path <- coal(req[["PATH_INFO"]], "", fail_all = FALSE)
  operation <- sub("^/dataobj/[^/]+/?", "", path)

  if (!operation %in% operations) {
    storage_fail(
      "invalid",
      "The storage API has no operation ", operation, "."
    )
  }

  operation
}

# The args of the operation, which the request's body holds as a JSON object.
# An operation that carries a board takes its other args from the URL's
# query, and the body as the board's text, in `board`, which R does not read.
# R takes only a POST whose `Content-Type` is `application/json`, as a service
# does, so that a page of another site cannot send an operation.
# It reads every array as an array, one of length one included, so that it
# can refuse an array of one string where an arg is a string.
request_args <- function(req, operation) {

  if (!identical(req[["REQUEST_METHOD"]], "POST")) {
    storage_fail(
      "invalid",
      "The operation ", operation, " goes to R as a POST."
    )
  }

  type <- coal(req[["CONTENT_TYPE"]], req[["HTTP_CONTENT_TYPE"]], "",
               fail_all = FALSE)

  if (!identical(tolower(trimws(sub(";.*", "", type))), "application/json")) {
    storage_fail(
      "invalid",
      "The args of ", operation, " come as JSON, with the Content-Type ",
      "application/json."
    )
  }

  body <- req[["rook.input"]]$read()

  if (operation %in% board_operations()) {
    return(c(query_args(req), if (length(body)) list(board = body)))
  }

  args <- tryCatch(
    json_value(body, num_specials = "string", length1_array_asis = TRUE),
    error = function(e) NULL
  )

  if (!is_json_object(args)) {
    storage_fail(
      "invalid",
      "The args of ", operation, " are no JSON object."
    )
  }

  args
}

# The operations that carry a board, which take it alone as the body of the
# request, so that a backend can store it as it came.
board_operations <- function() {
  c("create_record", "add_version")
}

# The args in the query of the request's URL, but for the two that Shiny puts
# into the URL of every endpoint, `w` and `nonce`.
query_args <- function(req) {
  args <- shiny::parseQueryString(coal(req[["QUERY_STRING"]], "",
                                       fail_all = FALSE))
  args[setdiff(names(args), c("w", "nonce"))]
}

# The args of the operation, which have to hold every arg of `required` and
# `flags`, and none but those and the args of `optional`.
# The board is the text of the request's body, each arg of `flags` true or
# false, and every other arg a string.
take_args <- function(args, operation, required = character(),
                      optional = character(), flags = character()) {

  unknown <- setdiff(names(args), c(required, optional, flags))

  if (length(unknown)) {
    storage_fail(
      "invalid",
      "The operation ", operation, " takes no arg ", unknown[1L], "."
    )
  }

  for (arg in c(required, flags, intersect(optional, names(args)))) {

    value <- args[[arg]]

    if (is.null(value)) {
      storage_fail(
        "invalid",
        "The args of ", operation, " lack the ", arg, "."
      )
    }

    if (arg %in% flags && !(is_bool(value) && !inherits(value, "AsIs"))) {
      storage_fail(
        "invalid",
        "The ", arg, " in the args of ", operation, " is neither true nor ",
        "false."
      )
    }

    fits <- arg %in% flags || identical(arg, "board") ||
      (is_string(value) && !inherits(value, "AsIs"))

    if (!fits) {
      storage_fail(
        "invalid",
        "The ", arg, " in the args of ", operation, " is no string."
      )
    }
  }

  args
}

# Whether `x`, as yyjsonr reads JSON, is a JSON object, which yyjsonr reads as
# a list by name, an empty one included.
is_json_object <- function(x) {
  is.list(x) && !is.object(x) && !is.null(names(x))
}

# Ends an operation with the failure of the code `code`, such as `not_found`,
# whose message `...` pastes together, for the user to read.
# The message is pasted rather than glued, since it may hold a key that the
# user typed, braces and all.
storage_fail <- function(code, ...) {
  stop(
    errorCondition(
      paste0(...),
      code = code,
      class = "storage_failure",
      call = NULL
    )
  )
}

# The status of the failure of the code `code`, as the storage API gives it.
failure_status <- function(code) {
  switch(
    code,
    not_found = 404L,
    key_taken = 409L,
    invalid_key = 422L,
    forbidden = 403L,
    unauthorized = 401L,
    unsupported = 501L,
    invalid = 400L,
    failed = 500L
  )
}

json_response <- function(status, content) {
  shiny::httpResponse(status, "application/json; charset=UTF-8", content)
}

# The value of the JSON `x`, a raw vector, with each object as a list by name,
# and each array of objects or of arrays as a list without names.
# The args `...` give further options of yyjsonr's reading.
json_value <- function(x, ...) {
  yyjsonr::read_json_raw(
    x,
    opts = yyjsonr::opts_read_json(
      obj_of_arrs_to_df = FALSE,
      arr_of_objs_to_df = FALSE,
      arr_of_arrs_to_matrix = FALSE,
      int64 = "double",
      ...
    )
  )
}

# The JSON text of `x`, with every vector of length one written as a scalar,
# but where `I()` marks it as an array, a list by name as an object and a list
# without names as an array.
json_text <- function(x) {
  yyjsonr::write_json_str(x, opts = yyjsonr::opts_write_json(auto_unbox = TRUE))
}

# The reply of `read_version` for the version `version`, saved at `saved`,
# whose JSON R writes around the board's text `board`, a raw vector, as it
# stored it, without reading the board.
version_reply <- function(version, saved, board) {

  head <- json_text(list(version = version, saved = saved))

  c(
    charToRaw(sub("\\}$", ",\"board\":", head)),
    board,
    charToRaw("}")
  )
}

# The reply of an operation that gives nothing back, `{}`.
empty_reply <- function() {
  json_text(set_names(list(), character()))
}

# A time as the storage API gives it, in ISO 8601, in UTC.
time_text <- function(x) {
  format(x, "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")
}
