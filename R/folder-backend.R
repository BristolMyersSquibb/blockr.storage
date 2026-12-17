# The folder backend: R serves the storage API on a pins folder, the folder
# board that the blockr option `pins_backend` gives, or else
# `pins::board_local()`, as the section The folder backend of The storage API
# has it (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1).
# Each operation is a function of its args, which the endpoint reads from the
# body of the HTTP request (see `serve_operation()`).
# It gives the JSON of its reply, or ends with a failure of the storage API.

# The operations on the pins folder board `folder`, or on
# `pins::board_local()` where `folder` is `NULL`, by name.
# R opens the local board as each operation runs, so that the app creates its
# folder only once an operation needs it.
folder_operations <- function(folder) {

  board <- function() folder_board(folder)

  # What the listings read about the pins in the folder (see
  # `folder_list_records()`).
  # R builds the operations once for the app, so every session of the app
  # shares `listed`.
  listed <- new.env(parent = emptyenv())

  unshared <- function(args) {
    storage_fail("unsupported", "A pins folder shares no workflow.")
  }

  list(
    capabilities = function(args) {
      take_args(args, "capabilities")
      folder_capabilities()
    },
    user = function(args) {
      take_args(args, "user")
      folder_user()
    },
    list_records = function(args) {
      take_args(args, "list_records")
      folder_list_records(board(), listed)
    },
    record_versions = function(args) {
      args <- take_args(args, "record_versions", c("owner", "key"))
      folder_record_versions(board(), args$owner, args$key)
    },
    read_version = function(args) {
      args <- take_args(args, "read_version", c("owner", "key"), "version")
      folder_read_version(board(), args$owner, args$key, args$version)
    },
    suggest_key = function(args) {
      args <- take_args(args, "suggest_key", "name")
      folder_suggest_key(board(), args$name)
    },
    create_record = function(args) {
      args <- take_args(args, "create_record", c("key", "name", "board"))
      folder_create_record(board(), args$key, args$name, args$board)
    },
    add_version = function(args) {
      args <- take_args(args, "add_version", c("owner", "key", "name", "board"))
      folder_add_version(board(), args$owner, args$key, args$name, args$board)
    },
    delete_version = function(args) {
      args <- take_args(args, "delete_version", c("owner", "key", "version"))
      folder_delete_version(board(), args$owner, args$key, args$version)
    },
    delete_record = function(args) {
      args <- take_args(args, "delete_record", c("owner", "key"))
      folder_delete_record(board(), args$owner, args$key)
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

  folder
}

# The pin tag under which R writes each version of a record, and by which it
# tells a record from any other pin in the folder.
record_tag <- function() {
  "blockr-board"
}

# The user under whom R runs, who owns every record in the folder.
run_user <- function() {
  Sys.info()[["user"]]
}

folder_capabilities <- function() {
  json_text(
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
  json_text(list(owner = user, name = user))
}

# Every record in the folder, the latest save first: each pin whose latest
# version carries the record tag, with that version's title as its name.
# The environment `listed` keeps what R read about each pin in earlier
# listings, with the mtime that the pin's folder had then.
# R reads a pin again only if the mtime of its folder changed since.
# A save adds the folder of a version, and deleting a version removes one.
# Each changes the mtime of the pin's folder.
# But in three cases, a pin changes after R read it, and the mtime of its
# folder stays the same.
# First, another R process may save a version while R lists the records:
# 1. The other process creates the folder of the version, which changes the
#    mtime of the pin's folder.
# 2. R reads the version before its metadata exists, and so finds no record.
# 3. The other process writes the metadata into the version's folder.
#    That leaves the mtime of the pin's folder as it was.
# Second, pins names a version by the time of its save, to the second, and by
# the hash of its file.
# So when a process saves the file of an earlier version again within the
# same second, pins can write the new metadata into that version's folder.
# Third, a disk may keep mtimes to the second, or to two seconds.
# The disk then gives the pin's folder the same mtime for two changes that
# come soon after each other.
# In the first two cases, the pin changes again less than two seconds after
# its folder changed.
# In the first case, that holds if pins writes the metadata of a version
# within two seconds of creating the version's folder.
# In the third, the mtime of the pin's folder can be up to two seconds before
# the change that set it.
# So `listed` keeps what R read about a pin only if the mtime of the pin's
# folder is four seconds or more before the listing began.
# If pins fails to read a pin, the listing fails and leaves `listed` as it
# was.
# The next listing then reads the pin again.
folder_list_records <- function(board, listed) {

  began <- as.numeric(Sys.time())
  keys <- as.character(pins::pin_list(board))
  mtimes <- as.numeric(file.mtime(file.path(board$path, keys)))

  read <- Map(
    function(key, mtime, known) {

      if (not_null(known) && identical(known$mtime, mtime)) {
        return(known)
      }

      list(mtime = mtime, latest = latest_save(key, board))
    },
    keys,
    mtimes,
    coal(listed$pins, list())[keys]
  )

  listed$pins <- read[!is.na(mtimes) & mtimes <= began - 4]

  latest <- lst_xtr(read, "latest")
  held <- lgl_ply(latest, not_null)

  keys <- keys[held]
  latest <- latest[held]
  saved <- .POSIXct(dbl_ply(lst_xtr(latest, "saved"), as.numeric), tz = "UTC")

  user <- run_user()

  json_text(
    list(
      records = lapply(
        order(saved, decreasing = TRUE),
        function(i) {
          list(
            owner = user,
            key = keys[i],
            name = latest[[i]]$name,
            saved = time_text(saved[i]),
            writable = TRUE
          )
        }
      )
    )
  )
}

# The latest version of the pin `key`, as the time of its save, `saved`, and
# its title, `name`, which each save from R sets to the name of the board, or
# `NULL` if the pin holds no record.
latest_save <- function(key, board) {

  versions <- latest_first(board, key)

  if (!nrow(versions)) {
    return(NULL)
  }

  meta <- record_meta(board, key, versions$version[1L])

  if (not_null(meta)) {
    list(saved = versions$created[1L], name = meta[["title"]])
  }
}

folder_record_versions <- function(board, owner, key) {

  versions <- find_record(board, owner, key)

  json_text(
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
# board that it holds.
# An earlier version that lacks the record tag holds no record, as one that
# today's blockr.session saved before a deployment converted the record by
# adding a version, so R refuses it with `not_found`.
folder_read_version <- function(board, owner, key, version) {

  versions <- find_record(board, owner, key)
  version <- coal(version, versions$version[1L])
  i <- version_index(versions, version, owner, key)

  if (i > 1L && is.null(record_meta(board, key, version))) {
    storage_fail(
      "not_found",
      "The version ", version, " of the pin ", key,
      " holds no workflow that blockr.storage can open."
    )
  }

  path <- pins::pin_download(board, key, version)

  version_reply(
    version,
    time_text(versions$created[i]),
    readBin(path, "raw", file.size(path))
  )
}

# A key that R makes from the name by its rule, which is free in the folder:
# no pin holds it, whether it holds a record or not.
folder_suggest_key <- function(board, name) {

  key <- free_key(
    key_from_name(name),
    function(key) pins::pin_exists(board, key)
  )

  json_text(list(key = key))
}

folder_create_record <- function(board, key, name, text) {

  if (!is_pin_name(key)) {
    storage_fail(
      "invalid_key",
      "A key is not empty, is neither . nor .., and holds no slash or ",
      "backslash."
    )
  }

  # Creating the pin's folder claims the key at once, so that no other R
  # process that serves the folder takes the key between the check and the
  # save. A key that any pin holds is taken, one that holds no record included.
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
    write_version(board, key, name, text),
    error = function(e) {
      unlink(path, recursive = TRUE)
      stop(e)
    }
  )

  json_text(
    list(
      owner = run_user(),
      key = key,
      version = added$version,
      saved = time_text(added$created)
    )
  )
}

folder_add_version <- function(board, owner, key, name, text) {

  find_record(board, owner, key)
  added <- write_version(board, key, name, text)

  json_text(
    list(version = added$version, saved = time_text(added$created))
  )
}

folder_delete_version <- function(board, owner, key, version) {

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

  if (!nrow(versions) ||
        is.null(record_meta(board, key, versions$version[1L]))) {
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

# The metadata of the version of the pin `key`, or `NULL` if the version does
# not carry the record tag.
# If pins fails to read the metadata, the operation fails with an error that
# names the pin and the version, so that whoever reads R's log finds the pin.
record_meta <- function(board, key, version) {

  meta <- tryCatch(
    pins::pin_meta(board, key, version),
    error = function(e) {
      stop(
        "The pins package failed to read the metadata of the version ",
        version, " of the pin ", key, ": ", conditionMessage(e),
        call. = FALSE
      )
    }
  )

  if (record_tag() %in% meta[["tags"]]) {
    meta
  }
}

# Adds the board's text that the client sent, the raw body of the request, to
# the pin `key` as its latest version, under the record tag, as the file
# `<key>.json`, as the Connect backend writes a record's bundle.
# The pin's title is the board's name `name`, which the client sent beside the
# board.
# R writes the text as it came, without reading it, so that R holds no board
# state.
# It gives the version that it added, with the time that its name gives.
write_version <- function(board, key, name, text) {

  dir <- tempfile("record-")
  dir.create(dir)
  on.exit(unlink(dir, recursive = TRUE), add = TRUE)

  path <- file.path(dir, paste0(key, ".json"))
  writeBin(text, path)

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
    title = name,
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
