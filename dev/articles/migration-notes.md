# Migration notes for app scripts

``` r

library(blockr.core)
library(blockr.dock)
library(blockr.storage)
```

An app script for blockr.core 0.1 saves boards with blockr.session. It
passes the plugin of `manage_project()` to
[`serve()`](https://bristolmyerssquibb.github.io/blockr.core/reference/serve.html),
often with the loader of `rack_loader()`, and sets blockr options whose
names start with `session_`. Version 0.2 of blockr.core moves the board
from R to the browser, as its migration notes describe
(`vignette("migration-notes", package = "blockr.core")`). On that
version, Record storage, the storage plugin of blockr.storage, saves
boards as records and opens them again. The package blockr.session stays
with blockr.core 0.1. On blockr.core 0.2, the functions of
blockr.session fail. For example, `manage_project()` fails with the
error that the function `preserve_board` cannot be found.

These notes list each change that an app script and its deployment need
to save boards with blockr.storage 0.2.0 in place of blockr.session
0.1.1. They are written so that an AI can apply them to a script. Each
section names what a script calls or sets in blockr.session, says what
takes its place, and shows the code of both. A script follows the
migration notes of blockr.core too, and those of blockr.dock for a dock
app (`vignette("migration-notes", package = "blockr.dock")`).

A script attaches blockr.storage in place of blockr.session, as
[`library(blockr.storage)`](https://bristolmyerssquibb.github.io/blockr.storage/).
No function of blockr.session has an alias in blockr.storage ([The
functions that go](#the-functions-that-go)). So a script that calls a
function with its package, as `blockr.session::manage_project()`, calls
the function that takes its place, as
[`blockr.storage::new_record_storage_plugin()`](https://bristolmyerssquibb.github.io/blockr.storage/dev/reference/new_record_storage_plugin.md).
If nothing takes the place of a function, the script drops the call. A
package that imports blockr.session in its DESCRIPTION imports
blockr.storage instead. If its DESCRIPTION lists
`BristolMyersSquibb/blockr.session` in `Remotes`, it lists
`BristolMyersSquibb/blockr.storage` there instead.

## The storage plugin

In blockr.session, `manage_project()` makes the plugin that saves
boards. A script passes that plugin to
[`serve()`](https://bristolmyerssquibb.github.io/blockr.core/reference/serve.html)
through core’s `custom_plugins()`. In blockr.storage,
[`new_record_storage_plugin()`](https://bristolmyerssquibb.github.io/blockr.storage/dev/reference/new_record_storage_plugin.md)
makes Record storage, which a script puts in the `plugins` of
[`new_board()`](https://bristolmyerssquibb.github.io/blockr.core/reference/new_board.html):

``` r

# blockr.session
serve(
  new_board(blocks = c(a = new_dataset_block("iris"))),
  plugins = custom_plugins(manage_project())
)
```

``` r

# blockr.storage
serve(
  new_board(
    blocks = c(a = new_dataset_block("iris")),
    plugins = list(new_record_storage_plugin())
  )
)
```

The function
[`new_record_storage_plugin()`](https://bristolmyerssquibb.github.io/blockr.storage/dev/reference/new_record_storage_plugin.md)
takes no arguments, since the plugin does not keep state in the board.
In blockr.session, `manage_project()` takes the plugin’s server and UI,
which default to `manage_project_server` and `manage_project_ui`. In
blockr.storage, the plugin’s module gives its storage controls, which
the frontend draws in the browser. Nothing in R takes the place of these
three functions. So a script also drops a server or a UI of its own that
it passed to `manage_project()`.

The `plugins` of
[`serve()`](https://bristolmyerssquibb.github.io/blockr.core/reference/serve.html)
default to every plugin class that
[`available_plugins()`](https://bristolmyerssquibb.github.io/blockr.core/reference/new_plugin.html)
lists. So if blockr.storage is installed,
[`serve()`](https://bristolmyerssquibb.github.io/blockr.core/reference/serve.html)
runs Record storage on every board by default. Core’s storage plugin
saves a board as a download and opens an upload. It runs unless another
storage plugin does, so it does not run beside Record storage. The
default of
[`serve()`](https://bristolmyerssquibb.github.io/blockr.core/reference/serve.html)
may change, though, as the notes of blockr.core say. So a script still
puts Record storage on its board, rather than rely on the default. If
the app’s plugins then lack the class of Record storage,
[`serve()`](https://bristolmyerssquibb.github.io/blockr.core/reference/serve.html)
stops with the error `board_plugins_invalid`, which names the class. If
neither the board nor the app’s plugins hold Record storage, the app
silently saves boards as downloads through core’s storage plugin.

A script that passes rows of its own in the `plugins` of
[`serve()`](https://bristolmyerssquibb.github.io/blockr.core/reference/serve.html)
keeps the row of Record storage among them, as
`subset(available_plugins(), package != "blockr.dock")` does.

## The loader

In blockr.session, `rack_loader()` makes the loader that opens the
record that the URL names. A script passes that loader to
[`serve()`](https://bristolmyerssquibb.github.io/blockr.core/reference/serve.html)
in `loader`. In blockr.storage, the plugin opens that record itself as
the page loads. The
[`serve()`](https://bristolmyerssquibb.github.io/blockr.core/reference/serve.html)
of blockr.core 0.2 does not take a `loader`. A script that still passes
one gets the error `frontend_args_invalid`, which names the app’s
frontend. So a script drops the `loader` that it passes:

``` r

# blockr.session
serve(
  new_board(),
  plugins = custom_plugins(manage_project()),
  loader = rack_loader()
)
```

``` r

# blockr.storage
serve(new_board(plugins = list(new_record_storage_plugin())))
```

That holds as well for a loader of the script’s own that wraps
`rack_loader()`. The script drops the loader, and the function of its
own that makes it.

If the URL does not name a record, `rack_loader()` opens the script’s
board without its blocks, links and stacks. In blockr.storage, such a
URL opens the script’s board as it is. So if the app should open an
empty board for such a URL, the script builds its board without blocks.

## The backend

In blockr.session, the blockr option `session_mgmt_backend` gives the
backend: a pins board, a backend of class `rack_backend`, or a function
that returns one. Its default is `user_pins_board()`. On Posit Connect,
that function gives a board on the visitor’s own key, or on the app’s
own key if the visitor has none. Off Connect, it gives
[`pins::board_local()`](https://pins.rstudio.com/reference/board_folder.html).

In blockr.storage, two blockr options name the backend, and R reads them
as
[`serve()`](https://bristolmyerssquibb.github.io/blockr.core/reference/serve.html)
builds the app:

- The blockr option `storage_backend` is `"pins"`, its default, if R
  serves the records on pins. Otherwise it is the URL of a service that
  speaks the storage API, as `"https://example.com/storage"`.
- The blockr option `pins_backend` is the pins backend on which R serves
  the records. It is `"connect"`, for Connect’s pins on the visitor’s
  own key, or a pins folder board, which R serves wherever it runs,
  Connect included. If it is unset, R serves the records on
  [`pins::board_local()`](https://pins.rstudio.com/reference/board_folder.html)
  off Connect. On Connect, R refuses to start without it.

R stops the app if one of the two has a value that R would not use. It
refuses `"connect"` off Connect, a pins backend beside a service’s URL,
and any other value, a function or a board of another kind included. A
board goes only into the R option, as
`options(blockr.pins_backend = board)`, since an environment variable
holds a string.

Each value of `session_mgmt_backend` has this place in blockr.storage:

| Value of `session_mgmt_backend` | In blockr.storage |
|----|----|
| `user_pins_board`, its default, or a function of the script’s own that does the same: a board on the visitor’s key on Connect, and a local board elsewhere | Nothing, so the script drops the option. On Connect, the deployment sets `pins_backend` to `"connect"` ([Deployments on Connect](#deployments-on-connect)) |
| [`pins::board_local()`](https://pins.rstudio.com/reference/board_folder.html) | Nothing, so the script drops the option |
| A pins folder board, as [`pins::board_folder()`](https://pins.rstudio.com/reference/board_folder.html) gives, or a function that returns one | The blockr option `pins_backend`, set to that board |
| A board on the app’s own Connect key, as [`pins::board_connect`](https://pins.rstudio.com/reference/board_connect.html) gives | Nothing, so the script drops the option, and its deployment changes ([One backend for every visitor](#one-backend-for-every-visitor)) |
| A backend of class `rack_backend` | The blockr option `storage_backend`, set to the URL of a service that speaks the storage API ([The rack layer](#the-rack-layer)) |
| A pins board of another kind, as [`pins::board_s3()`](https://pins.rstudio.com/reference/board_s3.html) gives | The blockr option `pins_backend`, set to a pins folder board, or `storage_backend`, set to the URL of a service, since R does not serve records on any other kind of board |

If a script set `session_mgmt_backend` to a function that returns a
board, it sets `pins_backend` to the board itself:

``` r

# blockr.session
options(
  blockr.session_mgmt_backend = function() pins::board_folder("/srv/blockr")
)
```

``` r

# blockr.storage
options(blockr.pins_backend = pins::board_folder("/srv/blockr"))
```

The function `user_pins_board()` goes with the option. A script that
calls it, as in a function of its own for `session_mgmt_backend`, drops
the call.

## The avatar

In blockr.session, `avatar_navbar_item()` makes an item for the navbar
of blockr.dock. The item shows the initials of the user who signed in. A
dock app appends it to the bar with the `custom_navbar()` of blockr.dock
0.2.0, which puts it last. In blockr.storage, the avatar is one of the
plugin’s storage controls, with the id `avatar`. The dock draws it with
the other storage controls, in the part `storage` of its navbar. A dock
app that appended the avatar appends blockr.dock’s
`navbar_storage("avatar")` instead, which draws the avatar at the end of
the bar:

``` r

# blockr.session
serve(
  new_dock_board(blocks = c(a = new_dataset_block("iris"))),
  plugins = custom_plugins(manage_project()),
  navbar = custom_navbar(avatar_navbar_item())
)
```

``` r

# blockr.storage
serve(
  new_board(
    blocks = c(a = new_dataset_block("iris")),
    plugins = list(new_record_storage_plugin())
  ),
  navbar = c(default_navbar(), navbar_storage("avatar"))
)
```

## Drafts

In blockr.session, the blockr option `session_autosave` turns drafts on.
It gives the seconds between two checks of the board, and blockr.session
writes each draft to the backend, as a pin. If it is unset, or 0 or
less, drafts are off.

In blockr.storage, the plugin writes drafts in every app by default. It
writes them to the browser’s own storage, so drafts need no backend. If
the plugin finds unsaved work on the board, it writes a draft. The
blockr option `storage_drafts` says when the plugin checks the board
after a change:

- With its default, `TRUE`, the plugin checks 5 seconds after the first
  change.
- With a number, it checks that many seconds after the first change, and
  with 0, after every step.
- With `FALSE`, it does not write drafts, and leaves out the drafts
  button.

Each value of `session_autosave` has this place in blockr.storage:

| Value of `session_autosave` | In blockr.storage |
|----|----|
| Unset | Nothing, since the plugin writes drafts by default |
| A number of seconds above 0 | The blockr option `storage_drafts`, set to that number |
| 0, a negative number, `NA` or `FALSE`, which turn drafts off | The blockr option `storage_drafts`, set to `FALSE` |

The value 0 turns drafts off in blockr.session, but has the plugin check
after every step in blockr.storage. So a script never carries a 0 over.

The blockr option `session_draft_ttl` becomes `storage_draft_ttl`: the
number of days that a draft lasts, 7 by default. In blockr.session, a
draft expires only if no record holds its board. Its days count from
when blockr.session first wrote it. In blockr.storage, every draft
expires. Its days count from when the plugin last wrote it. The plugin
takes a number of days above 0. In blockr.session, a value of 0 or less
gives 7 days, so a script that sets such a value drops it.

``` r

# blockr.session
options(blockr.session_autosave = 30, blockr.session_draft_ttl = 14)
```

``` r

# blockr.storage
options(blockr.storage_drafts = 30, blockr.storage_draft_ttl = 14)
```

If `storage_drafts` or `storage_draft_ttl` has a value that the plugin
does not take, the plugin raises an error notification that names the
value, and does not write drafts.

## The Connect tag

The blockr option `session_connect_tag` becomes `storage_tag`, which
takes the same values: the name of a Connect tag, or its path, as
`Category/Name`. The plugin then lists only the records that carry the
tag. The plugin applies the tag to each record as it creates the record.
In blockr.session, the plugin applied the tag each time that it saved a
record. If Connect does not have the tag, a save fails with a message
that names the tag.

If a script sets `storage_tag` while `pins_backend` is not `"connect"`,
R stops the app with the error `storage_tag_invalid`. In blockr.session,
the tag did nothing off Connect. So a script that also runs off Connect
leaves the tag to its deployment on Connect. The deployment sets the
environment variable `BLOCKR_STORAGE_TAG` in the app’s settings.

``` r

# blockr.session
options(blockr.session_connect_tag = "Teams/Analytics")
```

``` r

# blockr.storage, on Connect
options(
  blockr.pins_backend = "connect",
  blockr.storage_tag = "Teams/Analytics"
)
```

## Blockr options

The package blockr.storage does not read the blockr options of
blockr.session, and does not raise an error for any of them. So a script
that still sets one runs as though it did not. The table gives the
blockr option that takes the place of each:

| Blockr option of blockr.session | In blockr.storage |
|----|----|
| `session_mgmt_backend` | `storage_backend` and `pins_backend` ([The backend](#the-backend)) |
| `session_autosave` | `storage_drafts` ([Drafts](#drafts)) |
| `session_draft_ttl` | `storage_draft_ttl` ([Drafts](#drafts)) |
| `session_connect_tag` | `storage_tag` ([The Connect tag](#the-connect-tag)) |

A blockr option is the R option of its name with the prefix `blockr.`,
or the environment variable of its name in capitals with the prefix
`BLOCKR_`. So a deployment that sets one of these as an environment
variable renames the variable in the same way, as
`BLOCKR_SESSION_CONNECT_TAG` becomes `BLOCKR_STORAGE_TAG`.

## The rack layer

In blockr.session, the rack layer reads and writes records in R. It
consists of `as_rack_id()`, `new_rack_id()`, `new_rack_record()` and the
functions whose names start with `rack_`. A backend of a deployment’s
own fills the rack generics, such as `rack_list()` and `rack_load()`. In
blockr.storage, the plugin reaches every backend through the storage
API, and nothing in R takes the place of the rack layer:

- A script that reads or writes records in R does so with the pins
  package, as the conversion of records does ([Records that
  blockr.session saved](#saved-records)).
- A backend of a deployment’s own becomes a service that speaks the
  storage API, and the blockr option `storage_backend` names the service
  by its URL. The vignette “Write a storage service” describes the API
  ([`vignette("storage-service", package = "blockr.storage")`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/storage-service.md)).

## Deployments on Connect

On Posit Connect, a deployment that saves records for its visitors takes
three steps:

1.  It sets the blockr option `pins_backend` to `"connect"`, in the
    app’s settings as the environment variable `BLOCKR_PINS_BACKEND`, or
    in the script.
2.  It associates a Visitor API Key integration with the app. The README
    of blockr.session calls it the Posit Connect integration, under API
    Integrations.
3.  It raises the integration’s maximum role from Viewer, which the
    README of blockr.session sets, to Publisher.

R refuses to start on Connect without `pins_backend`, and refuses
`"connect"` off Connect. So a script that also runs off Connect leaves
the option to the app’s settings on Connect. A script that runs only on
Connect may set it itself:

``` r

# blockr.storage, on Connect
options(blockr.pins_backend = "connect")
```

R exchanges each visitor’s session token for a key on the visitor’s own
account, through the integration, so that each visitor saves under their
own account. The key holds the lesser of the visitor’s role and the
integration’s maximum role. On Connect’s default roles, a key with the
Viewer role cannot create content. So a visitor whose key is capped at
Viewer opens records, but saves boards only as downloads. A maximum role
above Publisher would put an administrator’s rights into R’s process,
which holds the key. The visitors who save records need the Publisher
role on Connect too. The exchange needs Connect 2025.01.0 or later, or
Connect 2025.07.0 if the app has other integrations too.

A deployment of blockr.session on Connect without the integration saves
under the publisher’s account, through the app’s own key. In
blockr.storage, R never saves on the app’s own key. So without the
integration, the app shows a notification that names the missing
integration, and the visitors have no backend until the deployment
associates it. Without a backend, Save saves a download, and Open opens
an upload. The records that blockr.session saved under the publisher’s
account stay there, for the deployment to sort out by hand. An app that
anyone can open without a login does not get a key for its visitors at
all. Its visitors have no backend either, unless the deployment sets
`pins_backend` to a pins folder board or runs a service of its own.

## One backend for every visitor

A deployment of blockr.session keeps one backend that every visitor
shares if it sets `session_mgmt_backend` to a board on the app’s own
Connect key. The README of blockr.session suggests this setup, with
[`pins::board_connect`](https://pins.rstudio.com/reference/board_connect.html).
A deployment on Connect without the integration shares one backend too,
under the publisher’s account. In blockr.storage, R never saves on the
app’s own key. So a deployment that needs one backend for every visitor
does one of two things:

- It sets `pins_backend` to a pins folder board. The board’s folder lies
  on a disk that every R process of the app reaches. The user under whom
  R runs owns every record in the folder, and every visitor opens and
  saves every record.
- It runs a service of its own that speaks the storage API, and names
  the service’s URL in `storage_backend`.

## Records that blockr.session saved

Every pin that blockr.session saved, a record or a draft, carries the
pin tag `blockr-session`. Record storage writes and reads records under
the pin tag `blockr-board` alone. It does not convert anything that
blockr.session saved. So a pin of blockr.session holds no record for the
plugin. If the plugin reads such a pin, the backend answers `not_found`.
On a pins folder board, the plugin does not list such pins. On Connect,
it still lists them, unless `storage_tag` names a Connect tag that they
lack.

A deployment that keeps the records of blockr.session converts each one
in R, with the `convert_file()` of blockr.convert. It writes each JSON
board back as a new version of its pin, under the pin tag
`blockr-board`. So the record keeps its key, and each link to the record
opens it ([Links to saved records](#saved-links)). The plugin lists each
record under the title of its latest version. The plugin sets that title
to the name of the board each time that it saves. So the deployment
gives the new version the name of the converted board as its title. This
loop converts the records on a pins folder board:

``` r

# blockr.storage
board <- pins::board_folder("/srv/blockr")

for (pin in pins::pin_list(board)) {

  key <- basename(pin)
  meta <- pins::pin_meta(board, pin)

  if (!"blockr-session" %in% meta$tags || startsWith(key, "blockr-draft-")) {
    next
  }

  out <- file.path(tempfile(), paste0(key, ".json"))
  dir.create(dirname(out))

  blockr.convert::convert_file(pins::pin_download(board, pin), out = out)

  pins::pin_upload(
    board,
    out,
    pin,
    title = jsonlite::read_json(out)$board$name,
    tags = "blockr-board",
    versioned = TRUE
  )
}
```

For each pin of the board, the loop takes these steps:

1.  It skips the pin if its latest version lacks the tag
    `blockr-session`, as a record that the loop converted already does.
    It also skips each draft of blockr.session, whose key starts with
    `blockr-draft-` ([Drafts that blockr.session saved](#saved-drafts)).
2.  It converts the latest version of the pin into a JSON board, which
    it writes to the file `<key>.json`.
3.  It adds that file to the pin as its latest version, with the board’s
    name as the title and the tag `blockr-board`. It passes
    `versioned = TRUE`, since a pins folder board otherwise replaces the
    version of a pin that holds only one.

The function `convert_file()` leaves out each object that the R session
cannot rebuild, such as a block whose package is not installed. It names
each such object in a warning. So a deployment installs the packages of
its app before it converts. The versions that blockr.session saved stay
as they were, under the tag `blockr-session`. If the plugin reads one of
them, the backend still answers `not_found`. The conversion takes the
board’s name from the `board_name` board option of the saved board. So
the plugin lists a converted record, and opens it, under the name that
its board held when blockr.session saved it. In blockr.session, a record
opened under its title instead.

On Connect, the same loop converts the records on
[`pins::board_connect()`](https://pins.rstudio.com/reference/board_connect.html),
with a key that may add versions to each record, such as an
administrator’s key. There,
[`pins::pin_list()`](https://pins.rstudio.com/reference/pin_list.html)
names each pin with its owner, as `jane/sales-review`, so the loop takes
the key from the name with `basename()`. Connect takes a title of 3 to
1024 characters. If the name of a converted board has another length,
such as “Q3”, Connect refuses the upload of its pin. The deployment then
gives that pin its key as the title. The plugin does not save the board
again until the user renames it. The plugin applies the Connect tag of
`storage_tag` only when it creates a record. So if the deployment sets
`storage_tag`, it also applies that Connect tag to each record that it
converts. Connect’s API applies a tag to a content item with a `POST` of
the tag’s id to `/v1/content/{guid}/tags`. The function
[`pins::pin_meta()`](https://pins.rstudio.com/reference/pin_meta.html)
gives the guid of a pin as `meta$local$content_id`.

A deployment that saved its records through a backend of its own may
serve them through a service of its own. It converts the records that it
keeps in the same way.

## Links to saved records

A URL names a record in `id`, `user` and `version`, as in
blockr.session. So a link to a record of blockr.session opens the record
that its `id` names, once the deployment has converted the record. A
link that names a version names one that blockr.session saved, since the
conversion adds a version rather than changing one. If the plugin reads
that version, the backend answers `not_found`.

The plugin does not read any other parameter of the URLs of
blockr.session, and leaves each of them in the URL:

- A link that names its record in `board_name` alone opens the script’s
  board, like a URL that does not name a record. In blockr.session,
  `board_name` named the record if `id` was missing.
- A link with `new` or `recover` opens the record that its `id` names,
  or else the script’s board.
- A bare `recover` no longer opens the list of drafts. The plugin’s
  drafts button shows whenever a draft waits, unless `storage_drafts` is
  `FALSE`.

## Drafts that blockr.session saved

The drafts of blockr.session are pins under the tag `blockr-session`, at
keys that start with `blockr-draft-`. The plugin keeps its own drafts in
the browser, and never offers a draft of blockr.session. So before the
deployment moves to blockr.storage, each user takes two steps:

1.  The user restores the unsaved work that such a draft holds.
2.  The user saves that work as a record, which the deployment then
    converts with the others.

A deployment may then delete the drafts with pins in R:

``` r

# blockr.storage
board <- pins::board_folder("/srv/blockr")

names <- pins::pin_list(board)
pins::pin_delete(board, names[startsWith(basename(names), "blockr-draft-")])
```

## The functions that go

The table gives each function of blockr.session that is gone, with what
takes its place.

| Function of blockr.session | In blockr.storage |
|----|----|
| `manage_project()` | [`new_record_storage_plugin()`](https://bristolmyerssquibb.github.io/blockr.storage/dev/reference/new_record_storage_plugin.md), in the `plugins` of [`new_board()`](https://bristolmyerssquibb.github.io/blockr.core/reference/new_board.html) |
| `manage_project_server()` and `manage_project_ui()` | Nothing, since the plugin’s module gives its storage controls, which the frontend draws in the browser |
| `rack_loader()` | Nothing, since the plugin opens the record that the URL names |
| `user_pins_board()` | The blockr option `pins_backend` ([The backend](#the-backend)) |
| `avatar_navbar_item()` | The `navbar_storage("avatar")` of blockr.dock |
| `as_rack_id()`, `new_rack_id()`, `new_rack_record()`, `rack_acl()`, `rack_append()`, `rack_capabilities()`, `rack_content_hash()`, `rack_create()`, `rack_delete()`, `rack_download()`, `rack_exists()`, `rack_find_users()`, `rack_info()`, `rack_list()`, `rack_load()`, `rack_name()`, `rack_purge()`, `rack_records()`, `rack_rename()`, `rack_set_acl()`, `rack_set_tags()`, `rack_share()`, `rack_shares()`, `rack_tags()`, `rack_unshare()` and `rack_upload()` | Nothing in R, since the plugin reaches every backend through the storage API ([The rack layer](#the-rack-layer)) |

The function of blockr.storage that a script calls is
[`new_record_storage_plugin()`](https://bristolmyerssquibb.github.io/blockr.storage/dev/reference/new_record_storage_plugin.md).
