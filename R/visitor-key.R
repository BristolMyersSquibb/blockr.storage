# The visitor's key on Posit Connect, as the section The visitor's key of The
# Connect backend has it
# (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.2).
# On Connect, where the blockr option `pins_backend` is "connect", R serves the
# storage API with the visitor's own key of Connect's API, so that each
# visitor saves under their own account.
# R gets that key by exchanging the visitor's session token for it, once for
# each R process, and keeps it in that process, under the token.
# No reply carries the key, so the browser never holds it.
# R makes each call of the exchange on the content's own key,
# `CONNECT_API_KEY`, at the address that `CONNECT_SERVER` gives, which may be
# one that only R reaches.
# It never falls back to that key for a visitor without one of their own,
# since every visitor would then save under the publisher's account, and list,
# open and overwrite the records of all the others.

# The keys that the process keeps, each under the session token that R
# exchanged for it.
# Connect binds a key to the process that asked for it, and deletes it as the
# process exits, so the keys here go with the process.
visitor_keys <- new.env(parent = emptyenv())

# The function of the request `backend` on Connect, where the blockr option
# `pins_backend` is "connect".
# It takes the steps of the section The visitor's key:
# 1. It lists the integrations that Connect associates with the app, and fails
#    where none is the Visitor API Key integration.
# 2. It fails where Shiny's session names no user.
# 3. It exchanges the visitor's session token for a key, unless the process
#    keeps one under that token already, and replies with the URL of R's
#    endpoint, which serves no operation on Connect yet.
# The option asks for Connect's pins on the visitor's own key, so the request
# fails where R cannot get that key, rather than serving no backend.
connect_backend <- function() {

  session <- request_session()
  integrations <- app_integrations()

  if (is.null(visitor_key_integration(integrations))) {
    blockr_abort(
      "R serves records on Posit Connect with each visitor's own key, which ",
      "a Visitor API Key integration gives, but Connect associates none with ",
      "the app. The app's owner adds it under Integrations in the app's ",
      "Runtime settings, which Connect allows where the app requires a login.",
      class = "storage_integration_missing"
    )
  }

  if (!signed_in(session)) {
    blockr_abort(
      "R serves records on Posit Connect with the visitor's own key, but the ",
      "visitor is not signed in to Connect. An app that requires a login has ",
      "every visitor sign in.",
      class = "storage_sign_in_missing"
    )
  }

  visitor_key(session, exchange_audience(integrations))

  list(backend = "connect", url = register_endpoint(list()))
}

# The visitor's key: the one that the process keeps under the session's token,
# or else the one that R exchanges the token for, which the process then
# keeps.
# R evaluates `audience` only where it exchanges the token, so that its
# default lists the app's integrations only then.
visitor_key <- function(session,
                        audience = exchange_audience(app_integrations())) {

  token <- session_token(session)

  if (is.null(token)) {
    storage_fail(
      "unauthorized",
      "Posit Connect passed no session token of the visitor, which R ",
      "exchanges for the visitor's key."
    )
  }

  key <- visitor_keys[[token]]

  if (is.null(key)) {
    key <- exchange_token(token, audience)
    assign(token, key, envir = visitor_keys)
  }

  key
}

# Exchanges the visitor's session token for a key of Connect's API, through a
# token exchange of RFC 8693 that requests `urn:posit:connect:api-key`, as
# connectapi's `get_oauth_credentials()` makes it.
# The exchange names the Visitor API Key integration in `audience` only where
# the app has other integrations too, since `audience` needs Connect 2025.07.0,
# while the exchange needs 2025.01.0.
exchange_token <- function(token, audience = NULL) {

  req <- httr2::req_body_form(
    connect_request("v1", "oauth", "integrations", "credentials"),
    grant_type = "urn:ietf:params:oauth:grant-type:token-exchange",
    subject_token_type = "urn:posit:connect:user-session-token",
    subject_token = token,
    requested_token_type = "urn:posit:connect:api-key",
    audience = audience
  )

  resp <- httr2::req_perform(req)

  key <- if (httr2::resp_status(resp) == 200L) {
    json_value(httr2::resp_body_raw(resp))[["access_token"]]
  }

  if (!is_text(key)) {
    storage_fail(
      "unauthorized",
      "Posit Connect gave no key for the visitor's session token, and ",
      "answered with ", connect_failure(resp)
    )
  }

  key
}

# The integrations that Connect associates with the app, which
# `CONNECT_CONTENT_GUID` names, each as its association, a list by name.
app_integrations <- function() {

  req <- connect_request(
    "v1", "content", connect_env("CONNECT_CONTENT_GUID"),
    "oauth", "integrations", "associations"
  )

  resp <- httr2::req_perform(req)

  if (httr2::resp_status(resp) != 200L) {
    blockr_abort(
      "Posit Connect refused to list the integrations of the app, and ",
      "answered with {connect_failure(resp)}",
      class = "storage_connect_failed"
    )
  }

  json_value(httr2::resp_body_raw(resp))
}

# The association of the app with the Visitor API Key integration, the one of
# the template `connect`, which gives keys of Connect's own API, among the
# app's `integrations`, or `NULL` where the app has none.
visitor_key_integration <- function(integrations) {
  Find(
    function(x) identical(x[["oauth_integration_template"]], "connect"),
    integrations
  )
}

# The `audience` of the exchange: the GUID of the Visitor API Key integration
# where the app has other integrations too, or `NULL` where it has that one
# alone.
exchange_audience <- function(integrations) {
  if (length(integrations) > 1L) {
    visitor_key_integration(integrations)[["oauth_integration_guid"]]
  }
}

# Whether the visitor is signed in, which Shiny's session tells by the user
# that Connect names in the header `Shiny-Server-Credentials` of the HTTP
# request that opened the session.
signed_in <- function(session) {
  is_text(session$user)
}

# The visitor's session token, which Connect passes in the header
# `Posit-Connect-User-Session-Token` of the HTTP request that opened the
# session, or `NULL` where it passes none.
session_token <- function(session) {

  token <- session$request[["HTTP_POSIT_CONNECT_USER_SESSION_TOKEN"]]

  if (is_text(token)) {
    token
  }
}

# A request to Connect's API, at the path of `...` under `__api__`, on the
# content's own key, at the address that `CONNECT_SERVER` gives.
# R reads every response itself, so that a failure says what Connect answered.
connect_request <- function(...) {

  req <- httr2::request(connect_env("CONNECT_SERVER"))
  req <- httr2::req_url_path_append(req, "__api__", ...)
  req <- httr2::req_headers(
    req,
    Authorization = paste("Key", connect_env("CONNECT_API_KEY"))
  )

  httr2::req_error(req, is_error = function(resp) FALSE)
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

# What Connect answered, for a message: its status, and the error that it
# gives where it gives one.
connect_failure <- function(resp) {

  status <- paste("the status", httr2::resp_status(resp))

  error <- if (httr2::resp_has_body(resp)) {
    tryCatch(
      json_value(httr2::resp_body_raw(resp))[["error"]],
      error = function(e) NULL
    )
  }

  if (is_text(error)) {
    paste0(status, ": ", error)
  } else {
    paste0(status, ".")
  }
}
