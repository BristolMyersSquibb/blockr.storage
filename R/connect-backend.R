# The Connect backend: R serves the storage API on Posit Connect, through
# Connect's API on the visitor's own key, as The Connect backend has it
# (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.2).
# Each operation is a function of its args, which the endpoint reads from the
# body of the HTTP request (see `serve_operation()`).
# It gives the JSON of its reply, or ends with a failure of the storage API.
# A record is a pin, a content item of the category `pin`, named by the
# record's key, which Connect keeps unique among its owner's content.
# The item's title is the name of the board in the record's latest version,
# which the client sends with each save.
# Connect does not take every name as a title (see `connect_title_message()`).
# Each version of a record is a bundle of the content item, named by the
# bundle's id (see connect-bundle.R).
# R calls Connect on the visitor's key alone, so that a visitor reaches only
# what their own key reaches.

# The operations on Connect for the visitor of the page's Shiny session
# `session`, by name, with the Connect tag `tag`, which the blockr option
# `storage_tag` gives, or `NULL`.
# Each takes the key that the process keeps under the session's token, or
# exchanges the token itself if the process keeps none.
connect_operations <- function(session, tag) {

  visitor <- function() visitor_key(session)

  list(
    capabilities = function(args) {
      take_args(args, "capabilities")
      connect_capabilities()
    },
    user = function(args) {
      take_args(args, "user")
      connect_user(visitor())
    },
    list_records = function(args) {
      take_args(args, "list_records")
      connect_list_records(visitor(), tag)
    },
    record_versions = function(args) {
      args <- take_args(args, "record_versions", c("owner", "key"))
      connect_record_versions(visitor(), args$owner, args$key)
    },
    read_version = function(args) {
      args <- take_args(args, "read_version", c("owner", "key"), "version")
      connect_read_version(visitor(), args$owner, args$key, args$version)
    },
    suggest_key = function(args) {
      args <- take_args(args, "suggest_key", "name")
      connect_suggest_key(visitor(), args$name)
    },
    create_record = function(args) {
      args <- take_args(args, "create_record", c("key", "name", "board"))
      connect_create_record(visitor(), args$key, args$name, args$board, tag)
    },
    add_version = function(args) {
      args <- take_args(args, "add_version", c("owner", "key", "name", "board"))
      connect_add_version(
        visitor(),
        args$owner,
        args$key,
        args$name,
        args$board
      )
    },
    delete_version = function(args) {
      args <- take_args(args, "delete_version", c("owner", "key", "version"))
      connect_delete_version(visitor(), args$owner, args$key, args$version)
    },
    delete_record = function(args) {
      args <- take_args(args, "delete_record", c("owner", "key"))
      connect_delete_record(visitor(), args$owner, args$key)
    },
    access = function(args) {
      args <- take_args(args, "access", c("owner", "key"))
      connect_access(visitor(), args$owner, args$key)
    },
    set_access = function(args) {
      args <- take_args(args, "set_access", c("owner", "key", "access"))
      connect_set_access(visitor(), args$owner, args$key, args$access)
    },
    share = function(args) {
      args <- take_args(
        args,
        "share",
        c("owner", "key", "principal"),
        flags = c("group", "writable")
      )
      connect_share(
        visitor(),
        args$owner,
        args$key,
        args$principal,
        args$group,
        args$writable
      )
    },
    unshare = function(args) {
      args <- take_args(args, "unshare", c("owner", "key", "principal"))
      connect_unshare(visitor(), args$owner, args$key, args$principal)
    },
    find_users = function(args) {
      args <- take_args(args, "find_users", "query")
      connect_find_users(visitor(), args$query)
    },
    find_groups = function(args) {
      args <- take_args(args, "find_groups", "query")
      connect_find_groups(visitor(), args$query)
    }
  )
}

# R gives every capability on Connect, and does not ask Connect what the
# visitor's key may do.
# Connect refuses an operation that the key may not make, and the operation
# then fails with Connect's answer (see `connect_fail()`).
connect_capabilities <- function() {
  json_text(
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
}

connect_user <- function(api_key) {

  me <- connect_me(api_key)

  json_text(list(owner = me[["username"]], name = connect_name(me)))
}

# The account of the visitor, whom the key names.
connect_me <- function(api_key) {
  connect_json(
    connect_perform(
      connect_request("v1", "user", key = api_key),
      "read your account"
    )
  )
}

# The name of a user of Connect: their first and last names, or else their
# username.
connect_name <- function(user) {

  name <- trimws(
    paste(
      coal(user[["first_name"]], "", fail_all = FALSE),
      coal(user[["last_name"]], "", fail_all = FALSE)
    )
  )

  if (nzchar(name)) name else user[["username"]]
}

# Every record that the visitor may open, the latest save first: the pins
# that the visitor's key sees and may open, or if the Connect tag `tag` is
# set, those of them that carry the tag, which Connect's search gives in
# pages.
# A record's name is its content item's title, or its key if the item has no
# title, as an item that another tool created may not.
connect_list_records <- function(api_key, tag) {

  what <- "list the workflows"

  items <- if (is.null(tag)) {
    connect_json(
      connect_perform(
        httr2::req_url_query(
          connect_request("v1", "content", key = api_key),
          include = "owner"
        ),
        what
      )
    )
  } else {
    connect_pages(
      httr2::req_url_query(
        connect_request("v1", "search", "content", key = api_key),
        q = connect_tag_filter(tag),
        include = "owner"
      ),
      what
    )
  }

  items <- Filter(is_record_item, items)
  saved <- connect_time(chr_xtr(items, "last_deployed_time"))

  json_text(
    list(
      records = lapply(
        order(saved, decreasing = TRUE),
        function(i) {
          list(
            owner = items[[i]][["owner"]][["username"]],
            key = items[[i]][["name"]],
            name = coal(items[[i]][["title"]], items[[i]][["name"]]),
            saved = saved[i],
            writable = items[[i]][["app_role"]] %in% c("owner", "editor")
          )
        }
      )
    )
  )
}

# Whether the content item `item` holds a record that the visitor may open: a
# pin that Connect deployed, whose owner it names, and whose `app_role` is not
# `none`, which Connect gives an item that the key sees but may not open, as
# an administrator's key sees every item.
is_record_item <- function(item) {
  identical(item[["content_category"]], "pin") &&
    !identical(item[["app_role"]], "none") &&
    is_text(item[["owner"]][["username"]]) &&
    is_text(item[["last_deployed_time"]])
}

# The filter of Connect's search for the content that carries the tag `tag`,
# by a tag's name or its path, as `Category/Name`, in quotes, so that a space
# does not end the filter.
connect_tag_filter <- function(tag) {
  paste0("tag:\"", gsub("([\"\\\\])", "\\\\\\1", tag), "\"")
}

connect_record_versions <- function(api_key, owner, key) {

  item <- connect_find_record(api_key, owner, key)

  bundles <- connect_pages(
    connect_request("v1", "content", item[["guid"]], "bundles", key = api_key),
    paste0("list the versions of the workflow ", key, " of ", owner)
  )

  json_text(list(versions = lapply(bundles, bundle_version)))
}

# A version of a record, from its bundle.
bundle_version <- function(bundle) {
  list(
    version = bundle[["id"]],
    saved = connect_time(bundle[["created_time"]])
  )
}

# The version `version` of the record, or if `version` is `NULL` the
# bundle that its content item serves, with the board that it holds:
# 1. R reads the version's `data.txt`, which names the board's file and the
#    time of the save, from the path `_rev<version>/` of the item's URL.
# 2. It reads the board's file from the same path.
# A version of a pin without the record tag holds no record.
connect_read_version <- function(api_key, owner, key, version) {

  item <- connect_find_record(api_key, owner, key)
  version <- coal(version, item[["bundle_id"]])
  missing <- no_version(owner, key, version)

  if (!is_bundle_id(version)) {
    storage_fail("not_found", missing)
  }

  what <- paste0("read the version ", version, " of the workflow ", key)

  data <- connect_perform(
    connect_file_request(item[["guid"]], version, "data.txt", api_key),
    what,
    not_found = missing
  )

  meta <- read_pin_metadata(httr2::resp_body_string(data))

  if (!holds_board(meta)) {
    storage_fail(
      "not_found",
      "The pin ", key, " holds no workflow that blockr.storage can open."
    )
  }

  board <- connect_perform(
    connect_file_request(item[["guid"]], version, meta[["file"]], api_key),
    what,
    not_found = missing
  )

  version_reply(
    version,
    time_text(pin_created(meta)),
    httr2::resp_body_raw(board)
  )
}

# A key that R makes from the name by its rule (see `key_from_name()`), within
# the 3 to 64 characters that Connect takes for a name: R adds `-workflow` to
# a shorter key, and cuts a longer one so that its suffix fits.
# The key is free if the visitor's account holds no content item of that
# name.
connect_suggest_key <- function(api_key, name) {

  me <- connect_me(api_key)
  key <- key_from_name(name)

  if (nchar(key) < 3L) {
    key <- paste0(key, "-workflow")
  }

  taken <- function(key) {
    items <- connect_named(api_key, key, "check the names of your content")
    me[["guid"]] %in% chr_xtr(items, "owner_guid")
  }

  json_text(list(key = free_key(key, taken, max_length = 64L)))
}

# Creates the record's content item under the key `key`, which Connect takes
# as the item's name if it takes the name, with the board's name `name` as its
# title, and adds its first version.
# Connect's reply names the item's owner by GUID alone, so R reads the
# visitor's username first, which the reply names the owner by.
# A content item keeps its name, so if the Connect tag or the first version
# fails, R deletes the item, and the key is free again.
connect_create_record <- function(api_key, key, name, text, tag) {

  owner <- connect_me(api_key)[["username"]]

  item <- connect_json(
    connect_perform(
      httr2::req_body_json(
        connect_request("v1", "content", key = api_key),
        list(name = key, title = name, access_type = "acl")
      ),
      paste0("create the workflow ", key),
      key_taken = paste0(
        "A content item of yours on Posit Connect has the name ", key,
        " already."
      ),
      invalid = connect_title_message(key)
    )
  )

  guid <- item[["guid"]]

  bundle <- tryCatch(
    {
      if (not_null(tag)) {
        connect_apply_tag(api_key, guid, tag)
      }
      connect_deploy(api_key, guid, key, name, text)
    },
    error = function(e) {
      connect_attempt(
        httr2::req_method(
          connect_request("v1", "content", guid, key = api_key),
          "DELETE"
        )
      )
      stop(e)
    }
  )

  json_text(c(list(owner = owner, key = key), bundle_version(bundle)))
}

# Adds a version to the record, and first sets the title of its content item
# to the board's name `name`, if the title differs, as pins sets the title
# before it deploys a bundle.
# If the version's deploy fails, R sets the title back, so that the title stays
# that of the board in the record's latest version.
# If Connect does not take the title back, the failure of the save says so.
connect_add_version <- function(api_key, owner, key, name, text) {

  item <- connect_find_record(api_key, owner, key)
  guid <- item[["guid"]]
  renamed <- !identical(item[["title"]], name)

  if (renamed) {
    connect_perform(
      connect_update_request(api_key, guid, list(title = name)),
      paste0("save the workflow ", key),
      invalid = connect_title_message(key)
    )
  }

  bundle <- tryCatch(
    connect_deploy(api_key, guid, key, name, text),
    error = function(e) {
      kept <- renamed && !connect_attempt(
        connect_update_request(api_key, guid, list(title = item[["title"]]))
      )
      # The message may end without a period, as Connect's answer may.
      if (kept) {
        e$message <- paste0(
          sub("\\.?$", ".", e$message),
          " The workflow keeps the title \"", name, "\" on Posit Connect ",
          "until its next save."
        )
      }
      stop(e)
    }
  )

  json_text(bundle_version(bundle))
}

# The message of the failure `invalid` of a save of the record `key`, if
# Connect does not take the board's name as the title of the record's content
# item.
# Connect takes a title of 3 to 1024 characters, and refuses another with its
# error code 122, while a board's name may be shorter, as "Q3" is.
# The save then fails, rather than give the item another title, so that the
# user picks the name under which the record is listed.
connect_title_message <- function(key) {
  paste0(
    "Posit Connect takes a board's name of 3 to 1024 characters, so it did ",
    "not save the workflow ", key, ". Rename the board, then save again."
  )
}

# The request that sets the fields `fields` of the content item `guid`, by
# name.
connect_update_request <- function(api_key, guid, fields) {
  httr2::req_method(
    httr2::req_body_json(
      connect_request("v1", "content", guid, key = api_key),
      fields
    ),
    "PATCH"
  )
}

# Adds a version of the record `key` that holds the board's text `text`, of
# the board named `name`, to the content item `guid`, as pins deploys a
# bundle:
# 1. It uploads the bundle of the version (see `write_bundle()`).
# 2. It deploys the bundle, which makes it the bundle that the item serves.
# 3. It waits for the task of the deploy to finish.
# It gives the bundle, whose `id` is the version and whose `created_time` is
# the time of the save.
# If the deploy fails, R deletes the bundle, so that each bundle of a
# record is a version that Connect served.
connect_deploy <- function(api_key, guid, key, name, text) {

  path <- tempfile("bundle-", fileext = ".tar.gz")
  on.exit(unlink(path), add = TRUE)

  write_bundle(path, key, name, text)

  what <- paste0("save the workflow ", key)

  bundle <- connect_json(
    connect_perform(
      httr2::req_body_file(
        connect_request("v1", "content", guid, "bundles", key = api_key),
        path,
        "application/x-tar"
      ),
      what
    )
  )

  task <- connect_json(
    connect_perform(
      httr2::req_body_json(
        connect_request("v1", "content", guid, "deploy", key = api_key),
        list(bundle_id = bundle[["id"]])
      ),
      what
    )
  )

  done <- connect_task(api_key, task[["task_id"]], what)

  if (!identical(done[["code"]], 0L)) {

    connect_attempt(
      httr2::req_method(
        connect_request(
          "v1", "content", guid, "bundles", bundle[["id"]],
          key = api_key
        ),
        "DELETE"
      )
    )

    reason <- done[["error"]]

    storage_fail(
      "failed",
      "Posit Connect failed to deploy the version of the workflow ", key,
      if (is_text(reason)) paste0(": ", reason) else "."
    )
  }

  bundle
}

# The task `id` once it finished, which R asks Connect for until then, each
# time waiting up to a second for it to finish, and asking only for the lines
# of its output that are new, as pins does.
connect_task <- function(api_key, id, what) {

  first <- 0L

  repeat {

    task <- connect_json(
      connect_perform(
        httr2::req_url_query(
          connect_request("v1", "tasks", id, key = api_key),
          wait = 1L,
          first = first
        ),
        what
      )
    )

    if (isTRUE(task[["finished"]])) {
      return(task)
    }

    first <- coal(task[["last"]], first)
  }
}

# Makes the request `req`, which undoes what a failed save left, and gives
# whether Connect took it.
# A failure of the request does not end the operation, so that the operation
# reports the failure of the save.
connect_attempt <- function(req) {
  resp <- tryCatch(httr2::req_perform(req), error = function(e) NULL)
  not_null(resp) && httr2::resp_status(resp) < 300L
}

# Deletes a version of the record, but for the bundle that its content item
# serves, which Connect refuses to delete, so that a record always has a
# latest version.
connect_delete_version <- function(api_key, owner, key, version) {

  item <- connect_find_record(api_key, owner, key)
  missing <- no_version(owner, key, version)

  if (!is_bundle_id(version)) {
    storage_fail("not_found", missing)
  }

  if (identical(version, item[["bundle_id"]])) {
    storage_fail(
      "invalid",
      "The latest version of the workflow ", key, " cannot be deleted, ",
      "only the workflow as a whole."
    )
  }

  connect_perform(
    httr2::req_method(
      connect_request(
        "v1", "content", item[["guid"]], "bundles", version,
        key = api_key
      ),
      "DELETE"
    ),
    paste0("delete the version ", version, " of the workflow ", key),
    not_found = missing
  )

  empty_reply()
}

connect_delete_record <- function(api_key, owner, key) {

  item <- connect_find_record(api_key, owner, key)

  connect_perform(
    httr2::req_method(
      connect_request("v1", "content", item[["guid"]], key = api_key),
      "DELETE"
    ),
    paste0("delete the workflow ", key, " of ", owner)
  )

  empty_reply()
}

# Who may open the record: its content item's access type, and every user and
# group of its permissions, collaborators included, each named from Connect's
# users or groups.
# A collaborator, whose role is `owner`, may add versions.
connect_access <- function(api_key, owner, key) {

  item <- connect_find_record(api_key, owner, key)
  what <- paste0("read who may open the workflow ", key, " of ", owner)

  shares <- lapply(
    connect_permissions_of(api_key, item[["guid"]], what),
    connect_share_of,
    api_key = api_key,
    what = what
  )

  json_text(list(access = item[["access_type"]], shares = shares))
}

connect_share_of <- function(permission, api_key, what) {

  principal <- permission[["principal_guid"]]
  group <- identical(permission[["principal_type"]], "group")

  found <- connect_json(
    connect_perform(
      connect_request(
        "v1", if (group) "groups" else "users", principal,
        key = api_key
      ),
      what
    )
  )

  list(
    principal = principal,
    name = if (group) found[["name"]] else connect_name(found),
    group = group,
    writable = identical(permission[["role"]], "owner")
  )
}

connect_set_access <- function(api_key, owner, key, access) {

  if (!access %in% c("acl", "logged_in", "all")) {
    storage_fail(
      "invalid",
      "The access in the args of set_access is acl, logged_in or all."
    )
  }

  item <- connect_find_record(api_key, owner, key)

  connect_perform(
    connect_update_request(api_key, item[["guid"]], list(access_type = access)),
    paste0("change who may open the workflow ", key, " of ", owner)
  )

  empty_reply()
}

# Shares the record with the user or the group `principal`, as a viewer, or as
# a collaborator if `writable` holds, who may also add versions, as
# connectapi's `content_add_user()` does: R changes the permission that the
# principal holds already, or else adds one.
connect_share <- function(api_key, owner, key, principal, group, writable) {

  item <- connect_find_record(api_key, owner, key)
  what <- paste0("share the workflow ", key, " of ", owner)
  held <- connect_permission(api_key, item[["guid"]], principal, what)

  req <- if (is.null(held)) {
    connect_request("v1", "content", item[["guid"]], "permissions",
                    key = api_key)
  } else {
    httr2::req_method(
      connect_request(
        "v1", "content", item[["guid"]], "permissions", held[["id"]],
        key = api_key
      ),
      "PUT"
    )
  }

  connect_perform(
    httr2::req_body_json(
      req,
      list(
        principal_guid = principal,
        principal_type = if (group) "group" else "user",
        role = if (writable) "owner" else "viewer"
      )
    ),
    what
  )

  empty_reply()
}

connect_unshare <- function(api_key, owner, key, principal) {

  item <- connect_find_record(api_key, owner, key)
  what <- paste0("stop sharing the workflow ", key, " of ", owner)
  held <- connect_permission(api_key, item[["guid"]], principal, what)

  if (is.null(held)) {
    storage_fail(
      "not_found",
      "The workflow ", key, " of ", owner, " is not shared with ", principal,
      "."
    )
  }

  connect_perform(
    httr2::req_method(
      connect_request(
        "v1", "content", item[["guid"]], "permissions", held[["id"]],
        key = api_key
      ),
      "DELETE"
    ),
    what
  )

  empty_reply()
}

# The permissions of the content item `guid`.
connect_permissions_of <- function(api_key, guid, what) {
  connect_json(
    connect_perform(
      connect_request("v1", "content", guid, "permissions", key = api_key),
      what
    )
  )
}

# The permission that the user or the group `principal` holds on the content
# item `guid`, or `NULL` if it holds none.
connect_permission <- function(api_key, guid, principal, what) {
  Find(
    function(permission) {
      identical(permission[["principal_guid"]], principal)
    },
    connect_permissions_of(api_key, guid, what)
  )
}

connect_find_users <- function(api_key, query) {

  users <- connect_pages(
    httr2::req_url_query(
      connect_request("v1", "users", key = api_key),
      prefix = query
    ),
    "find users"
  )

  json_text(list(users = lapply(users, found_user)))
}

# A user whom the search found, with the user's email if Connect gives
# one, which it does not for a key whose role lacks `users:read-email`.
found_user <- function(user) {
  c(
    list(principal = user[["guid"]], name = connect_name(user)),
    if (is_text(user[["email"]])) list(email = user[["email"]]),
    list(username = user[["username"]])
  )
}

connect_find_groups <- function(api_key, query) {

  groups <- connect_pages(
    httr2::req_url_query(
      connect_request("v1", "groups", key = api_key),
      prefix = query
    ),
    "find groups"
  )

  json_text(list(groups = lapply(groups, found_group)))
}

found_group <- function(group) {
  list(principal = group[["guid"]], name = group[["name"]])
}

# The content item of the record that `owner` and `key` name: the pin of that
# name that `owner` owns, among the content items of the name that the
# visitor's key sees and may open.
# Connect keeps a name unique among its owner's content, so at most one item
# fits, and the operation ends with `not_found` if none does.
connect_find_record <- function(api_key, owner, key) {

  items <- connect_named(
    api_key,
    key,
    paste0("find the workflow ", key, " of ", owner)
  )

  for (item in items) {
    if (identical(item[["owner"]][["username"]], owner) &&
          is_record_item(item)) {
      return(item)
    }
  }

  storage_fail(
    "not_found",
    "The workflow ", key, " of ", owner, " does not exist."
  )
}

# The content items of the name `name` that the visitor's key sees, each with
# its owner.
connect_named <- function(api_key, name, what) {
  connect_json(
    connect_perform(
      httr2::req_url_query(
        connect_request("v1", "content", key = api_key),
        name = name,
        include = "owner"
      ),
      what
    )
  )
}

# Applies the Connect tag `tag`, a tag's name or its path, as `Category/Name`,
# to the content item `guid`, with its id from Connect's tags.
# A tag at the top of Connect's tree of tags, a category, filters the listing
# but cannot be applied, since Connect applies only the tags beneath one, so R
# applies none.
# A tag that Connect does not have fails the save, since the listing that it
# filters would never show the record.
connect_apply_tag <- function(api_key, guid, tag) {

  what <- paste0("apply the Connect tag ", tag)

  found <- find_tag(
    connect_json(
      connect_perform(connect_request("v1", "tags", key = api_key), what)
    ),
    tag
  )

  if (is.null(found)) {
    storage_fail(
      "failed",
      "The blockr option storage_tag names the Connect tag ", tag, ", which ",
      "Posit Connect does not have."
    )
  }

  if (is.null(found[["parent_id"]])) {
    return(invisible())
  }

  connect_perform(
    httr2::req_body_json(
      connect_request("v1", "content", guid, "tags", key = api_key),
      list(tag_id = found[["id"]])
    ),
    what
  )

  invisible()
}

# The tag of Connect's `tags` that `tag` names: by its path, as
# `Category/Name`, from the top of Connect's tree of tags, or by its name.
# Of several tags of one name, R takes one that it can apply, which Connect's
# search then finds by that name, as it finds the others.
find_tag <- function(tags, tag) {

  parts <- strsplit(tag, "/", fixed = TRUE)[[1L]]
  parts <- parts[nzchar(parts)]

  if (length(parts) == 1L) {

    named <- Filter(function(x) identical(x[["name"]], parts), tags)
    applicable <- Filter(function(x) not_null(x[["parent_id"]]), named)

    return(c(applicable, named, list(NULL))[[1L]])
  }

  found <- NULL

  for (part in parts) {

    parent <- found[["id"]]

    found <- Find(
      function(x) {
        identical(x[["name"]], part) && identical(x[["parent_id"]], parent)
      },
      tags
    )

    if (is.null(found)) {
      return(NULL)
    }
  }

  found
}

# Whether `x`, a version, is the id of a bundle, which Connect gives as a
# string of digits.
is_bundle_id <- function(x) {
  is_string(x) && grepl("^[0-9]+$", x)
}

no_version <- function(owner, key, version) {
  paste0(
    "The workflow ", key, " of ", owner, " has no version ", version, "."
  )
}
