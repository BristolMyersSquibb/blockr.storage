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
#' The package lists the class in the `._BLOCKR_MODULES_` that it exports,
#' with its name, "Record storage", and its module, `js/record-storage.js` (see
#' [blockr.core::read_blocks_yml()]).
#' So [blockr.core::available_plugins()] gives the class wherever blockr.storage
#' is installed, and every app there saves through it, in place of core's
#' storage plugin.
#' A script that keeps core's storage plugin leaves blockr.storage's out of the
#' rows that it passes to [blockr.core::serve()] in `plugins`, as in
#' `subset(available_plugins(), package != "blockr.storage")`.
#' The module gives the plugin's storage controls, which every frontend draws:
#' the workflows menu, which opens records and starts a new board, the save
#' status, the Save menu and, for a user who signed in to the backend, an
#' avatar.
#'
#' The plugin reaches every backend through the storage API, whose description
#' ships with the package as `storage-api.json`.
#' A deployment's own service speaks the API over HTTP, and so does R, which
#' serves it on pins.
#' The class's method of [blockr.core::plugin_requests()] gives one request,
#' `backend`, which the plugin sends once for each page, and which names the
#' backend.
#' R calls the method as [blockr.core::serve()] builds the app, and answers
#' the request as blockr.core answers every request, with each value as an
#' array of one:
#'
#' * Where the blockr option `storage_backend` gives the URL of a service, the
#'   reply is `{ "backend": "service", "url": ... }`, with that URL.
#' * Where R serves the storage API on a pins folder, the folder backend, the
#'   request registers the endpoint at which R serves it on the page's Shiny
#'   session, with `session$registerDataObj()`.
#'   The reply is then `{ "backend": "folder", "url": ... }`, with the
#'   endpoint's URL, relative to the page.
#'
#' The client sends each operation to that URL as it sends it to a service:
#' a POST of the args as JSON, with the operation's name appended to the URL's
#' path.
#' R replies with the status 200 and the reply, or with the status of a
#' failure's code and the failure, as a service does.
#' The operations `create_record` and `add_version` take the board alone as
#' the body of the request, and their other args in the URL's query.
#' R writes that body to the pin as it came, without reading it, and sends a
#' board back as it stored it, so that R holds no board state.
#' The endpoint lives as long as the page's Shiny session.
#'
#' @section Blockr options:
#' R reads three blockr options as [blockr.core::serve()] builds the app, and
#' stops the app where one of them has a value that R would not use (see
#' [blockr.core::blockr_option()]):
#'
#' * The blockr option `storage_backend` is `"pins"`, its default, where R
#'   serves the storage API on pins, or the URL of a service that speaks the
#'   API.
#'   The URL is absolute, as `"https://example.com/storage"`.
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
#' On Connect without `storage_folder`, the request `backend` fails.
#' R creates the folder once an operation needs it.
#'
#' @section The folder backend:
#' Every visitor of the app shares the folder.
#' R writes each version of a record as a version of a pin, named by the
#' record's key, which holds the board's text as the file `<key>.json`.
#' The version carries the pin tag `blockr-board`, and the key as its title.
#' R lists and reads only the pins whose latest version carries that tag.
#' So a pin whose latest version lacks that tag is no record, and reading it
#' fails with `not_found`, with a message that says that the pin holds no
#' workflow that blockr.storage can open.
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
#' folder holds the key, one that holds no record included, so that a first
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
#' # The plugin's one request, which names the backend
#' reqs <- blockr.core::plugin_requests(plugin)
#' names(reqs)
#'
#' opts <- options(blockr.storage_backend = "https://example.com/storage")
#' str(blockr.core::plugin_requests(plugin)$backend())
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
#' @format NULL
#' @usage NULL
#' @export
._BLOCKR_MODULES_ <- list(
  plugins = list(
    new_record_storage_plugin = list(
      id = "record_storage_plugin",
      name = "Record storage",
      module = "js/record-storage.js"
    )
  )
)

#' @rdname new_record_storage_plugin
#' @export
plugin_requests.record_storage_plugin <- function(x, ...) {

  opts <- storage_options()
  url <- opts[["url"]]

  if (not_null(url)) {
    return(list(backend = function() list(backend = "service", url = url)))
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

  operations <- folder_operations(opts[["folder"]])

  list(
    backend = function() {
      list(backend = "folder", url = register_endpoint(operations))
    }
  )
}
