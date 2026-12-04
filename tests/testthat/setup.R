# Records the fixtures of Connect's replies where `CONNECT_SERVER` and
# `CONNECT_API_KEY_A` name a Connect server and the key of an account on it
# (see helper-connect.R).
# The recording deploys an API to the server, and deletes it as the run ends.
# It replaces the server's address, the GUID of the server's Visitor API Key
# integration, and the account's username, GUID, email, first and last names
# and its id at the sign-in provider with those of the fixtures.
connect_vars <- Sys.getenv(c("CONNECT_SERVER", "CONNECT_API_KEY_A"))

if (all(nzchar(connect_vars))) {

  me <- recording_check(
    recording_call("GET", "v1", "user"),
    200L,
    "read the account of CONNECT_API_KEY_A"
  )$body

  integration <- recording_key_integration()

  # The flags go to the environment of the helpers, which pkgload sources into
  # another environment than the one that this file runs in.
  helpers <- environment(connect_fixture)

  account <- c(
    username = "user_a",
    email = "user_a@example.com",
    first_name = "User",
    last_name = "A",
    external_id = "user-a"
  )

  account <- set_names(
    account,
    chr_ply(me[names(account)], coal, "", fail_all = FALSE)
  )

  account <- account[nzchar(names(account)) & !duplicated(names(account))]

  assign(
    "connect_test_substitutions",
    c(
      set_names(
        "connect.example.com",
        sub("^https?://([^/]+).*$", "\\1", connect_vars[["CONNECT_SERVER"]])
      ),
      account,
      set_names("00000000-0000-4000-a000-000000000001", me$guid),
      set_names("00000000-0000-4000-c000-000000000002", integration)
    ),
    envir = helpers
  )

  assign("connect_test_me", me, envir = helpers)
  assign("connect_test_integration", integration, envir = helpers)
  assign("connect_test_recording", TRUE, envir = helpers)
}
