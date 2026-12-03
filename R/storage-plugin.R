#' Record storage
#'
#' Record storage is the storage plugin of blockr.storage, which saves boards
#' as records and opens them again.
#' A record is a board that a backend keeps under a key, with every version
#' of it, each version being the JSON board that one save added.
#' The constructor `new_record_storage_plugin()` makes the plugin, of class
#' `c("record_storage_plugin", "storage_plugin", "plugin")` (see
#' [blockr.core::new_plugin()]).
#' Its plugin class has the id
#' `list(package = "blockr.storage", id = "record_storage_plugin")`, as
#' [blockr.core::plugin_class_id()] gives it.
#' The plugin keeps no state in the board, so the constructor takes no
#' arguments.
#'
#' The plugin reaches every backend through the storage API, whose description
#' ships with the package as `storage-api.json`.
#' A deployment's own service speaks the API over HTTP, and R serves it on
#' pins.
#' R answers the plugin's requests, which the class's method of
#' [blockr.core::plugin_requests()] gives as [blockr.core::serve()] builds the
#' app:
#'
#' * The request `backend`, which the plugin sends once for each page, names
#'   the backend.
#'   Its reply is `{ "backend": "service", "url": ... }` where the blockr
#'   option `storage_backend` gives the URL of a service, and
#'   `{ "backend": "folder" }` where R serves the API on a pins folder, the
#'   folder backend.
#' * A request for each operation of the storage API, named after the
#'   operation, such as `list_records`, which R gives where it serves the API
#'   itself.
#'   Its args are the operation's, but for the board of `create_record` and
#'   `add_version`, which comes in the request's body.
#'   It replies with the JSON that a service replies with, a failure of the
#'   storage API included.
#'   The reply of `read_version` comes in the reply's body, since it holds a
#'   board.
#'
#' R gives each reply as JSON text, which blockr.core writes as the one
#' element of an array, as it writes the answer of every request.
#' R stores the text of a board as the client sent it, and sends it back as it
#' stored it, without reading it, so that R holds no board state.
#'
#' @section Blockr options:
#' R reads three blockr options as [blockr.core::serve()] builds the app, and
#' stops the app where one of them has a value that R would not use (see
#' [blockr.core::blockr_option()]):
#'
#' * The blockr option `storage_backend` is `"pins"`, its default, where R
#'   serves the storage API on pins, or the URL of a service that speaks the
#'   API.
#'   The URL is absolute, as `"https://example.com/storage"`, or a path on the
#'   app's own server, as `"/storage"`.
#' * The blockr option `storage_folder` is the path of the pins folder on which
#'   R serves the API, wherever R runs, Posit Connect included.
#'   R refuses it where `storage_backend` gives a service's URL.
#' * The blockr option `storage_tag` is the Connect tag of the records that R
#'   serves on Posit Connect.
#'   R refuses it where it serves no records on Connect: where
#'   `storage_backend` gives a service's URL, where `storage_folder` names a
#'   folder, and where R runs off Connect.
#'
#' Where `storage_backend` is `"pins"`, R serves the API on the folder that
#' `storage_folder` names, or else, off Connect, on [pins::board_local()].
#' On Connect without `storage_folder`, R gives the request `backend` alone,
#' which fails.
#' R creates the folder once a request needs it.
#'
#' @section The folder backend:
#' Every visitor of the app shares the folder.
#' R writes each version of a record as a version of a pin, named by the
#' record's key, which holds the board's text as the file `<key>.json`.
#' The version carries the pin tag `blockr-board`, and the key as its title.
#' R lists and reads only the pins whose latest version carries that tag.
#' So a pin that blockr.session saved, under the tag `blockr-session`, is no
#' record, and reading it fails with `not_found`, with a message that says
#' that the pin holds no workflow that blockr.storage can open.
#'
#' The user under whom R runs, as [Sys.info()] gives it, owns every record in
#' the folder, and may add versions to each.
#' The backend's capabilities give `saving` and `versioning` alone, so the six
#' operations of sharing fail with `unsupported`.
#'
#' The backend takes any key that is not empty, is neither `.` nor `..`, and
#' holds no slash or backslash.
#' The same holds for the version that an operation names.
#' Any other key or version would lead pins to another folder, which it
#' deletes without a check.
#' So R refuses such a key or version before it calls pins: `create_record`
#' with `invalid_key`, and every other operation with `not_found`.
#' The operation `create_record` fails with `key_taken` where any pin in the
#' folder holds the key, a pin of blockr.session included, so that a first
#' save never writes into a pin that holds no record.
#' The operation `delete_version` refuses the record's latest version with
#' `invalid`, so that a record always has a latest version.
#'
#' The operation `suggest_key` makes a key from a name in five steps:
#'
#' 1. It turns the name to lower case and drops its accents.
#' 2. It turns every run of characters other than the letters `a` to `z`,
#'    digits and underscores into one hyphen.
#' 3. It trims hyphens from the key's ends.
#' 4. It falls back to `workflow` where nothing is left.
#' 5. Where a pin in the folder holds the key, it adds `-2`, then `-3` and
#'    on, until the key is free.
#'
#' So "Sales review" gives `sales-review`, and `sales-review (1)` gives
#' `sales-review-1`.
#'
#' @param x The plugin
#' @param ... Generic consistency
#'
#' @return The constructor `new_record_storage_plugin()` returns a `plugin`
#' object, as [blockr.core::new_plugin()] returns it, and the method of
#' `plugin_requests()` the plugin's requests, a list of functions by name.
#'
#' @examples
#' plugin <- new_record_storage_plugin()
#' plugin
#'
#' # The plugin's requests where R serves the storage API on a pins folder
#' opts <- options(blockr.storage_folder = tempfile("records"))
#'
#' reqs <- blockr.core::plugin_requests(plugin)
#' names(reqs)
#'
#' cat(reqs$backend())
#' cat(reqs$capabilities())
#' cat(reqs$suggest_key(name = "Sales review"))
#'
#' options(opts)
#'
#' @export
new_record_storage_plugin <- function() {
  new_plugin(
    list(),
    "record_storage_plugin",
    c("record_storage_plugin", "storage_plugin")
  )
}

#' @rdname new_record_storage_plugin
#' @export
plugin_requests.record_storage_plugin <- function(x, ...) {

  opts <- storage_options()
  url <- opts[["url"]]

  if (not_null(url)) {
    return(
      list(
        backend = function() json_reply(list(backend = "service", url = url))
      )
    )
  }

  if (is.null(opts[["folder"]]) && on_connect()) {
    return(
      list(
        backend = function() {
          blockr_abort(
            "On Posit Connect, R serves records only on the pins folder that ",
            "the blockr option `storage_folder` names.",
            class = "storage_backend_unavailable"
          )
        }
      )
    )
  }

  c(
    list(backend = function() json_reply(list(backend = "folder"))),
    folder_requests(opts[["folder"]])
  )
}
