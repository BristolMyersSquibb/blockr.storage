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
#' A script that relies on the plugin still puts it on its board, as
#' `new_board(plugins = list(new_record_storage_plugin()))`, since the default
#' of [blockr.core::serve()] may change.
#' If the app's plugins then lack the plugin's class, `serve()` stops with an
#' error that names the class.
#' A script that keeps core's storage plugin leaves blockr.storage's out of the
#' rows that it passes to [blockr.core::serve()] in `plugins`, as in
#' `subset(available_plugins(), package != "blockr.storage")`.
#' The module gives the plugin's storage controls, which every frontend draws:
#' the workflows menu, which opens records and starts a new board, the drafts
#' button, the save status, the Save menu and, for a user who signed in to the
#' backend, an avatar.
#' The drafts button shows when the browser holds drafts of unsaved work from
#' an earlier session, and lets the user restore or discard them.
#' The plugin writes those drafts to the browser's own storage, so drafts need
#' no backend.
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
#' * Where R serves the storage API on Posit Connect, with the visitor's own
#'   key, the request registers the endpoint once R holds that key, and the
#'   reply is `{ "backend": "connect", "url": ... }`.
#'   Where R cannot get that key, the request fails (see the section The
#'   visitor's key).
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
#' * The blockr option `pins_backend` is the pins backend on which R serves
#'   the API, where `storage_backend` is `"pins"`:
#'   a pins folder board, such as [pins::board_folder()] gives, wherever R
#'   runs, Posit Connect included, or `"connect"`, for Connect's pins on the
#'   visitor's own key (see the section The visitor's key).
#'   Unset, it is [pins::board_local()] off Connect, while on Connect R
#'   refuses to start without it, so that where R runs decides only what R
#'   refuses.
#'   R refuses `"connect"` off Connect, any pins backend beside a service's
#'   URL, and any other value, a board of another kind included.
#'   A board goes only into an R option, since an environment variable is a
#'   string.
#' * The blockr option `storage_tag` is the Connect tag of the records that R
#'   serves on Posit Connect.
#'   R refuses it where `pins_backend` is not `"connect"`.
#'
#' Where `pins_backend` is unset, R creates the folder of
#' [pins::board_local()] once an operation needs it.
#'
#' The plugin reads two more blockr options in the browser, through
#' blockr.core's client, so that drafts work even if the request `backend`
#' fails.
#' R neither reads nor checks them:
#'
#' * The blockr option `storage_drafts` says when the plugin checks the board
#'   for unsaved work after a change, and writes a draft if it finds some:
#'   * With its default, `TRUE`, the plugin checks 5 seconds after the first
#'     change.
#'   * With a number, the plugin checks that many seconds after the first
#'     change, and with `0`, after every step.
#'   * The value `FALSE` turns drafts off: the plugin does not write drafts,
#'     and leaves out the drafts button.
#' * The blockr option `storage_draft_ttl` is the number of days that a draft
#'   lasts, 7 by default.
#'   When the first board of a page opens, the plugin deletes the drafts of
#'   the app that were last written more than that many days ago.
#'
#' If one of the two has a value that the plugin does not take, the plugin
#' raises an error notification that names the value, and does not write
#' drafts.
#'
#' @section The folder backend:
#' Every visitor of the app shares the folder.
#' R writes each version of a record as a version of a pin, named by the
#' record's key, which holds the board's text as the file `<key>.json`.
#' The version carries the pin tag `blockr-board`, and the board's name as its
#' title, which the client sends beside the board.
#' So `list_records` gives each record's name from the title of its latest
#' version, without reading the board.
#' R lists and reads only the pins whose latest version carries that tag.
#' So a pin whose latest version lacks that tag is no record, and reading it
#' fails with `not_found`, with a message that says that the pin holds no
#' workflow that blockr.storage can open.
#' Reading an earlier version that lacks the tag fails in the same way.
#' Such a version is one that blockr.session saved before a deployment
#' converted the record, since the conversion adds a version.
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
#' @section The visitor's key:
#' On Posit Connect, where `pins_backend` is `"connect"`, R serves the storage
#' API with the visitor's own key of Connect's API, so that each visitor saves
#' under their own account.
#' The request `backend` takes these steps, each call on the content's own
#' key, `CONNECT_API_KEY`, at the address that `CONNECT_SERVER` gives:
#'
#' 1. It lists the integrations that Connect associates with the app, which
#'    `CONNECT_CONTENT_GUID` names.
#'    Where none of them is the Visitor API Key integration, of the template
#'    `connect`, the request fails.
#'    Connect associates none with an app that is open to anyone without a
#'    login.
#' 2. Where the page's Shiny session names no user, the request fails.
#'    Shiny takes the user from the header `Shiny-Server-Credentials`, which
#'    Connect sets for a visitor who is signed in.
#' 3. It exchanges the visitor's session token for a key, through a token
#'    exchange of RFC 8693, which needs Connect 2025.01.0 or later.
#'    The token is the header `Posit-Connect-User-Session-Token` of the HTTP
#'    request that opened the session.
#'    Where the app has other integrations too, the exchange names the
#'    Visitor API Key integration in `audience`, which needs Connect
#'    2025.07.0.
#'
#' R keeps the key in its process, under the session token, so that it
#' exchanges each token once for each process.
#' No reply carries the key, so the browser never holds it.
#' Connect binds the key to the process that asked for it, and deletes it as
#' the process exits.
#' The key holds the lesser of the visitor's role and the role that the
#' integration caps it at.
#' R never falls back to the app's own key, on which every visitor would save
#' under the publisher's account.
#' Where Connect gives no key, the request fails with Connect's answer.
#' Since `pins_backend` asks for the visitor's key, each failure names what is
#' missing, rather than leaving the plugin without a backend.
#'
#' @section The Connect backend:
#' On Posit Connect, R serves every operation of the storage API through
#' Connect's API, on the visitor's own key, so that a visitor reaches only
#' what that key reaches.
#' A record is a pin, a content item of the category `pin`, named by the
#' record's key, which Connect keeps unique among its owner's content.
#' Each save sets the content item's title to the name of the board, which the
#' client sends with the save, and `list_records` gives the title as the
#' record's name.
#' Connect takes a title of 3 to 1024 characters, so the backend does not save
#' a board whose name has any other length, such as "Q3", until the user
#' renames it.
#' Each version of a record is a bundle of that content item, named by the
#' bundle's id.
#' R writes the files of a version itself, in pins' own format: the board's
#' text as the file `<key>.json`, the pin's metadata in `data.txt`, with the
#' board's name as the pin's title and the pin tag `blockr-board`, an
#' `index.html` that links the board's file, and a `manifest.json` for static
#' content.
#' So [pins::pin_download()] reads every record that R saved.
#' A pin without the tag `blockr-board` holds no record, so reading it fails
#' with `not_found`.
#'
#' Connect takes a key of 3 to 64 letters, digits, periods, hyphens and
#' underscores, and `create_record` fails with `invalid_key` for any other.
#' The operation `suggest_key` makes a key as the folder backend does, but adds
#' `-workflow` to a key shorter than 3 characters and cuts one longer than 64.
#' The operation `create_record` fails with `key_taken` if the visitor owns
#' a content item of that name.
#' The operation `delete_version` refuses the version that Connect serves, the
#' record's latest, with `invalid`.
#' If Connect refuses a call, the operation fails with `not_found` for a
#' 404, `forbidden` for a 403 and `unauthorized` for a 401.
#' For any other failure of Connect, such as a deploy that Connect fails, the
#' operation fails with `failed` and Connect's message.
#'
#' The backend gives every capability, and R does not ask Connect what the
#' visitor's key may do.
#' Connect refuses an operation that the key may not make, and the operation
#' then fails with `forbidden` and Connect's message.
#' The key holds the lesser of the visitor's role and the role that the app's
#' Visitor API Key integration caps keys at.
#'
#' A share makes a user or a group a viewer of the record, or a collaborator
#' if the share is `writable`, who may then add versions on a key that may
#' save.
#' The blockr option `storage_tag` names a Connect tag, by its name or by its
#' path, as `Category/Name`.
#' The workflows menu then lists only the records that carry the tag, and
#' `create_record` applies it to each new record.
#' A category of Connect's tags filters the list too, but Connect applies no
#' category to content, so R applies none.
#' A save fails with `failed` if Connect does not have the tag.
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

  if (identical(opts[["pins"]], "connect")) {
    return(list(backend = function() connect_backend(opts[["tag"]])))
  }

  operations <- folder_operations(opts[["pins"]])

  list(
    backend = function() {
      list(backend = "folder", url = register_endpoint(operations))
    }
  )
}
