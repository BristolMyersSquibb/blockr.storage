# The folder backend: R serves the storage API on a pins folder, the one that
# the blockr option `storage_folder` names, or else `pins::board_local()`, as
# the section The folder backend of The storage API has it
# (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1).
# Each operation is one of the plugin's requests, whose function takes the
# operation's args by name, and the board in `file`, where core binds the
# request's body.
# R stores a board's text as the client sent it, and sends it back as it
# stored it, without reading it, so that R holds no board state.

# The requests of the operations on the pins folder `folder`, or on
# `pins::board_local()` where `folder` is `NULL`.
# R opens the board as each request runs, so that the app creates the folder
# only once a request needs it.
folder_requests <- function(folder) {

  board <- function() folder_board(folder)

  unshared <- function(...) {
    answer(storage_fail("unsupported", "A pins folder shares no workflow."))
  }

  list(
    capabilities = function() answer(folder_capabilities()),
    user = function() answer(folder_user()),
    list_records = function() answer(folder_list_records(board())),
    record_versions = function(owner = NULL, key = NULL) {
      answer(folder_record_versions(board(), owner, key))
    },
    read_version = function(owner = NULL, key = NULL, version = NULL) {
      answer(folder_read_version(board(), owner, key, version))
    },
    suggest_key = function(name = NULL) {
      answer(folder_suggest_key(board(), name))
    },
    create_record = function(key = NULL, file = NULL) {
      answer(folder_create_record(board(), key, file))
    },
    add_version = function(owner = NULL, key = NULL, file = NULL) {
      answer(folder_add_version(board(), owner, key, file))
    },
    delete_version = function(owner = NULL, key = NULL, version = NULL) {
      answer(folder_delete_version(board(), owner, key, version))
    },
    delete_record = function(owner = NULL, key = NULL) {
      answer(folder_delete_record(board(), owner, key))
    },
    access = unshared,
    set_access = unshared,
    share = unshared,
    unshare = unshared,
    find_users = unshared,
    find_groups = unshared
  )
}

folder_board <- function(folder) {

  if (is.null(folder)) {
    return(pins::board_local())
  }

  pins::board_folder(folder)
}

# The pin tag under which R writes each version of a record, and by which it
# tells a record from any other pin.
# The records of today's blockr.session carry the tag `blockr-session`, so
# they are no records to the new stack.
record_tag <- function() {
  "blockr-board"
}

# The user under whom R runs, who owns every record in the folder.
run_user <- function() {
  Sys.info()[["user"]]
}

folder_capabilities <- function() {
  json_reply(
    list(
      api = 1L,
      saving = TRUE,
      versioning = TRUE,
      sharing = FALSE,
      visibility = FALSE,
      user_discovery = FALSE,
      group_discovery = FALSE
    )
  )
}

folder_user <- function() {
  user <- run_user()
  json_reply(list(owner = user, name = user))
}

# Every record in the folder, the latest save first: each pin whose latest
# version carries the record tag.
folder_list_records <- function(board) {

  keys <- as.character(pins::pin_list(board))
  saved <- lapply(keys, latest_save, board = board)
  held <- lgl_ply(saved, not_null)

  keys <- keys[held]
  saved <- .POSIXct(dbl_ply(saved[held], as.numeric), tz = "UTC")

  user <- run_user()

  json_reply(
    list(
      records = lapply(
        order(saved, decreasing = TRUE),
        function(i) {
          list(
            owner = user,
            key = keys[i],
            saved = time_text(saved[i]),
            writable = TRUE
          )
        }
      )
    )
  )
}

# The time of the latest version of the pin `key`, or `NULL` where the pin
# holds no record.
latest_save <- function(key, board) {

  versions <- latest_first(board, key)

  if (nrow(versions) && holds_record(board, key, versions$version[1L])) {
    versions$created[1L]
  }
}

folder_record_versions <- function(board, owner, key) {

  check_arg(owner, "owner", "record_versions")
  check_arg(key, "key", "record_versions")

  versions <- find_record(board, owner, key)

  json_reply(
    list(
      versions = lapply(
        seq_len(nrow(versions)),
        function(i) {
          list(
            version = versions$version[i],
            saved = time_text(versions$created[i])
          )
        }
      )
    )
  )
}

# The version of the record, or its latest where `version` is `NULL`, with the
# board that it holds, in the reply's body.
# R writes the JSON of the reply around the text of the board as it stored it,
# without reading the board.
folder_read_version <- function(board, owner, key, version) {

  check_arg(owner, "owner", "read_version")
  check_arg(key, "key", "read_version")

  if (not_null(version)) {
    check_arg(version, "version", "read_version")
  }

  versions <- find_record(board, owner, key)
  version <- coal(version, versions$version[1L])
  i <- version_index(versions, version, owner, key)

  if (!holds_record(board, key, version)) {
    storage_fail(
      "not_found",
      "The version ", version, " of the pin ", key, " holds no workflow ",
      "that blockr.storage can open."
    )
  }

  path <- pins::pin_download(board, key, version)

  head <- json_reply(
    list(version = version, saved = time_text(versions$created[i]))
  )

  new_reply_body(
    c(
      charToRaw(sub("\\}$", ",\"board\":", head)),
      readBin(path, "raw", file.size(path)),
      charToRaw("}")
    ),
    "application/json"
  )
}

# A key that R makes from the name by its rule, which is free in the folder:
# no pin holds it, whether it holds a record or not.
folder_suggest_key <- function(board, name) {

  check_arg(name, "name", "suggest_key")

  key <- free_key(
    key_from_name(name),
    function(key) pins::pin_exists(board, key)
  )

  json_reply(list(key = key))
}

folder_create_record <- function(board, key, file) {

  check_arg(key, "key", "create_record")
  check_board_file(file, "create_record")

  if (!is_pin_name(key)) {
    storage_fail(
      "invalid_key",
      "A key is not empty, is neither . nor .., and holds no slash or ",
      "backslash."
    )
  }

  # Creating the pin's folder claims the key at once, so that no other R
  # process that serves the folder takes the key between the check and the
  # save. A key that any pin holds is taken, a pin of today's stack included.
  path <- file.path(board$path, key)

  if (!dir.create(path, showWarnings = FALSE)) {

    if (file.exists(path)) {
      storage_fail(
        "key_taken",
        "A pin in the folder holds the key ", key, " already."
      )
    }

    storage_fail(
      "invalid_key",
      "The folder cannot hold a pin under the key ", key, "."
    )
  }

  added <- tryCatch(
    write_version(board, key, file),
    error = function(e) {
      unlink(path, recursive = TRUE)
      stop(e)
    }
  )

  json_reply(
    list(
      owner = run_user(),
      key = key,
      version = added$version,
      saved = time_text(added$created)
    )
  )
}

folder_add_version <- function(board, owner, key, file) {

  check_arg(owner, "owner", "add_version")
  check_arg(key, "key", "add_version")
  check_board_file(file, "add_version")

  find_record(board, owner, key)
  added <- write_version(board, key, file)

  json_reply(
    list(version = added$version, saved = time_text(added$created))
  )
}

folder_delete_version <- function(board, owner, key, version) {

  check_arg(owner, "owner", "delete_version")
  check_arg(key, "key", "delete_version")
  check_arg(version, "version", "delete_version")

  versions <- find_record(board, owner, key)

  if (version_index(versions, version, owner, key) == 1L) {
    storage_fail(
      "invalid",
      "The latest version of the workflow ", key, " cannot be deleted, ",
      "only the workflow as a whole."
    )
  }

  pins::pin_version_delete(board, key, version)

  empty_reply()
}

folder_delete_record <- function(board, owner, key) {

  check_arg(owner, "owner", "delete_record")
  check_arg(key, "key", "delete_record")

  find_record(board, owner, key)
  pins::pin_delete(board, key)

  empty_reply()
}

# The versions of the record that `owner` and `key` name, the latest first, as
# `latest_first()` gives them.
# The folder holds the record where a pin holds the key and its latest version
# carries the record tag, and where the owner is the user under whom R runs.
# The operation ends with `not_found` otherwise, before R calls pins with a
# key that leads pins to another folder.
find_record <- function(board, owner, key) {

  if (!identical(owner, run_user()) || !is_pin_name(key) ||
        !pins::pin_exists(board, key)) {
    storage_fail(
      "not_found",
      "The workflow ", key, " of ", owner, " does not exist."
    )
  }

  versions <- latest_first(board, key)

  if (!nrow(versions) || !holds_record(board, key, versions$version[1L])) {
    storage_fail(
      "not_found",
      "The pin ", key, " holds no workflow that blockr.storage can open."
    )
  }

  versions
}

# The row of `version` among the versions of the record, which ends the
# operation with `not_found` where the record has no such version, before R
# calls pins with a version that leads pins to another folder.
version_index <- function(versions, version, owner, key) {

  i <- if (is_pin_name(version)) match(version, versions$version) else NA

  if (is.na(i)) {
    storage_fail(
      "not_found",
      "The workflow ", key, " of ", owner, " has no version ", version, "."
    )
  }

  i
}

# The versions of the pin `key`, the latest first, as a data frame with each
# `version` and the time that its name gives, `created`, to the second.
# Of two versions of the same second, the one whose folder changed last comes
# first.
latest_first <- function(board, key) {

  versions <- pins::pin_versions(board, key)
  versions <- versions[!is.na(versions$created), c("version", "created")]

  changed <- file.mtime(file.path(board$path, key, versions$version))

  versions[order(versions$created, changed, decreasing = TRUE), ]
}

# Whether the version of the pin `key` carries the record tag.
# A version whose metadata pins cannot read holds no record.
holds_record <- function(board, key, version) {

  meta <- tryCatch(
    pins::pin_meta(board, key, version),
    error = function(e) NULL
  )

  record_tag() %in% meta[["tags"]]
}

# Adds the board's text that the client sent to the pin `key` as its latest
# version, under the record tag, as the file `<key>.json`, with the key as the
# pin's title, as the Connect backend writes a record's bundle.
# It gives the version that it added, with the time that its name gives.
write_version <- function(board, key, file) {

  dir <- tempfile("record-")
  dir.create(dir)
  on.exit(unlink(dir, recursive = TRUE), add = TRUE)

  path <- file.path(dir, paste0(key, ".json"))

  if (!file.copy(file[["datapath"]], path)) {
    blockr_abort(
      "R could not copy the board that the request carries.",
      class = "storage_board_unreadable"
    )
  }

  before <- latest_first(board, key)

  # The pins package names a version by the second of its save and the hash
  # of its file, and fails to add a version whose name another version has.
  # So where the latest version holds the same text and was saved in the same
  # second, R adds no version, and gives the latest, which holds the board
  # already.
  if (nrow(before) && holds_text(board, key, before[1L, ], path)) {
    return(before[1L, ])
  }

  quiet <- options(pins.quiet = TRUE)
  on.exit(options(quiet), add = TRUE)

  pins::pin_upload(
    board,
    path,
    key,
    title = key,
    tags = record_tag(),
    versioned = TRUE
  )

  after <- latest_first(board, key)
  added <- which(!after$version %in% before$version)

  # Another R process that serves the folder may add a version to the record
  # in the same moment, so R gives the latest version that is new.
  after[c(added, 1L)[1L], ]
}

# Whether the version of the pin `key`, a row of `latest_first()`, was saved
# in the current second, as pins names versions, and holds the text of the
# file at `path`.
holds_text <- function(board, key, version, path) {

  second <- function(x) format(x, "%Y%m%dT%H%M%S", tz = "UTC")

  if (second(version$created) != second(Sys.time())) {
    return(FALSE)
  }

  held <- pins::pin_download(board, key, version$version)

  identical(
    readBin(held, "raw", file.size(held)),
    readBin(path, "raw", file.size(path))
  )
}
