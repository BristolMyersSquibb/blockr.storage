# Connect's answer of the status `status`, with its error `{ code, error }`
# if `code` is given, or else the text `text`.
connect_answer <- function(status, code = NULL, error = NULL, text = "") {

  if (is.null(code)) {
    return(
      httr2::response(
        status,
        headers = list(`Content-Type` = "text/plain"),
        body = charToRaw(text)
      )
    )
  }

  httr2::response(
    status,
    headers = list(`Content-Type` = "application/json"),
    body = charToRaw(
      jsonlite::toJSON(
        list(code = code, error = error, payload = NULL),
        auto_unbox = TRUE,
        null = "null"
      )
    )
  )
}

test_that("connect_fail maps Connect's answers to the storage API's failures", {

  cases <- list(
    not_found = connect_answer(404L, 4L, "The object does not exist."),
    not_found = connect_answer(404L, text = "404 page not found"),
    forbidden = connect_answer(403L, 22L, "You don't have permission."),
    unauthorized = connect_answer(401L, 24L, "Invalid API key."),
    key_taken = connect_answer(409L, 26L, "An object with that name exists."),
    invalid_key = connect_answer(400L, 5L, "Application name must be ...")
  )

  for (code in names(cases)) {

    err <- expect_error(
      connect_fail(cases[[code]], "list the workflows"),
      class = "storage_failure"
    )

    expect_identical(err$code, code)
  }

  err <- expect_error(
    connect_fail(cases[[1L]], "list the workflows"),
    class = "storage_failure"
  )

  expect_identical(
    conditionMessage(err),
    paste(
      "Posit Connect refused to list the workflows, and answered with the",
      "status 404: The object does not exist."
    )
  )

  err <- expect_error(
    connect_fail(cases[[2L]], "list the workflows", not_found = "Gone."),
    class = "storage_failure"
  )

  expect_identical(conditionMessage(err), "Gone.")
})

test_that("connect_fail gives failed for any other answer", {

  answers <- list(
    connect_answer(409L, 1L, "A conflict."),
    connect_answer(400L, 3L, "The requested GUID is invalid."),
    connect_answer(400L, 34L, "The owner cannot be added."),
    connect_answer(500L, text = "Internal Server Error"),
    connect_answer(502L)
  )

  for (resp in answers) {

    err <- expect_error(
      connect_fail(resp, "list the workflows"),
      class = "storage_failure"
    )

    expect_identical(err$code, "failed")
  }

  err <- expect_error(
    connect_fail(answers[[2L]], "list the workflows"),
    class = "storage_failure"
  )

  expect_identical(
    conditionMessage(err),
    paste(
      "Posit Connect failed to list the workflows, and answered with the",
      "status 400: The requested GUID is invalid."
    )
  )

  err <- expect_error(
    connect_fail(answers[[5L]], "list the workflows"),
    class = "storage_failure"
  )

  expect_identical(
    conditionMessage(err),
    paste(
      "Posit Connect failed to list the workflows, and answered with the",
      "status 502."
    )
  )
})

test_that("connect_time gives each of Connect's times in UTC", {

  expect_identical(
    connect_time(
      c(
        "2026-12-04T15:32:08+01:00",
        "2026-12-04T14:32:08Z",
        "2026-12-04T09:32:08.123456-05:00",
        "2026-12-04T14:32:08.5Z",
        "2026-12-04T20:02:08+0530"
      )
    ),
    rep("2026-12-04T14:32:08Z", 5L)
  )
})

test_that("connect_env refuses a variable that Connect did not set", {

  withr::local_envvar(CONNECT_SERVER = NA)

  expect_error(connect_env("CONNECT_SERVER"), class = "storage_connect_unset")
})
