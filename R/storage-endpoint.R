# The endpoint at which R serves the storage API over HTTP, as a service
# serves it, after the section A deployment's own service of The storage API
# (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1).
# The plugin's request `backend` registers the endpoint on the page's Shiny
# session, with `session$registerDataObj()`, and replies with its URL.
# The client then sends each operation to that URL, as it sends it to a
# service:
# 1. The client POSTs the operation's args as JSON to the URL, with the
#    operation's name appended to its path.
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

  session <- get_session()

  if (is.null(session)) {
    blockr_abort(
      "R serves the storage API at an endpoint of the page's Shiny session, ",
      "while the request backend runs outside a Shiny session.",
      class = "storage_session_missing"
    )
  }

  session$registerDataObj(
    endpoint_name(),
    operations,
    serve_operation
  )
}

# Answers the HTTP request `req` with the operation that its path names, as
# the response that Shiny sends.
# An error other than a failure of the storage API is a fault of R, which it
# logs and answers with the status 500, which the client takes for a failure
# of its own, `failed`.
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
# R takes only a POST whose `Content-Type` is `application/json`, as a service
# does, so that a page of another site cannot send an operation.
# It reads every array as an array, one of length one included, so that a
# board that R writes again holds the same JSON.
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

  args <- tryCatch(
    yyjsonr::read_json_raw(
      req[["rook.input"]]$read(),
      opts = yyjsonr::opts_read_json(
        obj_of_arrs_to_df = FALSE,
        arr_of_objs_to_df = FALSE,
        arr_of_arrs_to_matrix = FALSE,
        int64 = "double",
        num_specials = "string",
        length1_array_asis = TRUE
      )
    ),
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

# The args of the operation, which have to hold every arg of `required`, and
# none but those of `required` and `optional`.
# The board is a JSON object, and every other arg a string.
take_args <- function(args, operation, required = character(),
                      optional = character()) {

  unknown <- setdiff(names(args), c(required, optional))

  if (length(unknown)) {
    storage_fail(
      "invalid",
      "The operation ", operation, " takes no arg ", unknown[1L], "."
    )
  }

  for (arg in c(required, intersect(optional, names(args)))) {

    value <- args[[arg]]

    if (is.null(value)) {
      storage_fail(
        "invalid",
        "The args of ", operation, " lack the ", arg, "."
      )
    }

    fits <- if (identical(arg, "board")) {
      is_json_object(value)
    } else {
      is_string(value) && !inherits(value, "AsIs")
    }

    if (!fits) {
      storage_fail(
        "invalid",
        "The ", arg, " in the args of ", operation, " is no ",
        if (identical(arg, "board")) "JSON object." else "string."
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
    invalid = 400L
  )
}

json_response <- function(status, content) {
  shiny::httpResponse(status, "application/json; charset=UTF-8", content)
}

# The JSON text of `x`, with every vector of length one written as a scalar,
# but where `I()` marks it as an array, a list by name as an object and a list
# without names as an array.
json_text <- function(x) {
  yyjsonr::write_json_str(x, opts = yyjsonr::opts_write_json(auto_unbox = TRUE))
}

# The reply of an operation that gives nothing back, `{}`.
empty_reply <- function() {
  json_text(set_names(list(), character()))
}

# A time as the storage API gives it, in ISO 8601, in UTC.
time_text <- function(x) {
  format(x, "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")
}
