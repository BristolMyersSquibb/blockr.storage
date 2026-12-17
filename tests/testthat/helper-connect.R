# The tests of R on Posit Connect run against fixtures of Connect's replies,
# which a run of the tests against a Connect server records, as the section
# Tests of The Connect backend has it
# (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.2).
# If the environment variable `RECORD_CONNECT_FIXTURES` is `true`, the file
# setup.R sets the flag `connect_test_recording`.
# Recording needs `CONNECT_SERVER`, `CONNECT_API_KEY_A` and `CONNECT_API_KEY_B`
# to name a server and the keys of two accounts on it.
# The file setup.R also sets the names that recording replaces, in
# `connect_test_substitutions`, and the user of each key, in
# `connect_test_users`, by the account's letter, `a` or `b`.
connect_test_recording <- FALSE
connect_test_substitutions <- character()
connect_test_users <- NULL

# The group and the Connect tag that an administrator creates on the server
# once for the recording.
# The tag sits beneath a category, since Connect does not apply a category to
# content.
fixture_group <- function() {
  "blockr-storage-fixtures"
}

fixture_tag <- function() {
  "blockr-storage/fixtures"
}

# The fixture `name`, which the function `record` records where
# `connect_test_recording` is set, and which the test skips where it is not
# set and the fixture is missing.
# Recording replaces the names of `connect_test_substitutions`, longest first,
# and normalizes GUIDs, numeric ids and times, so that a fixture names no
# account or server, and a second recording changes as little as it can.
# It rounds each time down to its day, unless `round` is `FALSE`.
# The function `cleanup` runs as the frame `envir` ends, by default the
# caller's.
connect_fixture <- function(name, record = NULL, cleanup = NULL,
                            envir = parent.frame(), round = TRUE) {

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
      jsonlite::serializeJSON(fixture_normalize_obj(val, round), pretty = TRUE)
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
# rounds each down to its day if `round` is set, and freezes the times that
# move from one recording to the next, such as a user's `active_time`.
fixture_normalize_obj <- function(x, round = TRUE) {

  timestamps <- fixture_collect_ts(x)

  if (length(timestamps) == 0L) {
    return(x)
  }

  anchor <- 1577836800 # 2020-01-01 00:00:00 UTC

  x <- fixture_shift_ts(x, anchor - min(timestamps))

  if (round) {
    x <- fixture_round_ts(x)
  }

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

# The key of the account `account` of the recording, `a` or `b`.
recording_key <- function(account) {
  Sys.getenv(paste0("CONNECT_API_KEY_", toupper(account)))
}

# Calls Connect's API at `CONNECT_SERVER` on the key `CONNECT_API_KEY_A`, or
# on `key`, as recording does, and gives Connect's reply as the fixtures hold
# it: its status, and its JSON in `body`, or `NULL` where it sent none.
# The args `...` give the path under `__api__`, `query` the query, and `json`
# or `bundle`, the path of a gzipped tar archive, the body.
recording_call <- function(method, ..., query = list(), json = NULL,
                           bundle = NULL, key = recording_key("a")) {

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

# The content item to which recording deploys the plumber API of
# connect-api/, which makes the calls that R makes on Connect from inside
# Connect, since only content that runs there can exchange a visitor's session
# token for a key.
# Recording deploys it once for each run of the tests, as the first account,
# and deletes it as the run ends.
# Recording also gives the second account the role `viewer` on the item, so
# that the second account visits the API as a visitor who does not own the API.
recording_api <- local({

  guid <- NULL

  function() {

    if (is.null(guid)) {

      deployed <- recording_deploy(testthat::test_path("connect-api"))

      withr::defer(
        {
          recording_call("DELETE", "v1", "content", deployed)
          guid <<- NULL
        },
        envir = testthat::teardown_env()
      )

      recording_check(
        recording_call(
          "POST", "v1", "content", deployed, "permissions",
          json = list(
            principal_guid = connect_test_users$b$guid,
            principal_type = "user",
            role = "viewer"
          )
        ),
        c(200L, 201L),
        "let the second account visit its API"
      )

      guid <<- deployed
    }

    guid
  }
})

# Deploys the plumber API of the folder `dir` as a new content item, which
# only its owner may open, and gives the item's GUID once the API runs.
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

# The bundle of the plumber API of the folder `dir`, a gzipped tar archive of
# its file and the manifest that Connect deploys it by, which rsconnect writes
# from the packages that the API loads, as the library of the recording R
# holds them.
recording_bundle <- function(dir) {

  tmp <- withr::local_tempdir()
  file.copy(file.path(dir, "plumber.R"), tmp)

  rsconnect::writeManifest(
    tmp,
    appPrimaryDoc = "plumber.R",
    appMode = "api",
    quiet = TRUE
  )

  tarball <- withr::local_tempfile(
    fileext = ".tar.gz",
    .local_envir = parent.frame()
  )

  withr::with_dir(
    tmp,
    utils::tar(tarball, c("plumber.R", "manifest.json"), compression = "gzip",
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

# Calls the route `route` of the API with the query `...`, on the key of the
# second account, the API's visitor, and gives its JSON.
# The API gives each of Connect's replies with its status and the text of its
# JSON, which `recording_text_reply()` reads.
recording_api_call <- function(route, ...) {

  req <- httr2::request(Sys.getenv("CONNECT_SERVER"))
  req <- httr2::req_url_path_append(req, "content", recording_api(), route)
  req <- httr2::req_url_query(req, ...)
  req <- httr2::req_headers(
    req,
    Authorization = paste("Key", recording_key("b"))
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

# Connect's reply as the API gives it, its status and the text of its JSON, as
# the fixtures hold it: its status, and its JSON in `body`, or `NULL` where
# Connect sent none.
recording_text_reply <- function(reply) {
  list(
    status = reply$status,
    body = if (nzchar(reply$body)) jsonlite::parse_json(reply$body)
  )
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
# integration, which an administrator adds, such as one of the template
# `anthropic` with a made-up key, since recording never uses it.
recording_other_integration <- function() {

  integrations <- recording_check(
    recording_call("GET", "v1", "oauth", "integrations"),
    200L,
    "list the server's integrations"
  )

  found <- Filter(
    function(x) !identical(x$template, "connect"),
    integrations$body
  )

  if (!length(found)) {
    stop(
      "Recording an app with two integrations needs an integration on the ",
      "server besides the Visitor API Key integration, which an ",
      "administrator adds.",
      call. = FALSE
    )
  }

  found[[1L]]$guid
}

# The fixtures of Connect's replies to the calls that R makes for the visitor's
# key, each with its `status` and its JSON in `body`.
# Where `connect_test_recording` is set, the plumber API of connect-api/ makes
# each call from inside Connect, on its own key, as R makes it on the app's.

# Connect's reply to the listing of the app's integrations, where the app has
# those that `integrations` gives.
associations_fixture <- function(name, integrations) {
  connect_fixture(name, function() {
    recording_associate(integrations())
    recording_text_reply(recording_api_call("associations"))
  })
}

# Connect's reply to the exchange of the visitor's session token, where the app
# has the integrations that `integrations` gives, and the exchange names the
# Visitor API Key integration in `audience` where `audience` is set.
# Where `tamper` is set, the token is one that Connect cannot verify.
# Recording calls the API on the key of the second account, the visitor.
# The first account owns the API.
# Recording checks that the key from the exchange names the second account,
# not the first.
exchange_fixture <- function(name, integrations, audience = FALSE,
                             tamper = FALSE) {
  connect_fixture(name, function() {

    recording_associate(integrations())

    res <- recording_api_call(
      "exchange",
      audience = if (audience) recording_key_integration(),
      tamper = if (tamper) "true"
    )

    if (identical(res$exchange$status, 200L) &&
          !identical(res$user, connect_test_users$b$username)) {
      stop(
        "The key that Connect gave names another user than the visitor, the ",
        "second account."
      )
    }

    recording_text_reply(res$exchange)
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

reply_associations_none <- function() {
  associations_fixture("associations_none", no_integration)
}

reply_associations_visitor_key <- function() {
  associations_fixture("associations_visitor_key", visitor_key_alone)
}

reply_associations_two <- function() {
  associations_fixture("associations_two", two_integrations)
}

# Connect's reply to the listing of the app's integrations on a key that it
# does not know.
reply_associations_refused <- function() {
  connect_fixture("associations_refused", function() {
    recording_call(
      "GET", "v1", "content", recording_api(), "oauth", "integrations",
      "associations",
      key = "not-a-key"
    )
  })
}

reply_exchange_visitor_key <- function() {
  exchange_fixture("exchange_visitor_key", visitor_key_alone)
}

reply_exchange_audience <- function() {
  exchange_fixture("exchange_audience", two_integrations, audience = TRUE)
}

reply_exchange_refused <- function() {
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

# The tests of the Connect backend call its operations through R's endpoint,
# as the client does, for a visitor whose key the process keeps already, so
# that no operation exchanges a session token.
# Each test runs against a fixture of the calls that R makes to Connect and of
# Connect's replies, which a run of the tests against a Connect server records
# if `connect_test_recording` is set (see `connect_fixture()`).
# Recording calls Connect on the key of the visitor's account, the first
# account's unless the test makes the second account the visitor.

# The context of a test's operations, for the duration of the frame `env`:
# the function of the Connect backend's endpoint in `endpoint`, the visitor's
# username in `owner`, and the username of the other account in `other`.
# The visitor is the account `visitor`, `a` or `b`.
# Against the server, if `live` is set, the visitor calls Connect on the key of
# that account.
# Against a fixture, the visitor is user_a or user_b, on the key
# `visitor-key`, and Connect runs at `https://connect.example.com`, as in
# `local_connect()`.
local_connect_context <- function(live, tag = NULL, visitor = "a",
                                  env = parent.frame()) {

  local_visitor_keys(env)

  accounts <- c(visitor, setdiff(c("a", "b"), visitor))

  if (live) {
    key <- recording_key(visitor)
    usernames <- chr_xtr(connect_test_users[accounts], "username")
  } else {
    withr::local_envvar(
      CONNECT_SERVER = "https://connect.example.com",
      CONNECT_API_KEY = "content-key",
      CONNECT_CONTENT_GUID = content_guid(),
      .local_envir = env
    )
    key <- "visitor-key"
    usernames <- paste0("user_", accounts)
  }

  assign("session-token", key, envir = visitor_keys)

  connect_context("session-token", usernames[[1L]], usernames[[2L]], tag)
}

# The context of the operations of the account `account`, `a` or `b`, on that
# account's own key.
# The process keeps this key beside the visitor's key.
# With this context, the setup of a test makes the records of either account
# while recording.
recording_context <- function(account) {

  token <- paste0("session-token-", account)
  assign(token, recording_key(account), envir = visitor_keys)

  connect_context(
    token,
    connect_test_users[[account]][["username"]],
    connect_test_users[[setdiff(c("a", "b"), account)]][["username"]]
  )
}

# The context of the operations of the user `owner`, on the key that the
# process keeps under the session token `token`.
# The context also holds the username of the other account, `other`.
connect_context <- function(token, owner, other, tag = NULL) {

  session <- fake_session( # nolint: object_usage_linter.
    user = owner,
    token = token
  )
  operations <- connect_operations(session, tag)

  list(
    endpoint = function(req) serve_operation(operations, req),
    owner = owner,
    other = other
  )
}

# Runs `run`, a function of a test's context (see `local_connect_context()`)
# that calls the operations of the Connect backend, against the fixture
# `name`, and gives what `run` gives.
# The fixture holds each call that R made to Connect, in order: its method,
# its URL without the server's address, its body, and the status, the content
# type and the body of Connect's reply.
# The visitor is the account `visitor`, `a` or `b`.
# When the function records the fixture, it first takes these steps:
# 1. It deletes the records of the keys `keys` that either account owns.
# 2. It runs `setup`, a function of the context.
# 3. It runs `run` against the server, and records the fixture.
# Then, as without recording, it runs `run` against the fixture, which R's
# calls have to match (see `replay_connect_calls()`), so that the test checks
# what the fixture gives in either case.
# After a recording, it deletes the records of the keys `keys` again as the
# calling test ends.
with_connect_calls <- function(name, run, keys = character(), tag = NULL,
                               setup = NULL, visitor = "a",
                               env = parent.frame()) {

  connect_fixture(
    name,
    function() {

      recording_delete_records(keys)

      ctx <- local_connect_context(live = TRUE, tag = tag, visitor = visitor)

      if (!is.null(setup)) {
        setup(ctx)
      }

      record_connect_calls(ctx, run, keys)
    },
    cleanup = function() recording_delete_records(keys),
    envir = env,
    round = FALSE
  )

  replay_connect_calls(connect_calls(name), run, tag, visitor)
}

# The calls of the fixture `name`, as `with_connect_calls()` records them.
# The test skips if the fixture is missing.
connect_calls <- function(name) {

  path <- testthat::test_path("_fixtures", "connect", paste0(name, ".json"))

  if (!file.exists(path)) {
    testthat::skip(paste0("Connect fixture '", name, "' not found"))
  }

  jsonlite::unserializeJSON(readLines(path, warn = FALSE))
}

# The calls of the fixture add_version, up to the end of the deploy of its
# version, without those of the record_versions that follows it.
add_version_calls <- function() {
  calls <- connect_calls("add_version")
  tasks <- startsWith(call_paths(calls), "GET /__api__/v1/tasks/")
  calls[seq_len(max(which(tasks)))]
}

# The calls of an add_version, as `add_renamed()` makes them, whose deploy
# fails after R set the title: Connect's task of the deploy fails, and R
# deletes the bundle.
failed_deploy_calls <- function() {

  recorded <- add_version_calls()
  item <- recorded[[1L]]$reply[[1L]]
  bundle <- recorded[[3L]]$reply$id

  calls <- change_reply(recorded, length(recorded), function(x) {
    x$code <- 1L
    x$error <- "The bundle holds no index.html."
    x
  })

  c(
    calls,
    list(
      built_call(
        "DELETE",
        paste0("/__api__/v1/content/", item$guid, "/bundles/", bundle),
        status = 204L
      )
    )
  )
}

# Runs `run` with the context `ctx` against the server, and gives each call
# that R made, with Connect's reply.
# The replies keep only the test's own records, accounts, group and tags (see
# `own_replies()`), so that no fixture names another account, another content
# item, another group or another tag.
# R gets the replies as the fixture holds them.
record_connect_calls <- function(ctx, run, keys) {

  recorded <- new.env(parent = emptyenv())
  recorded$calls <- list()

  httr2::local_mocked_responses(
    function(req) {

      call <- own_replies(
        recorded_call(req, httr2::req_perform(req, mock = NULL)),
        keys
      )

      recorded$calls <- c(recorded$calls, list(call))

      connect_call_response(call)
    }
  )

  run(ctx)

  normalize_calls(recorded$calls)
}

# Runs `run` against the calls `calls`, as a fixture holds them, for the
# visitor `visitor`, `a` or `b`, and gives what `run` gives.
# R's calls have to be those of `calls`, in order, each with the same method,
# URL and body, and each on the key that the process keeps for the visitor.
# Each call gets the reply of its counterpart in `calls`.
replay_connect_calls <- function(calls, run, tag = NULL, visitor = "a") {

  ctx <- local_connect_context(live = FALSE, tag = tag, visitor = visitor)

  replay <- new.env(parent = emptyenv())
  replay$n <- 0L
  replay$problems <- character()

  httr2::local_mocked_responses(
    function(req) {

      replay$n <- replay$n + 1L
      problem <- call_problem(calls, replay$n, req)

      if (not_null(problem)) {
        replay$problems <- c(replay$problems, problem)
        stop(problem, call. = FALSE)
      }

      connect_call_response(calls[[replay$n]])
    }
  )

  value <- run(ctx)

  if (replay$n < length(calls)) {
    replay$problems <- c(
      replay$problems,
      paste0("R made ", replay$n, " of the ", length(calls), " calls.")
    )
  }

  if (length(replay$problems)) {
    testthat::fail(paste(replay$problems, collapse = "\n"))
  } else {
    testthat::succeed()
  }

  value
}

# What is wrong with R's call `req`, the `n`-th, against the calls `calls`,
# or `NULL` if it matches its counterpart.
call_problem <- function(calls, n, req) {

  sent <- paste(httr2::req_get_method(req), call_url(req))

  if (n > length(calls)) {
    return(paste0("R makes a call beyond those of the fixture: ", sent))
  }

  call <- calls[[n]]
  expected <- paste(call$method, call$url)

  if (!identical(sent, expected)) {
    return(
      paste0("R's call ", n, " is ", sent, ", but the fixture's is ", expected)
    )
  }

  if (!identical(call_body(req), call$body)) {
    return(paste0("R's call ", n, ", ", sent, ", sends another body"))
  }

  auth <- httr2::req_get_headers(req, "reveal")[["Authorization"]]

  if (!identical(auth, paste("Key", visitor_keys[["session-token"]]))) {
    return(paste0("R's call ", n, ", ", sent, ", carries another key"))
  }

  NULL
}

# R's call `req` and Connect's reply `resp`, as a fixture holds them.
recorded_call <- function(req, resp) {

  type <- if (httr2::resp_has_body(resp)) httr2::resp_content_type(resp)

  if (!is_text(type)) {
    type <- ""
  }

  reply <- if (identical(type, "application/json")) {
    jsonlite::parse_json(httr2::resp_body_string(resp))
  } else if (httr2::resp_has_body(resp)) {
    httr2::resp_body_string(resp)
  }

  list(
    method = httr2::req_get_method(req),
    url = call_url(req),
    body = call_body(req),
    status = httr2::resp_status(resp),
    type = type,
    reply = reply
  )
}

# The URL of the call `req` without the server's address.
call_url <- function(req) {
  sub("^[a-z]+://[^/]+", "", httr2::req_get_url(req))
}

# The body of the call `req`: its JSON as R gives it, or for a bundle, the
# names of the files that it holds, in their order.
call_body <- function(req) {
  switch(
    httr2::req_get_body_type(req),
    empty = NULL,
    file = list(
      files = utils::untar(httr2::req_get_body(req), list = TRUE,
                           tar = "internal")
    ),
    httr2::req_get_body(req)
  )
}

# Connect's reply to the call `call`, as httr2 gives it.
connect_call_response <- function(call) {

  if (is.null(call$reply)) {
    return(httr2::response(call$status))
  }

  text <- if (identical(call$type, "application/json")) {
    jsonlite::toJSON(call$reply, auto_unbox = TRUE, null = "null", digits = NA)
  } else {
    call$reply
  }

  httr2::response(
    call$status,
    headers = list(`Content-Type` = call$type),
    body = charToRaw(enc2utf8(as.character(text)))
  )
}

# The call `call` with only the test's own items in Connect's reply, if it
# lists them: the content items of the keys `keys` that either account owns,
# the users of the two accounts, the group `fixture_group()`, and the tags on
# the path of `fixture_tag()`.
# A page of a listing keeps Connect's `total`, less the items that it leaves
# out, so that R reads the pages that follow.
# R stops at a page that keeps no item, as at an empty page.
own_replies <- function(call, keys) {

  accounts <- chr_xtr(connect_test_users, "guid")
  path <- sub("\\?.*$", "", call$url)

  own_item <- function(x) {
    isTRUE(x[["owner_guid"]] %in% accounts) && isTRUE(x[["name"]] %in% keys)
  }

  own_user <- function(x) isTRUE(x[["guid"]] %in% accounts)
  own_group <- function(x) identical(x[["name"]], fixture_group())

  own_tag <- function(tags) {

    ids <- NULL
    tag <- find_tag(tags, fixture_tag())

    while (not_null(tag)) {
      ids <- c(ids, tag[["id"]])
      tag <- Find(function(x) identical(x[["id"]], tag[["parent_id"]]), tags)
    }

    function(x) isTRUE(x[["id"]] %in% ids)
  }

  if (is.list(call$reply) && is.null(names(call$reply))) {

    keep <- switch(
      path,
      `/__api__/v1/content` = own_item,
      `/__api__/v1/tags` = own_tag(call$reply),
      NULL
    )

    if (not_null(keep)) {
      call$reply <- Filter(keep, call$reply)
    }
  }

  keep <- switch(
    path,
    `/__api__/v1/search/content` = own_item,
    `/__api__/v1/users` = own_user,
    `/__api__/v1/groups` = own_group,
    NULL
  )

  if (not_null(keep) && is.list(call$reply[["results"]])) {

    listed <- call$reply[["results"]]
    call$reply[["results"]] <- Filter(keep, listed)

    if (is_number(call$reply[["total"]])) {
      call$reply[["total"]] <- call$reply[["total"]] -
        (length(listed) - length(call$reply[["results"]]))
    }
  }

  call
}

# The calls `calls` with the ids of Connect's tasks numbered as `task-1` and
# on, and the time of each save in a `data.txt` set to 2020-01-01, so that a
# second recording changes as little as it can.
normalize_calls <- function(calls) {

  tasks <- character()

  for (call in calls) {
    if (is.list(call$reply) && is_string(call$reply[["task_id"]])) {
      tasks <- union(tasks, call$reply[["task_id"]])
    }
  }

  for (i in seq_along(tasks)) {
    calls <- replace_text(calls, tasks[i], paste0("task-", i), fixed = TRUE)
  }

  replace_text(
    calls,
    "created: [0-9]{8}T[0-9]{6}Z",
    "created: 20200101T000000Z"
  )
}

# The list `x` with `pattern` replaced in each string that it holds.
replace_text <- function(x, pattern, replacement, ...) {

  if (is.character(x)) {
    return(gsub(pattern, replacement, x, ...))
  }

  if (is.list(x)) {
    x[] <- lapply(x, replace_text, pattern, replacement, ...)
  }

  x
}

# Each call of `calls` as its method and its URL, with each GUID as `{guid}`,
# each id of a bundle, a permission, a tag or a task as `{id}`, and the time
# that a query carries as is.
call_paths <- function(calls) {

  urls <- chr_xtr(calls, "url")
  urls <- gsub("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",
               "{guid}", urls)
  urls <- gsub("/(task-)?[0-9]+(/|\\?|$)", "/{id}\\2", urls)
  urls <- gsub("_rev[0-9]+/", "_rev{id}/", urls)

  paste(chr_xtr(calls, "method"), urls)
}

# Deletes the content items named by the keys `keys` that either account owns,
# each on its owner's key, as recording cleans up the records of a test.
recording_delete_records <- function(keys) {

  for (account in names(connect_test_users)) {

    api_key <- recording_key(account)

    for (key in keys) {

      found <- recording_call(
        "GET", "v1", "content",
        query = list(name = key),
        key = api_key
      )

      if (found$status != 200L || !is.null(names(found$body))) {
        next
      }

      for (item in found$body) {
        if (identical(item$owner_guid, connect_test_users[[account]]$guid)) {
          recording_call("DELETE", "v1", "content", item$guid, key = api_key)
        }
      }
    }
  }
}

# The fixture's calls `calls`, with the reply of the call at the position
# `i` changed by the function `change`, as a test builds Connect's reply to a
# case that recording cannot make.
change_reply <- function(calls, i, change) {
  calls[[i]]$reply <- change(calls[[i]]$reply)
  calls
}

# A call that R makes to Connect, with Connect's reply `reply`, as a test
# builds it from Connect's API description if recording cannot make it.
built_call <- function(method, url, reply = NULL, status = 200L, body = NULL,
                       type = if (is.null(reply)) "" else "application/json") {
  list(
    method = method,
    url = url,
    body = body,
    status = status,
    type = type,
    reply = reply
  )
}

# Writes the pin `name` with pins itself, on the first account's key, as
# another package writes a pin, which carries no record tag.
# Its cache goes into a temporary directory.
recording_pin_write <- function(name) {

  withr::local_options(pins.quiet = TRUE)

  board <- pins::board_connect(
    auth = "manual",
    server = Sys.getenv("CONNECT_SERVER"),
    key = recording_key("a"),
    cache = withr::local_tempdir()
  )

  pins::pin_write(board, list(answer = 42L), name, type = "json")
}

# A setup that makes the record sales-review as the account `owner`, `a` or
# `b`, and shares it with the other account.
# The other account becomes a collaborator if `writable` holds, and a viewer
# otherwise.
# If `group_viewer` holds, the setup also shares the record with the group
# `fixture_group()`, as a viewer.
shared_setup <- function(owner = "a", writable = FALSE, group_viewer = FALSE) {
  function(ctx) {

    as_owner <- recording_context(owner)
    created <- create_example(as_owner) # nolint: object_usage_linter.

    share <- function(principal, group, writable) {
      storage_reply( # nolint: object_usage_linter.
        as_owner,
        "share",
        owner = created$owner,
        key = created$key,
        principal = principal,
        group = group,
        writable = writable
      )
    }

    other <- setdiff(c("a", "b"), owner)
    share(connect_test_users[[other]]$guid, FALSE, writable)

    if (group_viewer) {
      share(recording_group(), TRUE, FALSE)
    }
  }
}

# The GUID of the group `fixture_group()` on the server.
recording_group <- function() {

  groups <- recording_check(
    recording_call(
      "GET", "v1", "groups",
      query = list(prefix = fixture_group())
    ),
    200L,
    "find its group"
  )

  found <- Filter(
    function(x) identical(x$name, fixture_group()),
    groups$body$results
  )

  if (!length(found)) {
    stop(
      "Recording needs the group ", fixture_group(), " on the server, which ",
      "an administrator creates.",
      call. = FALSE
    )
  }

  found[[1L]]$guid
}
