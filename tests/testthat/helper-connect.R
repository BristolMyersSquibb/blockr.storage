# The tests of R on Posit Connect run against fixtures of Connect's replies,
# which a run of the tests against a Connect server records, as the section
# Tests of The Connect backend has it
# (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.2).
# The file setup.R sets the flag `connect_test_recording` where the
# environment variables `CONNECT_SERVER` and `CONNECT_API_KEY_A` name a server
# and a key on it, and the names that recording replaces in
# `connect_test_substitutions`.
connect_test_recording <- FALSE
connect_test_substitutions <- character()

# The fixture `name`, which the function `record` records where
# `connect_test_recording` is set, and which the test skips where it is not
# set and the fixture is missing.
# Recording replaces the names of `connect_test_substitutions`, longest first,
# and normalizes GUIDs, numeric ids and times, so that a fixture names no
# account or server, and a second recording changes as little as it can.
# The function `cleanup` runs as the frame `envir` ends, by default the
# caller's.
connect_fixture <- function(name, record = NULL, cleanup = NULL,
                            envir = parent.frame()) {

  fixtures_dir <- testthat::test_path("_fixtures", "connect")
  json_path <- file.path(fixtures_dir, paste0(name, ".json"))

  if (connect_test_recording) {

    if (is.null(record)) {
      stop(
        "connect_fixture(\"", name, "\") needs a function `record` to record ",
        "the fixture.",
        call. = FALSE
      )
    }

    if (!dir.exists(fixtures_dir)) {
      dir.create(fixtures_dir, recursive = TRUE)
    }

    if (!is.null(cleanup)) {
      withr::defer(cleanup(), envir = envir)
    }

    val <- record()

    json_text <- fixture_substitute(
      jsonlite::serializeJSON(fixture_normalize_obj(val), pretty = TRUE)
    )

    writeLines(fixture_normalize_json(json_text), json_path)

    # The value with the names substituted, but neither GUIDs nor ids, so that
    # the test may go on to call the server with them.
    return(
      jsonlite::unserializeJSON(
        fixture_substitute(jsonlite::serializeJSON(val, pretty = TRUE))
      )
    )
  }

  if (!file.exists(json_path)) {
    testthat::skip(paste0("Connect fixture '", name, "' not found"))
  }

  jsonlite::unserializeJSON(readLines(json_path, warn = FALSE))
}

# Replaces the names of `connect_test_substitutions` in the JSON text,
# longest first, so that no name replaces a part of a longer one.
fixture_substitute <- function(json_text) {

  subs <- connect_test_substitutions

  for (i in order(nchar(names(subs)), decreasing = TRUE)) {
    json_text <- gsub(names(subs)[i], subs[i], json_text, fixed = TRUE)
  }

  json_text
}

# A time as Connect gives it, in RFC 3339, in UTC or with an offset.
fixture_ts_re <- function() {
  "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(Z|[+-]\\d{2}:\\d{2})$"
}

fixture_parse_ts <- function(x) {
  x <- sub("Z$", "+0000", sub("([+-]\\d{2}):(\\d{2})$", "\\1\\2", x))
  as.numeric(as.POSIXct(x, format = "%Y-%m-%dT%H:%M:%S%z", tz = "UTC"))
}

fixture_format_ts <- function(x) {
  format(.POSIXct(x, tz = "UTC"), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")
}

# Shifts every time in `x` so that the earliest falls on 2020-01-01, in UTC,
# rounds each down to its day, and freezes the times that move from one
# recording to the next, such as a user's `active_time`.
fixture_normalize_obj <- function(x) {

  timestamps <- fixture_collect_ts(x)

  if (length(timestamps) == 0L) {
    return(x)
  }

  anchor <- 1577836800 # 2020-01-01 00:00:00 UTC

  x <- fixture_shift_ts(x, anchor - min(timestamps))
  x <- fixture_round_ts(x)

  fixture_stabilize_volatile_ts(x)
}

fixture_collect_ts <- function(x) {

  if (inherits(x, "POSIXct")) {
    return(as.numeric(x))
  }

  if (is.character(x)) {
    return(
      fixture_parse_ts(grep(fixture_ts_re(), x, value = TRUE, perl = TRUE))
    )
  }

  if (is.list(x)) {
    return(unlist(lapply(x, fixture_collect_ts), use.names = FALSE))
  }

  numeric(0L)
}

fixture_shift_ts <- function(x, offset) {

  if (inherits(x, "POSIXct")) {
    return(.POSIXct(as.numeric(x) + offset, tz = coal(attr(x, "tzone"), "")))
  }

  if (is.character(x)) {
    i <- grep(fixture_ts_re(), x, perl = TRUE)
    x[i] <- fixture_format_ts(fixture_parse_ts(x[i]) + offset)
    return(x)
  }

  if (is.list(x)) {
    x[] <- lapply(x, fixture_shift_ts, offset = offset)
  }

  x
}

# Rounds every time down to its day, so that the jitter between calls and the
# changing state of the server leave a fixture unchanged.
fixture_round_ts <- function(x) {

  if (inherits(x, "POSIXct")) {
    secs <- as.numeric(x)
    return(.POSIXct(secs - (secs %% 86400), tz = coal(attr(x, "tzone"), "")))
  }

  if (is.character(x)) {
    i <- grep(fixture_ts_re(), x, perl = TRUE)
    secs <- fixture_parse_ts(x[i])
    x[i] <- fixture_format_ts(secs - (secs %% 86400))
    return(x)
  }

  if (is.list(x)) {
    x[] <- lapply(x, fixture_round_ts)
  }

  x
}

# Freezes the times that drift by whole days from one recording to the next,
# which rounding to the day does not absorb: a user's `active_time`, which
# follows the user's activity on the server.
fixture_stabilize_volatile_ts <- function(x,
                                          anchor = "2020-01-01T00:00:00Z") {

  if (!is.list(x)) {
    return(x)
  }

  val <- x[["active_time"]]

  if (!is.null(names(x)) && is.character(val) &&
        all(grepl(fixture_ts_re(), val, perl = TRUE))) {
    x[["active_time"]] <- rep(anchor, length(val))
  }

  x[] <- lapply(x, fixture_stabilize_volatile_ts, anchor = anchor)
  x
}

# Normalizes the GUIDs and the numeric ids in the JSON text of a fixture.
# Each GUID becomes `00000000-0000-4000-b000-<n>`, numbered in the order of
# its first mention, but for one that a substitution made, which starts with
# zeros already.
# Each numeric id, a number that Connect gives as a string, such as the id of
# a bundle, becomes a number from 100 on, in its quoted form, in the path of a
# bundle, `_rev<id>/`, and at the end of a path, `/<id>"`.
fixture_normalize_json <- function(json_text) {

  uuid_re <- paste0(
    "(?!00000000)[0-9a-f]{8}-[0-9a-f]{4}-",
    "[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
  )
  uuid_vals <- unique(
    regmatches(json_text, gregexpr(uuid_re, json_text, perl = TRUE))[[1L]]
  )

  for (i in seq_along(uuid_vals)) {
    json_text <- gsub(
      uuid_vals[i],
      sprintf("00000000-0000-4000-b000-%012d", i),
      json_text,
      fixed = TRUE
    )
  }

  numid_matches <- unique(
    regmatches(json_text, gregexpr('"\\d+"', json_text, perl = TRUE))[[1L]]
  )

  if (length(numid_matches) == 0L) {
    return(json_text)
  }

  numid_vals <- gsub('"', "", numid_matches)
  numid_vals <- numid_vals[order(nchar(numid_vals), decreasing = TRUE)]

  # Two passes, through placeholders, so that no new id is taken for an old
  # one in the second.
  phs <- sprintf("__NUM_%04d__", seq_along(numid_vals))

  for (i in seq_along(numid_vals)) {
    for (ctx in list(c('"', '"'), c("_rev", "/"), c("/", '"'))) {
      json_text <- gsub(
        paste0(ctx[1L], numid_vals[i], ctx[2L]),
        paste0(ctx[1L], phs[i], ctx[2L]),
        json_text,
        fixed = TRUE
      )
    }
  }

  for (i in seq_along(numid_vals)) {
    json_text <- gsub(phs[i], as.character(99L + i), json_text, fixed = TRUE)
  }

  json_text
}

# Answers R's calls to Connect's API, in order, with `...`, Connect's replies
# as the fixtures hold them, each with its `status` and its JSON in `body`,
# which is `NULL` where Connect sent no body.
# Connect runs at `https://connect.example.com`, and gives the app the key
# `content-key` and the GUID `content_guid()`, for the duration of the calling
# test.
# It gives an environment that holds the requests that R sent, in `requests`.
local_connect <- function(..., env = parent.frame()) {

  replies <- list(...)

  sent <- new.env(parent = emptyenv())
  sent$requests <- list()

  withr::local_envvar(
    CONNECT_SERVER = "https://connect.example.com",
    CONNECT_API_KEY = "content-key",
    CONNECT_CONTENT_GUID = content_guid(),
    .local_envir = env
  )

  httr2::local_mocked_responses(
    function(req) {

      sent$requests <- c(sent$requests, list(req))
      n <- length(sent$requests)

      if (n > length(replies)) {
        stop("R calls Connect more often than the test expects.")
      }

      connect_response(replies[[n]])
    },
    env = env
  )

  sent
}

# The GUID of the app in the tests.
content_guid <- function() {
  "00000000-0000-4000-c000-000000000001"
}

# The response of Connect's reply `reply`, as httr2 gives it.
connect_response <- function(reply) {

  if (is.null(reply$body)) {
    return(httr2::response(reply$status))
  }

  httr2::response(
    reply$status,
    headers = list(`Content-Type` = "application/json"),
    body = charToRaw(
      enc2utf8(jsonlite::toJSON(reply$body, auto_unbox = TRUE, null = "null"))
    )
  )
}

# Expects the request `req` to be a call to Connect's API at the path `path`,
# on the app's own key.
expect_connect_call <- function(req, method, path) {
  testthat::expect_identical(httr2::req_get_method(req), method)
  testthat::expect_identical(
    httr2::req_get_url(req),
    paste0("https://connect.example.com/__api__/", path)
  )
  testthat::expect_identical(
    httr2::req_get_headers(req, "reveal")[["Authorization"]],
    "Key content-key"
  )
}

# Calls Connect's API at `CONNECT_SERVER` on the key `CONNECT_API_KEY_A`, or
# on `key`, as recording does, and gives Connect's reply as the fixtures hold
# it: its status, and its JSON in `body`, or `NULL` where it sent none.
# The args `...` give the path under `__api__`, `query` the query, and `json`
# or `bundle`, the path of a gzipped tar archive, the body.
recording_call <- function(method, ..., query = list(), json = NULL,
                           bundle = NULL,
                           key = Sys.getenv("CONNECT_API_KEY_A")) {

  req <- httr2::request(Sys.getenv("CONNECT_SERVER"))
  req <- httr2::req_url_path_append(req, "__api__", ...)
  req <- httr2::req_url_query(req, !!!query)
  req <- httr2::req_headers(req, Authorization = paste("Key", key))
  req <- httr2::req_method(req, method)
  req <- httr2::req_error(req, is_error = function(resp) FALSE)

  if (!is.null(json)) {
    req <- httr2::req_body_json(req, json, auto_unbox = TRUE)
  }

  if (!is.null(bundle)) {
    req <- httr2::req_body_file(req, bundle, "application/x-tar")
  }

  recording_reply(httr2::req_perform(req))
}

recording_reply <- function(resp) {
  list(
    status = httr2::resp_status(resp),
    body = if (httr2::resp_has_body(resp)) {
      jsonlite::parse_json(httr2::resp_body_string(resp))
    }
  )
}

# Stops the recording where Connect's reply `reply` has another status than
# `status`.
recording_check <- function(reply, status, what) {

  if (!reply$status %in% status) {
    stop(
      "Recording could not ", what, ": Connect answered with the status ",
      reply$status, ". ", if (is.list(reply$body)) reply$body$error,
      call. = FALSE
    )
  }

  reply
}

# The content item to which recording deploys the API of connect-api/, which
# makes the calls that R makes on Connect from inside Connect, since only
# content that runs there can exchange a visitor's session token for a key.
# Recording deploys it once for each run of the tests, and deletes it as the
# run ends.
recording_api <- local({

  guid <- NULL

  function() {

    if (is.null(guid)) {

      guid <<- recording_deploy(testthat::test_path("connect-api"))

      withr::defer(
        {
          recording_call("DELETE", "v1", "content", guid)
          guid <<- NULL
        },
        envir = testthat::teardown_env()
      )
    }

    guid
  }
})

# Deploys the Python API of the folder `dir` as a new content item, which only
# its owner may open, and gives the item's GUID once the API runs.
recording_deploy <- function(dir) {

  content <- recording_check(
    recording_call(
      "POST", "v1", "content",
      json = list(
        name = paste0(
          "blockr-storage-fixtures-",
          format(Sys.time(), "%Y%m%d%H%M%S")
        ),
        title = "blockr.storage fixtures",
        access_type = "acl"
      )
    ),
    200L,
    "create the content item of its API"
  )

  guid <- content$body$guid
  deployed <- FALSE

  on.exit(
    if (!deployed) recording_call("DELETE", "v1", "content", guid),
    add = TRUE
  )

  bundle <- recording_check(
    recording_call(
      "POST", "v1", "content", guid, "bundles",
      bundle = recording_bundle(dir)
    ),
    200L,
    "upload the bundle of its API"
  )

  task <- recording_check(
    recording_call(
      "POST", "v1", "content", guid, "deploy",
      json = list(bundle_id = bundle$body$id)
    ),
    c(200L, 202L),
    "deploy its API"
  )

  repeat {

    state <- recording_check(
      recording_call(
        "GET", "v1", "tasks", task$body$task_id,
        query = list(wait = 10L)
      ),
      200L,
      "follow the deploy of its API"
    )

    if (isTRUE(state$body$finished)) {
      break
    }
  }

  if (!identical(state$body$code, 0L)) {
    stop("Recording could not deploy its API: ", state$body$error,
         call. = FALSE)
  }

  deployed <- TRUE
  guid
}

# The bundle of the Python API of the folder `dir`, a gzipped tar archive of
# its files and the manifest that Connect deploys it by, for the newest Python
# 3 that the server offers.
recording_bundle <- function(dir) {

  files <- c("app.py", "requirements.txt")

  pythons <- recording_check(
    recording_call("GET", "v1", "server_settings", "python"),
    200L,
    "list the server's versions of Python"
  )

  versions <- chr_xtr(pythons$body$installations, "version")
  versions <- versions[startsWith(versions, "3.")]

  if (!length(versions)) {
    stop("Recording deploys a Python API, but the server offers no Python 3.",
         call. = FALSE)
  }

  manifest <- list(
    version = 1L,
    locale = "en_US.UTF-8",
    metadata = list(appmode = "python-api", entrypoint = "app:app"),
    python = list(
      version = as.character(max(numeric_version(versions))),
      package_manager = list(name = "pip", package_file = "requirements.txt")
    ),
    files = set_names(
      lapply(
        unname(tools::md5sum(file.path(dir, files))),
        function(sum) list(checksum = sum)
      ),
      files
    )
  )

  tmp <- withr::local_tempdir()
  file.copy(file.path(dir, files), tmp)
  jsonlite::write_json(manifest, file.path(tmp, "manifest.json"),
                       auto_unbox = TRUE, pretty = TRUE)

  tarball <- withr::local_tempfile(
    fileext = ".tar.gz",
    .local_envir = parent.frame()
  )

  withr::with_dir(
    tmp,
    utils::tar(tarball, c(files, "manifest.json"), compression = "gzip",
               tar = "internal")
  )

  tarball
}

# Associates the integrations of the GUIDs `integrations` with the API's
# content item, in place of those that it has.
recording_associate <- function(integrations) {
  recording_check(
    recording_call(
      "PUT", "v1", "content", recording_api(), "oauth", "integrations",
      "associations",
      json = lapply(integrations, function(guid) {
        list(oauth_integration_guid = guid)
      })
    ),
    c(200L, 204L),
    "associate the integrations with its API"
  )
}

# Calls the route `route` of the API, on the key `CONNECT_API_KEY_A`, with the
# query `...`, and gives its JSON.
recording_api_call <- function(route, ...) {

  req <- httr2::request(Sys.getenv("CONNECT_SERVER"))
  req <- httr2::req_url_path_append(req, "content", recording_api(), route)
  req <- httr2::req_url_query(req, ...)
  req <- httr2::req_headers(
    req,
    Authorization = paste("Key", Sys.getenv("CONNECT_API_KEY_A"))
  )

  # The API may still be starting as recording first calls it.
  req <- httr2::req_retry(
    req,
    max_seconds = 120,
    is_transient = function(resp) {
      httr2::resp_status(resp) %in% c(502L, 503L, 504L)
    }
  )

  httr2::resp_body_json(httr2::req_perform(req))
}

# The GUID of the server's Visitor API Key integration, of the template
# `connect`.
recording_key_integration <- function() {

  integrations <- recording_check(
    recording_call("GET", "v1", "oauth", "integrations"),
    200L,
    "list the server's integrations"
  )

  found <- Filter(
    function(x) identical(x$template, "connect"),
    integrations$body
  )

  if (!length(found)) {
    stop("Recording needs a Visitor API Key integration on the server.",
         call. = FALSE)
  }

  found[[1L]]$guid
}

# The GUID of an integration of the server other than the Visitor API Key
# integration, which recording creates where the server has none, and deletes
# as the run ends.
# Only an administrator's key may create one.
recording_other_integration <- local({

  guid <- NULL

  function() {

    if (!is.null(guid)) {
      return(guid)
    }

    integrations <- recording_check(
      recording_call("GET", "v1", "oauth", "integrations"),
      200L,
      "list the server's integrations"
    )

    found <- Filter(
      function(x) !identical(x$template, "connect"),
      integrations$body
    )

    if (length(found)) {
      guid <<- found[[1L]]$guid
      return(guid)
    }

    created <- recording_check(
      recording_call(
        "POST", "v1", "oauth", "integrations",
        json = list(
          name = "blockr.storage fixtures",
          description = paste(
            "A second integration, which the recording of blockr.storage's",
            "fixtures creates and deletes."
          ),
          template = "snowflake",
          config = list(
            auth_type = "Viewer",
            auth_mode = "Confidential",
            account_url = "https://example.snowflakecomputing.com",
            client_id = "blockr-storage-fixtures",
            client_secret = "not-a-secret",
            scopes = "refresh_token"
          )
        )
      ),
      c(200L, 201L),
      paste(
        "create a second integration, which only an administrator's key may,",
        "where the server has no integration besides the Visitor API Key",
        "integration"
      )
    )

    guid <<- created$body$guid

    withr::defer(
      {
        recording_call("DELETE", "v1", "oauth", "integrations", guid)
        guid <<- NULL
      },
      envir = testthat::teardown_env()
    )

    guid
  }
})

# The fixtures of Connect's replies to the calls that R makes for the visitor's
# key, each with its `status` and its JSON in `body`.
# Where `connect_test_recording` is set, the API of connect-api/ makes each
# call from inside Connect, on its own key, as R makes it on the app's.

# Connect's reply to the listing of the app's integrations, where the app has
# those that `integrations` gives.
associations_fixture <- function(name, integrations) {
  connect_fixture(name, function() {
    recording_associate(integrations())
    recording_api_call("associations")
  })
}

# Connect's reply to the exchange of the visitor's session token, where the app
# has the integrations that `integrations` gives, and the exchange names the
# Visitor API Key integration in `audience` where `audience` is set.
# Where `tamper` is set, the token is one that Connect cannot verify.
# Recording checks that the key names the visitor, the account of
# `CONNECT_API_KEY_A`, on whose key it calls the API.
exchange_fixture <- function(name, integrations, audience = FALSE,
                             tamper = FALSE) {
  connect_fixture(name, function() {

    recording_associate(integrations())

    res <- recording_api_call(
      "exchange",
      audience = if (audience) recording_key_integration(),
      tamper = if (tamper) "true"
    )

    visitor <- recording_call("GET", "v1", "user")$body$username

    if (identical(res$exchange$status, 200L) &&
          !identical(res$user, visitor)) {
      stop("The key that Connect gave names another user than the visitor.")
    }

    res$exchange
  })
}

no_integration <- function() {
  list()
}

visitor_key_alone <- function() {
  list(recording_key_integration())
}

two_integrations <- function() {
  list(recording_other_integration(), recording_key_integration())
}

associations_none <- function() {
  associations_fixture("associations_none", no_integration)
}

associations_visitor_key <- function() {
  associations_fixture("associations_visitor_key", visitor_key_alone)
}

associations_two <- function() {
  associations_fixture("associations_two", two_integrations)
}

# Connect's reply to the listing of the app's integrations on a key that it
# does not know.
associations_refused <- function() {
  connect_fixture("associations_refused", function() {
    recording_call(
      "GET", "v1", "content", recording_api(), "oauth", "integrations",
      "associations",
      key = "not-a-key"
    )
  })
}

exchange_visitor_key <- function() {
  exchange_fixture("exchange_visitor_key", visitor_key_alone)
}

exchange_audience <- function() {
  exchange_fixture("exchange_audience", two_integrations, audience = TRUE)
}

exchange_refused <- function() {
  exchange_fixture("exchange_refused", visitor_key_alone, tamper = TRUE)
}

# Empties the keys that the process keeps, for the duration of the calling
# test.
local_visitor_keys <- function(env = parent.frame()) {

  clear <- function() {
    rm(list = ls(visitor_keys, all.names = TRUE), envir = visitor_keys)
  }

  clear()
  withr::defer(clear(), envir = env)
}

# The fields of the form that the request `req` sends, which httr2 holds
# encoded.
form_fields <- function(req) {
  lapply(httr2::req_get_body(req), utils::URLdecode)
}

associations_path <- function() {
  paste0("v1/content/", content_guid(), "/oauth/integrations/associations")
}

endpoint_url <- function() {
  paste0("session/0123abcd/dataobj/", endpoint_name(), "?w=&nonce=1f2e3d")
}
