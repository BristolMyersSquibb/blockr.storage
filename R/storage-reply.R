# The replies of the storage API, which R gives as a service gives them,
# after the section Failures of The storage API
# (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1):
# a reply as a JSON object, and a failure as
# `{ "error": { "code", "message" } }`, with a message for the user to read.
# R gives each as JSON text of class `json`, which blockr.core writes as it is.
# Core writes every answer of a request as an array, so the client receives
# the JSON as the one element of an array.
# A reply that holds a board goes in the reply's body instead, as the JSON
# itself (see `folder_read_version()`).

# The JSON text of `x`, with every vector of length one written as a scalar, a
# list by name as an object and a list without names as an array.
json_reply <- function(x) {
  structure(
    yyjsonr::write_json_str(
      x,
      opts = yyjsonr::opts_write_json(auto_unbox = TRUE)
    ),
    class = "json"
  )
}

# The reply of an operation that gives nothing back, `{}`.
empty_reply <- function() {
  json_reply(set_names(list(), character()))
}

# Ends an operation with the failure of the code `code`, such as `not_found`,
# whose message `...` pastes together.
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

# The reply of the operation that `expr` runs, or the JSON of the failure that
# the operation ended with.
# Any other error fails the request, which the client takes for a failure of
# its own, `failed`.
answer <- function(expr) {
  tryCatch(
    expr,
    storage_failure = function(cnd) {
      json_reply(
        list(error = list(code = cnd$code, message = conditionMessage(cnd)))
      )
    }
  )
}

# Ends the operation with `invalid` where the args lack the arg `arg`, or give
# it as no string.
check_arg <- function(x, arg, operation) {

  if (is.null(x)) {
    storage_fail("invalid", "The args of ", operation, " lack the ", arg, ".")
  }

  if (!is_string(x)) {
    storage_fail(
      "invalid",
      "The ", arg, " in the args of ", operation, " is no string."
    )
  }

  invisible(x)
}

# Ends the operation with `invalid` where the request carries no board in its
# body, which core passes the request's function in `file`.
check_board_file <- function(file, operation) {

  if (is.null(file)) {
    storage_fail("invalid", "The args of ", operation, " lack the board.")
  }

  invisible(file)
}

# A time as the storage API gives it, in ISO 8601, in UTC.
time_text <- function(x) {
  format(x, "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")
}
