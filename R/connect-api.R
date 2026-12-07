# The calls to Posit Connect's API, which R makes at the address that
# `CONNECT_SERVER` gives, which may be one that only R reaches.
# The request `backend` calls Connect on the content's own key (see
# visitor-key.R), and each operation of the Connect backend on the visitor's
# own key (see connect-backend.R), as The Connect backend has it
# (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.2).
# R reads every response itself, so that a failure says what Connect answered.

# A request to Connect's API, at the path of `...` under `__api__`, on the key
# `key`, by default the content's own, `CONNECT_API_KEY`.
connect_request <- function(..., key = connect_env("CONNECT_API_KEY")) {
  connect_base_request(key, "__api__", ...)
}

# A request for the file `file` of the bundle `version` of the content item
# `guid`, which Connect serves under the path `_rev<version>/` of the item's
# URL.
# The name of the file comes from a pin's own metadata, so R encodes it as one
# segment of the path.
connect_file_request <- function(guid, version, file, key) {
  connect_base_request(
    key,
    "content",
    guid,
    paste0("_rev", version),
    utils::URLencode(file, reserved = TRUE)
  )
}

connect_base_request <- function(key, ...) {

  req <- httr2::request(connect_env("CONNECT_SERVER"))
  req <- httr2::req_url_path_append(req, ...)
  req <- httr2::req_headers(req, Authorization = paste("Key", key))

  httr2::req_error(req, is_error = function(resp) FALSE)
}

# Connect's response to the request `req`, if Connect succeeded.
# If it did not, the operation ends with the failure that Connect's answer
# maps to (see `connect_fail()`).
connect_perform <- function(req, what, ...) {

  resp <- httr2::req_perform(req)

  if (httr2::resp_status(resp) >= 300L) {
    connect_fail(resp, what, ...)
  }

  resp
}

# Ends the operation with the failure of the storage API that Connect's
# answer `resp` maps to, as the section Records as pins of The Connect backend
# has it:
# - A 404 gives `not_found`, a 403 `forbidden`, and a 401 `unauthorized`.
# - A 409 with Connect's code 26 gives `key_taken`: the owner holds that name
#   already.
# - A 400 with Connect's code 5 gives `invalid_key`: Connect does not take the
#   name.
# - A 400 with Connect's code 122 gives `invalid`: Connect does not take the
#   title.
# - Any other answer gives `failed`.
# The args `...` give the message of a code by name, such as `not_found`.
# Otherwise the message says what R asked of Connect, in `what`, such as "list
# the workflows", and what Connect answered.
connect_fail <- function(resp, what, ...) {

  status <- httr2::resp_status(resp)
  error <- connect_error(resp)

  code <- if (status == 404L) {
    "not_found"
  } else if (status == 403L) {
    "forbidden"
  } else if (status == 401L) {
    "unauthorized"
  } else if (status == 409L && identical(error$code, 26L)) {
    "key_taken"
  } else if (status == 400L && identical(error$code, 5L)) {
    "invalid_key"
  } else if (status == 400L && identical(error$code, 122L)) {
    "invalid"
  }

  answer <- connect_failure(resp)

  if (is.null(code)) {
    storage_fail(
      "failed",
      "Posit Connect failed to ", what, ", and answered with ", answer
    )
  }

  message <- list(...)[[code]]

  if (is.null(message)) {
    message <- paste0(
      "Posit Connect refused to ", what, ", and answered with ", answer
    )
  }

  storage_fail(code, message)
}

# The error that Connect's answer `resp` holds, `{ code, error }`, or an empty
# list if it holds none, as Connect's own page of 404, which is text, holds
# none.
connect_error <- function(resp) {

  json <- httr2::resp_has_body(resp) &&
    identical(httr2::resp_content_type(resp), "application/json")

  error <- if (json) {
    tryCatch(
      json_value(httr2::resp_body_raw(resp)),
      error = function(e) NULL
    )
  }

  if (is_json_object(error)) error else list()
}

# What Connect answered, for a message: its status, and the error that it
# gives if it gives one.
connect_failure <- function(resp) {

  status <- paste("the status", httr2::resp_status(resp))
  error <- connect_error(resp)[["error"]]

  if (is_text(error)) {
    paste0(status, ": ", error)
  } else {
    paste0(status, ".")
  }
}

# The JSON of Connect's response `resp`, with each object as a list by name
# and each array as a list without names.
connect_json <- function(resp) {
  json_value(httr2::resp_body_raw(resp))
}

# The items of every page of the listing that the request `req` gives, which
# Connect gives in pages, as `{ results, total }`, or as an array of the page's
# items, as it gives the bundles of a content item.
# R asks for the most items to a page that Connect allows, and reads pages
# until it holds `total` items, or until a page holds fewer than a page's
# worth.
connect_pages <- function(req, what) {

  size <- connect_page_size()
  items <- list()
  page <- 1L

  repeat {

    json <- connect_json(
      connect_perform(
        httr2::req_url_query(req, page_number = page, page_size = size),
        what
      )
    )

    paged <- is_json_object(json)
    batch <- if (paged) json[["results"]] else json
    items <- c(items, batch)

    done <- if (paged) {
      !is_number(json[["total"]]) || length(items) >= json[["total"]]
    } else {
      length(batch) < size
    }

    if (done || !length(batch)) {
      return(items)
    }

    page <- page + 1L
  }
}

# The most items that Connect gives to a page.
connect_page_size <- function() {
  500L
}

# A time that Connect gives in RFC 3339, such as
# `2026-12-04T15:32:08+01:00`, as the storage API gives a time, in UTC.
connect_time <- function(x) {

  x <- sub("\\.[0-9]+", "", x)
  x <- sub("([+-][0-9]{2}):?([0-9]{2})$", "\\1\\2", sub("Z$", "+0000", x))

  time_text(as.POSIXct(x, format = "%Y-%m-%dT%H:%M:%S%z", tz = "UTC"))
}

# The value of the environment variable `name`, which Posit Connect sets for
# the content that it runs.
connect_env <- function(name) {

  value <- Sys.getenv(name)

  if (!nzchar(value)) {
    blockr_abort(
      "R reads the environment variable {name}, which Posit Connect sets for ",
      "the content that it runs, but finds it unset.",
      class = "storage_connect_unset"
    )
  }

  value
}
