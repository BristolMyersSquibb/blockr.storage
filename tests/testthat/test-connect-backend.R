# Expects the board of the reply `reply` to be the board of the text `text`.
expect_board <- function(reply, text) {
  testthat::expect_identical(
    jsonlite::toJSON(reply[["board"]], auto_unbox = TRUE),
    jsonlite::toJSON(jsonlite::parse_json(text), auto_unbox = TRUE)
  )
}

# The reply of an operation that replies with no data.
empty_json <- function() {
  set_names(list(), character())
}

test_that("user gives the visitor's username and name", {

  reply <- with_connect_calls("user", function(ctx) storage_reply(ctx, "user"))

  expect_fits(reply, api_reply("user"))
  expect_identical(reply, list(owner = "user_a", name = "User A"))
  expect_identical(call_paths(connect_calls("user")), "GET /__api__/v1/user")
})

test_that("operations fail with unauthorized if Connect refuses the key", {

  res <- with_connect_calls(
    "unauthorized",
    function(ctx) {
      assign("session-token", "not-a-key", envir = visitor_keys)
      storage_call(ctx, "user")
    }
  )

  expect_identical(res$status, api_status("unauthorized"))
  expect_identical(
    res$json$error,
    list(
      code = "unauthorized",
      message = paste(
        "Posit Connect refused to read your account, and answered with the",
        "status 401: Invalid API key. Provide a valid API key to",
        "authenticate."
      )
    )
  )
})

test_that("an operation fails if Connect fails", {

  calls <- connect_calls("user")
  calls[[1L]] <- built_call(
    "GET", "/__api__/v1/user",
    "Internal Server Error",
    status = 500L,
    type = "text/plain"
  )

  res <- replay_connect_calls(calls, function(ctx) storage_call(ctx, "user"))

  expect_storage_failure(
    res,
    "failed",
    paste(
      "Posit Connect failed to read your account, and answered with the",
      "status 500."
    )
  )
})

test_that("capabilities gives every capability, without a call to Connect", {

  reply <- replay_connect_calls(
    list(),
    function(ctx) storage_reply(ctx, "capabilities")
  )

  expect_fits(reply, api_reply("capabilities"))
  expect_identical(
    reply,
    list(
      api = 1L,
      saving = TRUE,
      versioning = TRUE,
      sharing = TRUE,
      visibility = TRUE,
      user_discovery = TRUE,
      group_discovery = TRUE
    )
  )
})

test_that("list_records gives the visitor's records, the latest save first", {

  list_records <- function(ctx) storage_reply(ctx, "list_records")

  reply <- with_connect_calls(
    "list_records",
    list_records,
    keys = c("sales-review", "q3-review"),
    setup = function(ctx) {
      create_example(ctx, "sales-review")
      wait_next_second()
      create_example(ctx, "q3-review", renamed_board("Q3 review"), "Q3 review")
    }
  )

  expect_fits(reply, api_reply("list_records"))
  expect_identical(
    chr_xtr(reply$records, "key"),
    c("q3-review", "sales-review")
  )
  expect_identical(
    chr_xtr(reply$records, "name"),
    c("Q3 review", "Sales review")
  )
  expect_identical(chr_xtr(reply$records, "owner"), c("user_a", "user_a"))
  expect_identical(lgl_xtr(reply$records, "writable"), c(TRUE, TRUE))

  calls <- connect_calls("list_records")

  expect_identical(
    call_paths(calls),
    "GET /__api__/v1/content?include=owner"
  )

  reversed <- change_reply(calls, 1L, rev)

  expect_identical(replay_connect_calls(reversed, list_records), reply)
})

# A content item without a title, as another tool may create one, built from
# the recorded listing.
test_that("list_records names a record by its key if its item has no title", {

  calls <- change_reply(connect_calls("list_records"), 1L, function(items) {
    items[[1L]]["title"] <- list(NULL)
    items
  })

  reply <- replay_connect_calls(
    calls,
    function(ctx) storage_reply(ctx, "list_records")
  )

  expect_identical(
    chr_xtr(reply$records, "name"),
    c("q3-review", "Sales review")
  )
})

# Connect's listing with items of other kinds, built from the recorded items.
test_that("list_records keeps the pins that the visitor may open", {

  calls <- connect_calls("list_records")
  item <- calls[[1L]]$reply[[1L]]

  variant <- function(name, ...) {
    utils::modifyList(item, list(name = name, ...))
  }

  calls <- change_reply(calls, 1L, function(items) {
    c(
      items,
      list(
        variant("shared-review", app_role = "viewer"),
        variant("edited-review", app_role = "editor"),
        variant("hidden-review", app_role = "none"),
        variant("dashboard", content_category = ""),
        variant("never-saved", last_deployed_time = NULL)
      )
    )
  })

  reply <- replay_connect_calls(
    calls,
    function(ctx) storage_reply(ctx, "list_records")
  )

  writable <- set_names(
    lgl_xtr(reply$records, "writable"),
    chr_xtr(reply$records, "key")
  )

  expect_identical(
    writable[sort(names(writable))],
    c(
      `edited-review` = TRUE,
      `q3-review` = TRUE,
      `sales-review` = TRUE,
      `shared-review` = FALSE
    )
  )
})

test_that("list_records searches for the records of the Connect tag", {

  reply <- with_connect_calls(
    "list_records_tag",
    function(ctx) storage_reply(ctx, "list_records"),
    tag = "blockr \"storage\" tests"
  )

  expect_identical(reply, list(records = list()))
  expect_identical(
    call_paths(connect_calls("list_records_tag")),
    paste0(
      "GET /__api__/v1/search/content?q=tag%3A%22blockr%20%5C%22storage",
      "%5C%22%20tests%22&include=owner&page_number=1&page_size=500"
    )
  )
})

# Connect's search in two pages, built from the recorded listing, since the
# server that recording runs on holds no Connect tag.
test_that("list_records reads every page of the search", {

  local_mocked_bindings(connect_page_size = function() 1L)

  items <- connect_calls("list_records")[[1L]]$reply

  page <- function(n) {
    built_call(
      "GET",
      paste0(
        "/__api__/v1/search/content?q=tag%3A%22blockr%22&include=owner",
        "&page_number=", n, "&page_size=1"
      ),
      list(results = items[n], current_page = n, total = 2L)
    )
  }

  reply <- replay_connect_calls(
    list(page(1L), page(2L)),
    function(ctx) storage_reply(ctx, "list_records"),
    tag = "blockr"
  )

  expect_identical(
    chr_xtr(reply$records, "key"),
    c("q3-review", "sales-review")
  )
})

test_that("record_versions gives each version, the latest first", {

  reply <- with_connect_calls(
    "record_versions",
    function(ctx) {
      storage_reply(
        ctx,
        "record_versions",
        owner = ctx$owner,
        key = "sales-review"
      )
    },
    keys = "sales-review",
    setup = record_setup(second = TRUE)
  )

  expect_fits(reply, api_reply("record_versions"))
  expect_length(reply$versions, 2L)

  saved <- chr_xtr(reply$versions, "saved")

  expect_true(saved[[1L]] > saved[[2L]])
  expect_identical(
    call_paths(connect_calls("record_versions")),
    c(
      "GET /__api__/v1/content?name=sales-review&include=owner",
      "GET /__api__/v1/content/{guid}/bundles?page_number=1&page_size=500"
    )
  )
})

test_that("record_versions reads every page of the bundles", {

  local_mocked_bindings(connect_page_size = function() 1L)

  reply <- with_connect_calls(
    "record_versions_pages",
    function(ctx) {
      storage_reply(
        ctx,
        "record_versions",
        owner = ctx$owner,
        key = "sales-review"
      )
    },
    keys = "sales-review",
    setup = record_setup(second = TRUE)
  )

  expect_length(reply$versions, 2L)
  expect_identical(
    call_paths(connect_calls("record_versions_pages")),
    c(
      "GET /__api__/v1/content?name=sales-review&include=owner",
      "GET /__api__/v1/content/{guid}/bundles?page_number=1&page_size=1",
      "GET /__api__/v1/content/{guid}/bundles?page_number=2&page_size=1",
      "GET /__api__/v1/content/{guid}/bundles?page_number=3&page_size=1"
    )
  )
})

test_that("operations on a record that does not exist fail with not_found", {

  args <- list(
    record_versions = list(),
    read_version = list(),
    add_version = list(name = example_name(), board = example_board()),
    delete_version = list(version = "1"),
    delete_record = list(),
    access = list(),
    set_access = list(access = "acl"),
    share = list(
      principal = "00000000-0000-4000-d000-000000000001",
      group = FALSE,
      writable = FALSE
    ),
    unshare = list(principal = "00000000-0000-4000-d000-000000000001")
  )

  res <- with_connect_calls(
    "missing_record",
    function(ctx) {
      lapply(
        set_names(names(args), names(args)),
        function(operation) {
          do.call(
            storage_call,
            c(
              list(ctx, operation, owner = ctx$owner, key = "missing-record"),
              args[[operation]]
            )
          )
        }
      )
    },
    keys = "missing-record"
  )

  for (operation in names(args)) {
    expect_storage_failure(
      res[[operation]],
      "not_found",
      "The workflow missing-record of user_a does not exist."
    )
  }

  expect_identical(
    unique(call_paths(connect_calls("missing_record"))),
    "GET /__api__/v1/content?name=missing-record&include=owner"
  )
})

test_that("read_version reads a version's board from its files", {

  first <- example_board()
  second <- renamed_board("Sales review, second draft")

  reply <- with_connect_calls(
    "read_version",
    function(ctx) {

      read <- function(...) {
        storage_reply(
          ctx,
          "read_version",
          owner = ctx$owner,
          key = "sales.review",
          ...
        )
      }

      latest <- read()

      versions <- storage_reply(
        ctx,
        "record_versions",
        owner = ctx$owner,
        key = "sales.review"
      )$versions

      list(
        latest = latest,
        older = read(version = versions[[2L]]$version),
        versions = versions
      )
    },
    keys = "sales.review",
    setup = function(ctx) {
      created <- create_example(ctx, "sales.review", first)
      wait_next_second()
      storage_reply(
        ctx,
        "add_version",
        owner = created$owner,
        key = "sales.review",
        name = "Sales review, second draft",
        board = second
      )
    }
  )

  expect_fits(reply$latest, api_reply("read_version"))
  expect_board(reply$latest, second)
  expect_board(reply$older, first)
  expect_identical(reply$latest$version, reply$versions[[1L]]$version)
  expect_identical(reply$older$version, reply$versions[[2L]]$version)
  expect_identical(reply$latest$saved, "2020-01-01T00:00:00Z")

  expect_identical(
    call_paths(connect_calls("read_version"))[1:3],
    c(
      "GET /__api__/v1/content?name=sales.review&include=owner",
      "GET /content/{guid}/_rev{id}/data.txt",
      "GET /content/{guid}/_rev{id}/sales.review.json"
    )
  )
})

test_that("read_version fails with not_found for a version of no record", {

  res <- with_connect_calls(
    "read_version_missing",
    function(ctx) {

      read <- function(owner, version) {
        storage_call(
          ctx,
          "read_version",
          owner = owner,
          key = "sales-review",
          version = version
        )
      }

      list(
        other = read("someone-else", "1"),
        bogus = read(ctx$owner, "latest"),
        absent = read(ctx$owner, "999999999")
      )
    },
    keys = "sales-review",
    setup = record_setup()
  )

  expect_storage_failure(
    res$other,
    "not_found",
    "The workflow sales-review of someone-else does not exist."
  )
  expect_storage_failure(
    res$bogus,
    "not_found",
    "The workflow sales-review of user_a has no version latest."
  )
  expect_storage_failure(
    res$absent,
    "not_found",
    "The workflow sales-review of user_a has no version 999999999."
  )
})

test_that("read_version refuses a pin that holds no record", {

  res <- with_connect_calls(
    "read_version_other_pin",
    function(ctx) {
      storage_call(ctx, "read_version", owner = ctx$owner, key = "other-pin")
    },
    keys = "other-pin",
    setup = function(ctx) recording_pin_write("other-pin")
  )

  expect_storage_failure(
    res,
    "not_found",
    "The pin other-pin holds no workflow that blockr.storage can open."
  )
})

test_that("suggest_key makes a key that Connect takes as a name", {

  long <- strrep("Quarterly review ", 6L)
  cut <- "quarterly-review-quarterly-review-quarterly-review-quarterly-rev"

  reply <- with_connect_calls(
    "suggest_key",
    function(ctx) {

      suggest <- function(name) {
        storage_reply(ctx, "suggest_key", name = name)[["key"]]
      }

      c(suggest("Sales review"), suggest("Q3"), suggest(long))
    },
    keys = c("sales-review", "q3-workflow", cut)
  )

  expect_identical(reply, c("sales-review", "q3-workflow", cut))
  expect_identical(
    call_paths(connect_calls("suggest_key"))[1:2],
    c(
      "GET /__api__/v1/user",
      "GET /__api__/v1/content?name=sales-review&include=owner"
    )
  )
})

test_that("suggest_key adds a number to a key that the visitor holds", {

  suggest <- function(ctx) {
    storage_reply(ctx, "suggest_key", name = "Sales review")
  }

  reply <- with_connect_calls(
    "suggest_key_taken",
    suggest,
    keys = c("sales-review", "sales-review-2"),
    setup = record_setup()
  )

  expect_identical(reply, list(key = "sales-review-2"))

  others <- change_reply(connect_calls("suggest_key_taken"), 2L, function(x) {
    x[[1L]]$owner_guid <- "00000000-0000-4000-d000-000000000001"
    x
  })

  expect_identical(
    replay_connect_calls(others[1:2], suggest),
    list(key = "sales-review")
  )
})

test_that("create_record saves the first version of a record", {

  reply <- with_connect_calls(
    "create_record",
    function(ctx) create_example(ctx),
    keys = "sales-review"
  )

  expect_fits(reply, api_reply("create_record"))
  expect_identical(reply$owner, "user_a")
  expect_identical(reply$key, "sales-review")

  calls <- connect_calls("create_record")
  paths <- call_paths(calls)

  expect_identical(
    paths[1:4],
    c(
      "GET /__api__/v1/user",
      "POST /__api__/v1/content",
      "POST /__api__/v1/content/{guid}/bundles",
      "POST /__api__/v1/content/{guid}/deploy"
    )
  )
  expect_true(all(startsWith(paths[-(1:4)], "GET /__api__/v1/tasks/{id}")))

  expect_identical(
    calls[[2L]]$body,
    list(name = "sales-review", title = "Sales review", access_type = "acl")
  )
  expect_identical(
    calls[[3L]]$body,
    list(
      files = c("sales-review.json", "data.txt", "index.html", "manifest.json")
    )
  )
  expect_identical(calls[[4L]]$body, list(bundle_id = reply$version))
})

# A board whose name Connect refuses as a title, built from the recorded save.
test_that("create_record creates nothing if Connect refuses the name", {

  calls <- connect_calls("create_record")[1:2]
  calls[[2L]]$body$title <- "Q3"
  calls[[2L]]$status <- 400L
  calls[[2L]]$reply <- list(
    code = 122L,
    error = "Application title must be between 3 and 1024 characters.",
    payload = NULL
  )

  res <- replay_connect_calls(
    calls,
    function(ctx) {
      storage_call(
        ctx,
        "create_record",
        key = "sales-review",
        name = "Q3",
        board = renamed_board("Q3")
      )
    }
  )

  expect_storage_failure(
    res,
    "invalid",
    paste(
      "Posit Connect takes a board's name of 3 to 1024 characters, so it did",
      "not save the workflow sales-review. Rename the board, then save again."
    )
  )
})

test_that("create_record fails with key_taken for a key of the visitor", {

  res <- with_connect_calls(
    "create_record_taken",
    function(ctx) {
      storage_call(
        ctx,
        "create_record",
        key = "sales-review",
        name = example_name(),
        board = example_board()
      )
    },
    keys = "sales-review",
    setup = record_setup()
  )

  expect_storage_failure(
    res,
    "key_taken",
    paste(
      "A content item of yours on Posit Connect has the name sales-review",
      "already."
    )
  )
})

test_that("create_record fails with invalid_key for a name Connect refuses", {

  res <- with_connect_calls(
    "create_record_invalid",
    function(ctx) {
      lapply(
        c(short = "ab", spaced = "sales review"),
        function(key) {
          storage_call(
            ctx,
            "create_record",
            key = key,
            name = example_name(),
            board = example_board()
          )
        }
      )
    },
    keys = c("ab", "sales review")
  )

  for (case in res) {
    expect_storage_failure(case, "invalid_key")
    expect_match(
      case$json$error$message,
      "between 3 and 64 alphanumeric characters",
      fixed = TRUE
    )
  }
})

test_that("create_record deletes the record if the Connect tag is missing", {

  res <- with_connect_calls(
    "create_record_tag_missing",
    function(ctx) {
      storage_call(
        ctx,
        "create_record",
        key = "sales-review",
        name = example_name(),
        board = example_board()
      )
    },
    keys = "sales-review",
    tag = "blockr-storage-tests"
  )

  expect_storage_failure(
    res,
    "failed",
    paste(
      "The blockr option storage_tag names the Connect tag",
      "blockr-storage-tests, which Posit Connect does not have."
    )
  )
  expect_identical(
    call_paths(connect_calls("create_record_tag_missing")),
    c(
      "GET /__api__/v1/user",
      "POST /__api__/v1/content",
      "GET /__api__/v1/tags",
      "DELETE /__api__/v1/content/{guid}"
    )
  )
})

# Connect's tags, built from its API description, since the server that
# recording runs on holds none, and its replies to a save, as recorded.
test_that("create_record applies the Connect tag to the record", {

  recorded <- connect_calls("create_record")
  guid <- recorded[[2L]]$reply$guid

  tag <- function(id, name, parent) {
    list(
      id = id,
      name = name,
      parent_id = parent,
      created_time = "2020-01-01T00:00:00Z",
      updated_time = "2020-01-01T00:00:00Z"
    )
  }

  tags <- built_call(
    "GET", "/__api__/v1/tags",
    list(tag("1", "Workflows", NULL), tag("2", "blockr", "1"))
  )

  applied <- built_call(
    "POST", paste0("/__api__/v1/content/", guid, "/tags"),
    tag("2", "blockr", "1"),
    body = list(tag_id = "2")
  )

  create <- function(ctx) create_example(ctx)

  for (name in c("blockr", "Workflows/blockr")) {
    expect_identical(
      replay_connect_calls(
        c(recorded[1:2], list(tags, applied), recorded[-(1:2)]),
        create,
        tag = name
      ),
      replay_connect_calls(recorded, create)
    )
  }

  expect_identical(
    replay_connect_calls(
      c(recorded[1:2], list(tags), recorded[-(1:2)]),
      create,
      tag = "Workflows"
    )$key,
    "sales-review"
  )
})

# A deploy that fails, built from the recorded save, since R writes no bundle
# that Connect fails to deploy.
test_that("create_record deletes the record if its deploy fails", {

  recorded <- connect_calls("create_record")
  n <- length(recorded)
  guid <- recorded[[2L]]$reply$guid
  bundle <- recorded[[3L]]$reply$id

  calls <- change_reply(recorded, n, function(x) {
    x$code <- 1L
    x$error <- "The bundle holds no index.html."
    x
  })

  calls <- c(
    calls,
    list(
      built_call(
        "DELETE",
        paste0("/__api__/v1/content/", guid, "/bundles/", bundle),
        status = 204L
      ),
      built_call("DELETE", paste0("/__api__/v1/content/", guid), status = 204L)
    )
  )

  res <- replay_connect_calls(
    calls,
    function(ctx) {
      storage_call(
        ctx,
        "create_record",
        key = "sales-review",
        name = example_name(),
        board = example_board()
      )
    }
  )

  expect_storage_failure(
    res,
    "failed",
    paste(
      "Posit Connect failed to deploy the version of the workflow",
      "sales-review: The bundle holds no index.html."
    )
  )
})

# A refusal of Connect, as it answers a key whose role may not create
# content, built from the recorded save.
test_that("create_record fails with forbidden if Connect refuses it", {

  calls <- connect_calls("create_record")[1:2]
  calls[[2L]]$status <- 403L
  calls[[2L]]$reply <- list(
    code = 22L,
    error = "You don't have permission to perform this operation.",
    payload = NULL
  )

  res <- replay_connect_calls(
    calls,
    function(ctx) {
      storage_call(
        ctx,
        "create_record",
        key = "sales-review",
        name = example_name(),
        board = example_board()
      )
    }
  )

  expect_storage_failure(
    res,
    "forbidden",
    paste(
      "Posit Connect refused to create the workflow sales-review, and",
      "answered with the status 403: You don't have permission to perform",
      "this operation."
    )
  )
})

test_that("add_version saves a version of a record under the board's name", {

  reply <- with_connect_calls(
    "add_version",
    function(ctx) {

      added <- storage_reply(
        ctx,
        "add_version",
        owner = ctx$owner,
        key = "sales-review",
        name = "Sales review, second draft",
        board = renamed_board("Sales review, second draft")
      )

      versions <- storage_reply(
        ctx,
        "record_versions",
        owner = ctx$owner,
        key = "sales-review"
      )

      list(added = added, versions = versions$versions)
    },
    keys = "sales-review",
    setup = record_setup()
  )

  expect_fits(reply$added, api_reply("add_version"))
  expect_length(reply$versions, 2L)
  expect_identical(reply$versions[[1L]], reply$added)

  calls <- connect_calls("add_version")

  expect_identical(
    call_paths(calls)[1:4],
    c(
      "GET /__api__/v1/content?name=sales-review&include=owner",
      "PATCH /__api__/v1/content/{guid}",
      "POST /__api__/v1/content/{guid}/bundles",
      "POST /__api__/v1/content/{guid}/deploy"
    )
  )
  expect_identical(
    calls[[2L]]$body,
    list(title = "Sales review, second draft")
  )
})

# A save that keeps the board's name, built from the recorded save without its
# change of the title.
test_that("add_version keeps the title if the board's name is the same", {

  res <- replay_connect_calls(
    add_version_calls()[-2L],
    function(ctx) add_renamed(ctx, "Sales review")
  )

  expect_identical(res$status, 200L)
})

# A record whose board's name Connect refused as a title, built from the
# recorded save without its change of the title.
test_that("add_version saves nothing if Connect refuses the name", {

  calls <- add_version_calls()[1:2]
  calls[[2L]]$body$title <- "Q3"
  calls[[2L]]$status <- 400L
  calls[[2L]]$reply <- list(
    code = 122L,
    error = "Application title must be between 3 and 1024 characters.",
    payload = NULL
  )

  expect_storage_failure(
    replay_connect_calls(calls, function(ctx) add_renamed(ctx, "Q3")),
    "invalid",
    paste(
      "Posit Connect takes a board's name of 3 to 1024 characters, so it did",
      "not save the workflow sales-review. Rename the board, then save again."
    )
  )
})

# A refusal of Connect, as it answers a key whose role may not change the
# content, built from the recorded save.
test_that("add_version saves nothing if Connect forbids it to set the title", {

  calls <- add_version_calls()[1:2]
  calls[[2L]]$status <- 403L
  calls[[2L]]$reply <- list(
    code = 22L,
    error = "You don't have permission to perform this operation.",
    payload = NULL
  )

  expect_storage_failure(
    replay_connect_calls(calls, add_renamed),
    "forbidden",
    paste(
      "Posit Connect refused to save the workflow sales-review, and answered",
      "with the status 403: You don't have permission to perform this",
      "operation."
    )
  )
})

# A deploy that fails, built from the recorded save, since R writes no bundle
# that Connect fails to deploy.
test_that("add_version sets the title back if its deploy fails", {
  expect_storage_failure(
    replay_connect_calls(failed_deploy_calls(), add_renamed),
    "failed",
    paste(
      "Posit Connect failed to deploy the version of the workflow",
      "sales-review: The bundle holds no index.html."
    )
  )
})

test_that("add_version says if Connect keeps the title of a failed deploy", {

  calls <- failed_deploy_calls(
    503L,
    list(code = 0L, error = "Service Unavailable", payload = NULL)
  )

  expect_storage_failure(
    replay_connect_calls(calls, add_renamed),
    "failed",
    paste(
      "Posit Connect failed to deploy the version of the workflow",
      "sales-review: The bundle holds no index.html. The workflow keeps the",
      "title \"Sales review, second draft\" on Posit Connect until its next",
      "save."
    )
  )
})

test_that("delete_version deletes a version, but for the latest", {

  res <- with_connect_calls(
    "delete_version",
    function(ctx) {

      versions <- function() {
        storage_reply(
          ctx,
          "record_versions",
          owner = ctx$owner,
          key = "sales-review"
        )$versions
      }

      delete <- function(version) {
        storage_call(
          ctx,
          "delete_version",
          owner = ctx$owner,
          key = "sales-review",
          version = version
        )
      }

      before <- versions()

      list(
        older = delete(before[[2L]]$version),
        latest = delete(before[[1L]]$version),
        absent = delete("999999999"),
        bogus = delete("first"),
        before = before,
        after = versions()
      )
    },
    keys = "sales-review",
    setup = record_setup(second = TRUE)
  )

  expect_identical(res$older$status, 200L)
  expect_identical(res$older$json, empty_json())
  expect_storage_failure(
    res$latest,
    "invalid",
    paste(
      "The latest version of the workflow sales-review cannot be deleted,",
      "only the workflow as a whole."
    )
  )
  expect_storage_failure(
    res$absent,
    "not_found",
    "The workflow sales-review of user_a has no version 999999999."
  )
  expect_storage_failure(
    res$bogus,
    "not_found",
    "The workflow sales-review of user_a has no version first."
  )
  expect_identical(res$after, res$before[1L])
})

test_that("delete_record deletes a record with every version", {

  res <- with_connect_calls(
    "delete_record",
    function(ctx) {
      list(
        deleted = storage_call(
          ctx,
          "delete_record",
          owner = ctx$owner,
          key = "sales-review"
        ),
        read = storage_call(
          ctx,
          "read_version",
          owner = ctx$owner,
          key = "sales-review"
        )
      )
    },
    keys = "sales-review",
    setup = record_setup()
  )

  expect_identical(res$deleted$status, 200L)
  expect_identical(res$deleted$json, empty_json())
  expect_storage_failure(res$read, "not_found")
  expect_identical(
    call_paths(connect_calls("delete_record"))[1:2],
    c(
      "GET /__api__/v1/content?name=sales-review&include=owner",
      "DELETE /__api__/v1/content/{guid}"
    )
  )
})

test_that("set_access changes who may open a record, as access gives it", {

  res <- with_connect_calls(
    "set_access",
    function(ctx) {

      access <- function() {
        storage_reply(ctx, "access", owner = ctx$owner, key = "sales-review")
      }

      set_access <- function(value) {
        storage_call(
          ctx,
          "set_access",
          owner = ctx$owner,
          key = "sales-review",
          access = value
        )
      }

      list(
        private = access(),
        set = set_access("logged_in"),
        logged_in = access(),
        bogus = set_access("public")
      )
    },
    keys = "sales-review",
    setup = record_setup()
  )

  expect_fits(res$private, list(access = "acl", shares = list()))
  expect_identical(res$private, list(access = "acl", shares = list()))
  expect_identical(res$set$json, empty_json())
  expect_identical(res$logged_in, list(access = "logged_in", shares = list()))
  expect_storage_failure(
    res$bogus,
    "invalid",
    "The access in the args of set_access is acl, logged_in or all."
  )

  calls <- connect_calls("set_access")

  expect_identical(
    call_paths(calls),
    c(
      "GET /__api__/v1/content?name=sales-review&include=owner",
      "GET /__api__/v1/content/{guid}/permissions",
      "GET /__api__/v1/content?name=sales-review&include=owner",
      "PATCH /__api__/v1/content/{guid}",
      "GET /__api__/v1/content?name=sales-review&include=owner",
      "GET /__api__/v1/content/{guid}/permissions"
    )
  )
  expect_identical(calls[[4L]]$body, list(access_type = "logged_in"))
})

test_that("find_users finds the users whose names start with the query", {

  reply <- with_connect_calls(
    "find_users",
    function(ctx) storage_reply(ctx, "find_users", query = ctx$owner)
  )

  expect_length(reply$users, 1L)
  expect_identical(
    reply$users[[1L]][c("principal", "name", "username")],
    list(
      principal = "00000000-0000-4000-a000-000000000001",
      name = "User A",
      username = "user_a"
    )
  )
  expect_identical(
    call_paths(connect_calls("find_users")),
    "GET /__api__/v1/users?prefix=user_a&page_number=1&page_size=500"
  )
})

test_that("find_groups finds the groups whose names start with the query", {

  reply <- with_connect_calls(
    "find_groups",
    function(ctx) storage_reply(ctx, "find_groups", query = "blockr")
  )

  expect_identical(reply, list(groups = list()))
  expect_identical(
    call_paths(connect_calls("find_groups")),
    "GET /__api__/v1/groups?prefix=blockr&page_number=1&page_size=500"
  )
})

test_that("share fails if Connect refuses the principal", {

  res <- with_connect_calls(
    "share_owner",
    function(ctx) {

      principal <- storage_reply(
        ctx,
        "find_users",
        query = ctx$owner
      )$users[[1L]]$principal

      storage_call(
        ctx,
        "share",
        owner = ctx$owner,
        key = "sales-review",
        principal = principal,
        group = FALSE,
        writable = FALSE
      )
    },
    keys = "sales-review",
    setup = record_setup()
  )

  expect_storage_failure(res, "failed")
  expect_match(
    res$json$error$message,
    "The application's owner cannot be added as a collaborator or viewer.",
    fixed = TRUE
  )

  calls <- connect_calls("share_owner")

  expect_identical(
    call_paths(calls)[-1L],
    c(
      "GET /__api__/v1/content?name=sales-review&include=owner",
      "GET /__api__/v1/content/{guid}/permissions",
      "POST /__api__/v1/content/{guid}/permissions"
    )
  )
  expect_identical(
    calls[[4L]]$body,
    list(
      principal_guid = "00000000-0000-4000-a000-000000000001",
      principal_type = "user",
      role = "viewer"
    )
  )
})

test_that("access names each user and group that the record is shared with", {

  s <- share_calls()

  calls <- list(
    s$find,
    s$permissions(
      s$permission("101", s$alice, "user", "owner"),
      s$permission("102", s$group, "group", "viewer")
    ),
    s$user,
    s$group_reply
  )

  reply <- replay_connect_calls(
    calls,
    function(ctx) {
      storage_reply(ctx, "access", owner = ctx$owner, key = "sales-review")
    }
  )

  expect_fits(reply, api_reply("access"))
  expect_identical(
    reply,
    list(
      access = "acl",
      shares = list(
        list(
          principal = s$alice,
          name = "Alice Martin",
          group = FALSE,
          writable = TRUE
        ),
        list(
          principal = s$group,
          name = "Clinical analytics",
          group = TRUE,
          writable = FALSE
        )
      )
    )
  )
})

test_that("share adds a permission, or changes a principal's permission", {

  s <- share_calls()

  share <- function(principal, group, writable) {
    function(ctx) {
      storage_reply(
        ctx,
        "share",
        owner = ctx$owner,
        key = "sales-review",
        principal = principal,
        group = group,
        writable = writable
      )
    }
  }

  added <- s$permission("101", s$alice, "user", "viewer")

  expect_identical(
    replay_connect_calls(
      list(
        s$find,
        s$permissions(),
        built_call(
          "POST", s$url, added,
          body = list(
            principal_guid = s$alice,
            principal_type = "user",
            role = "viewer"
          )
        )
      ),
      share(s$alice, FALSE, FALSE)
    ),
    empty_json()
  )

  expect_identical(
    replay_connect_calls(
      list(
        s$find,
        s$permissions(added),
        built_call(
          "PUT", paste0(s$url, "/101"),
          s$permission("101", s$alice, "user", "owner"),
          body = list(
            principal_guid = s$alice,
            principal_type = "user",
            role = "owner"
          )
        )
      ),
      share(s$alice, FALSE, TRUE)
    ),
    empty_json()
  )

  expect_identical(
    replay_connect_calls(
      list(
        s$find,
        s$permissions(),
        built_call(
          "POST", s$url, s$permission("102", s$group, "group", "viewer"),
          body = list(
            principal_guid = s$group,
            principal_type = "group",
            role = "viewer"
          )
        )
      ),
      share(s$group, TRUE, FALSE)
    ),
    empty_json()
  )
})

test_that("unshare deletes the permission that a principal holds", {

  s <- share_calls()

  unshare <- function(ctx) {
    storage_call(
      ctx,
      "unshare",
      owner = ctx$owner,
      key = "sales-review",
      principal = s$alice
    )
  }

  res <- replay_connect_calls(
    list(
      s$find,
      s$permissions(s$permission("101", s$alice, "user", "viewer")),
      built_call("DELETE", paste0(s$url, "/101"), status = 204L)
    ),
    unshare
  )

  expect_identical(res$status, 200L)
  expect_identical(res$json, empty_json())

  expect_storage_failure(
    replay_connect_calls(list(s$find, s$permissions()), unshare),
    "not_found",
    paste0(
      "The workflow sales-review of user_a is not shared with ", s$alice, "."
    )
  )
})

test_that("find_tag finds a tag by its name or its path", {

  tags <- list(
    list(id = "1", name = "Workflows", parent_id = NULL),
    list(id = "2", name = "blockr", parent_id = "1"),
    list(id = "3", name = "Archive", parent_id = NULL),
    list(id = "4", name = "blockr", parent_id = "3"),
    list(id = "5", name = "Shared", parent_id = NULL)
  )

  expect_identical(find_tag(tags, "Workflows/blockr")$id, "2")
  expect_identical(find_tag(tags, "Archive/blockr")$id, "4")
  expect_identical(find_tag(tags, "blockr")$id, "2")
  expect_identical(find_tag(tags, "Workflows")$id, "1")
  expect_null(find_tag(tags, "Workflows/Shared"))
  expect_null(find_tag(tags, "missing"))
})
