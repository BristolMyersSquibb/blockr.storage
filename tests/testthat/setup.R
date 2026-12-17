# Records the fixtures of Connect's replies if the environment variable
# `RECORD_CONNECT_FIXTURES` is `true` (see helper-connect.R).
# If it is unset or `false`, the tests replay the fixtures, even if
# `CONNECT_SERVER`, `CONNECT_API_KEY_A` and `CONNECT_API_KEY_B` are set.
# A recording needs these three variables to name a Connect server and the
# keys of two accounts on it.
# The run stops if one of them is not set.
# The recording deploys an API to the server, and deletes it as the run ends.
# It replaces the server's address, and each account's username, GUID, email,
# first and last names and its id at the sign-in provider with those of the
# fixtures: user_a's for the first account and user_b's for the second.
# Both first names become User, and the run stops if the two accounts share
# another of these values.
record <- Sys.getenv("RECORD_CONNECT_FIXTURES")
recording <- nzchar(record) && as.logical(record)

if (is.na(recording)) {
  stop(
    "RECORD_CONNECT_FIXTURES is \"", record, "\", which is neither true nor ",
    "false.",
    call. = FALSE
  )
}

if (recording) {

  connect_vars <- Sys.getenv(
    c("CONNECT_SERVER", "CONNECT_API_KEY_A", "CONNECT_API_KEY_B")
  )

  unset <- names(connect_vars)[!nzchar(connect_vars)]

  if (length(unset)) {
    stop(
      "RECORD_CONNECT_FIXTURES is true, but recording needs ",
      paste_enum(unset, quotes = ""), ", which ",
      if (length(unset) == 1L) "is" else "are", " not set.",
      call. = FALSE
    )
  }

  users <- lapply(
    c(a = "CONNECT_API_KEY_A", b = "CONNECT_API_KEY_B"),
    function(var) {
      recording_check(
        recording_call("GET", "v1", "user", key = connect_vars[[var]]),
        200L,
        paste("read the account of", var)
      )$body
    }
  )

  fixture_account <- function(user, account) {

    fixture <- c(
      username = paste0("user_", account),
      email = paste0("user_", account, "@example.com"),
      first_name = "User",
      last_name = toupper(account),
      external_id = paste0("user-", account)
    )

    fixture <- set_names(
      fixture,
      chr_ply(user[names(fixture)], coal, "", fail_all = FALSE)
    )

    fixture[nzchar(names(fixture)) & !duplicated(names(fixture))]
  }

  accounts <- c(fixture_account(users$a, "a"), fixture_account(users$b, "b"))

  if (any(lengths(lapply(split(accounts, names(accounts)), unique)) > 1L)) {
    stop(
      "The two accounts share a username, an email, a last name or an id at ",
      "the sign-in provider, which the fixtures replace with a value of each ",
      "account's own.",
      call. = FALSE
    )
  }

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
      accounts,
      set_names(
        c(
          "00000000-0000-4000-a000-000000000001",
          "00000000-0000-4000-a000-000000000002"
        ),
        chr_xtr(users, "guid")
      )
    ),
    envir = helpers
  )

  assign("connect_test_users", users, envir = helpers)
  assign("connect_test_recording", TRUE, envir = helpers)
}
