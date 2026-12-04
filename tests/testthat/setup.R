# Records the fixtures of Connect's replies where `CONNECT_SERVER` and
# `CONNECT_API_KEY_A` name a Connect server and the key of an account on it
# (see helper-connect.R).
# The recording deploys an API to the server, and deletes it as the run ends.
# It replaces the server's address, and the name and the GUID of the account,
# with those of the fixtures.
connect_vars <- Sys.getenv(c("CONNECT_SERVER", "CONNECT_API_KEY_A"))

if (all(nzchar(connect_vars))) {

  me <- recording_check(
    recording_call("GET", "v1", "user"),
    200L,
    "read the account of CONNECT_API_KEY_A"
  )

  # The flags go to the environment of the helpers, which pkgload sources into
  # another environment than the one that this file runs in.
  helpers <- environment(connect_fixture)

  assign(
    "connect_test_substitutions",
    c(
      set_names(
        "connect.example.com",
        sub("^https?://([^/]+).*$", "\\1", connect_vars[["CONNECT_SERVER"]])
      ),
      set_names("user_a", me$body$username),
      set_names("00000000-0000-4000-a000-000000000001", me$body$guid)
    ),
    envir = helpers
  )

  assign("connect_test_recording", TRUE, envir = helpers)
}
