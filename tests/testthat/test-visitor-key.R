test_that("backend fails where Connect associates no integration", {

  associations <- reply_associations_none()

  expect_identical(associations$status, 200L)
  expect_length(associations$body, 0L)

  local_storage_options(pins = "connect", connect = TRUE)
  local_visitor_keys()

  sent <- local_connect(associations)
  session <- fake_session(user = "user_a", token = "session-token")

  expect_error(
    send_backend(plugin_requests(new_record_storage_plugin()), session),
    "Visitor API Key integration",
    fixed = TRUE,
    class = "storage_integration_missing"
  )
  expect_length(sent$requests, 1L)
  expect_connect_call(sent$requests[[1L]], "GET", associations_path())
  expect_length(ls(session$endpoints), 0L)
  expect_length(ls(visitor_keys, all.names = TRUE), 0L)
})

test_that("backend fails where the visitor is not signed in", {

  associations <- reply_associations_visitor_key()

  local_storage_options(pins = "connect", connect = TRUE)
  local_visitor_keys()

  sent <- local_connect(associations)
  session <- fake_session(token = "session-token")

  expect_error(
    send_backend(plugin_requests(new_record_storage_plugin()), session),
    "not signed in",
    fixed = TRUE,
    class = "storage_sign_in_missing"
  )
  expect_length(sent$requests, 1L)
  expect_length(ls(session$endpoints), 0L)
  expect_length(ls(visitor_keys, all.names = TRUE), 0L)
})

test_that("backend exchanges the session token for a key, and keeps it", {

  associations <- reply_associations_visitor_key()
  exchange <- reply_exchange_visitor_key()

  expect_length(associations$body, 1L)
  expect_identical(
    associations$body[[1L]]$oauth_integration_template,
    "connect"
  )
  expect_identical(exchange$status, 200L)
  expect_identical(
    exchange$body$issued_token_type,
    "urn:posit:connect:api-key"
  )

  local_storage_options(pins = "connect", connect = TRUE)
  local_visitor_keys()

  sent <- local_connect(associations, exchange)
  session <- fake_session(user = "user_a", token = "session-token")

  expect_identical(
    send_backend(plugin_requests(new_record_storage_plugin()), session),
    list(backend = "connect", url = endpoint_url())
  )
  expect_identical(ls(session$endpoints), endpoint_name())

  expect_length(sent$requests, 2L)
  expect_connect_call(sent$requests[[1L]], "GET", associations_path())
  expect_connect_call(
    sent$requests[[2L]],
    "POST",
    "v1/oauth/integrations/credentials"
  )
  expect_identical(httr2::req_get_body_type(sent$requests[[2L]]), "form")
  expect_identical(
    form_fields(sent$requests[[2L]]),
    list(
      grant_type = "urn:ietf:params:oauth:grant-type:token-exchange",
      subject_token_type = "urn:posit:connect:user-session-token",
      subject_token = "session-token",
      requested_token_type = "urn:posit:connect:api-key"
    )
  )

  expect_identical(ls(visitor_keys, all.names = TRUE), "session-token")
  expect_identical(visitor_keys[["session-token"]], exchange$body$access_token)
})

test_that("backend exchanges each session token once for each process", {

  associations <- reply_associations_visitor_key()
  exchange <- reply_exchange_visitor_key()

  local_storage_options(pins = "connect", connect = TRUE)
  local_visitor_keys()

  sent <- local_connect(
    associations, exchange,
    associations,
    associations, exchange
  )
  reqs <- plugin_requests(new_record_storage_plugin())

  first <- send_backend(reqs, fake_session(user = "user_a", token = "token-a"))

  expect_identical(first$backend, "connect")
  expect_length(sent$requests, 2L)

  expect_identical(
    send_backend(reqs, fake_session(user = "user_a", token = "token-a")),
    first
  )
  expect_length(sent$requests, 3L)

  send_backend(reqs, fake_session(user = "user_b", token = "token-b"))

  expect_length(sent$requests, 5L)
  expect_identical(
    form_fields(sent$requests[[5L]])$subject_token,
    "token-b"
  )
  expect_identical(
    sort(ls(visitor_keys, all.names = TRUE)),
    c("token-a", "token-b")
  )
})

test_that("the exchange names the integration where the app has others", {

  associations <- reply_associations_two()
  exchange <- reply_exchange_audience()

  expect_length(associations$body, 2L)
  expect_identical(exchange$status, 200L)

  integration <- Filter(
    function(x) identical(x$oauth_integration_template, "connect"),
    associations$body
  )

  expect_length(integration, 1L)

  local_storage_options(pins = "connect", connect = TRUE)
  local_visitor_keys()

  sent <- local_connect(associations, exchange)
  session <- fake_session(user = "user_a", token = "session-token")

  expect_identical(
    send_backend(plugin_requests(new_record_storage_plugin()), session),
    list(backend = "connect", url = endpoint_url())
  )
  expect_identical(
    form_fields(sent$requests[[2L]])$audience,
    integration[[1L]]$oauth_integration_guid
  )
  expect_identical(visitor_keys[["session-token"]], exchange$body$access_token)
})

test_that("visitor_key() takes the key that the process keeps", {

  associations <- reply_associations_visitor_key()
  exchange <- reply_exchange_visitor_key()

  local_visitor_keys()

  sent <- local_connect(associations, exchange)
  session <- fake_session(user = "user_a", token = "session-token")

  expect_identical(visitor_key(session), exchange$body$access_token)
  expect_length(sent$requests, 2L)
  expect_connect_call(sent$requests[[1L]], "GET", associations_path())

  expect_identical(visitor_key(session), exchange$body$access_token)
  expect_length(sent$requests, 2L)
})

test_that("backend fails where Connect gives no key, and keeps none", {

  associations <- reply_associations_visitor_key()
  refused <- reply_exchange_refused()

  expect_identical(refused$status, 400L)

  local_storage_options(pins = "connect", connect = TRUE)
  local_visitor_keys()

  sent <- local_connect(associations, refused)
  session <- fake_session(user = "user_a", token = "session-token")

  err <- expect_error(
    send_backend(plugin_requests(new_record_storage_plugin()), session),
    class = "storage_failure"
  )

  expect_identical(err$code, "unauthorized")
  expect_identical(
    conditionMessage(err),
    paste(
      "Posit Connect gave no key for the visitor's session token, and",
      "answered with the status 400: Invalid subject_token."
    )
  )
  expect_length(sent$requests, 2L)
  expect_length(ls(session$endpoints), 0L)
  expect_length(ls(visitor_keys, all.names = TRUE), 0L)
})

test_that("visitor_key() fails where Connect passes no session token", {

  local_visitor_keys()

  sent <- local_connect()

  err <- expect_error(
    visitor_key(fake_session(user = "user_a")),
    class = "storage_failure"
  )

  expect_identical(err$code, "unauthorized")
  expect_length(sent$requests, 0L)
})

test_that("backend fails where Connect refuses to list the integrations", {

  refused <- reply_associations_refused()

  expect_identical(refused$status, 401L)

  local_storage_options(pins = "connect", connect = TRUE)
  local_visitor_keys()

  local_connect(refused)
  session <- fake_session(user = "user_a", token = "session-token")

  err <- expect_error(
    send_backend(plugin_requests(new_record_storage_plugin()), session),
    class = "storage_failure"
  )

  expect_identical(err$code, "failed")
  expect_match(
    conditionMessage(err),
    paste0("the status 401: ", refused$body$error),
    fixed = TRUE
  )
  expect_length(ls(visitor_keys, all.names = TRUE), 0L)
})

test_that("backend fails where Connect sets none of its variables", {

  local_storage_options(pins = "connect", connect = TRUE)

  sent <- local_connect()
  reqs <- plugin_requests(new_record_storage_plugin())

  for (var in c("CONNECT_SERVER", "CONNECT_API_KEY", "CONNECT_CONTENT_GUID")) {
    withr::with_envvar(
      set_names(NA, var),
      expect_error(
        send_backend(reqs, fake_session(user = "user_a", token = "token")),
        var,
        fixed = TRUE,
        class = "storage_connect_unset"
      )
    )
  }

  expect_length(sent$requests, 0L)
})

test_that("backend fails outside a Shiny session on Connect", {

  local_storage_options(pins = "connect", connect = TRUE)

  sent <- local_connect()

  expect_error(
    plugin_requests(new_record_storage_plugin())$backend(),
    class = "storage_session_missing"
  )
  expect_length(sent$requests, 0L)
})
