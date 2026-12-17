# The client of blockr.storage

The client of blockr.storage is the TypeScript in `srcts/`, which the
package runs in the browser. It holds the package’s storage plugin,
Record storage, and the client of the storage API, through which the
plugin reaches every backend. The plugin’s controls, its key chooser,
its dialog of records, its dialog of versions and its sharing settings
call that client alone, so that they know no backend. R serves the
storage API at an endpoint of the page’s Shiny session, which the
plugin’s one request, `backend`, names ([What R
serves](#what-r-serves)).

This guide maps the source, follows how an operation of the storage API
reaches a backend, and follows the plugin as it starts, saves and opens
boards, and as the user works in its dialogs and shares a record
([Record storage](#record-storage)). It also follows the drafts of
unsaved work that the plugin keeps in the browser’s own storage
([Drafts](#drafts)). For each module, it names the entry point, the data
that the module holds, the modules that it calls and the tests that show
how it behaves. The [TypeScript
reference](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/index.md)
documents the module that core mounts for the plugin’s class.

## The source

Each directory of `srcts/` is a module. A lint rule in
[`eslint.config.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/eslint.config.ts)
has every file outside a module import it through its `index.ts`, so the
`index.ts` of a module names what it offers.

| Directory | What it holds |
|----|----|
| [`modules/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/modules) | The module of the plugin’s class, which the build bundles into `inst/js/record-storage.js`. |
| [`plugin/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/plugin) | Record storage: its storage controls, saving, opening and New, what the dialogs do, drafts, and what outlives the opening of a board. |
| [`drafts/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/drafts) | The drafts in the browser’s IndexedDB, the Web Locks that tell which page still writes each draft, and the drafts dialog. |
| [`chooser/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/chooser) | The key chooser, the dialog in which the user picks the key of the record that a save creates. |
| [`records/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/records) | The dialog of records, which “All workflows…” opens, and the dialog of versions, which “All versions…” opens. |
| [`sharing/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/sharing) | The sharing settings, the dialog in which the user sets who may open a record of theirs. |
| [`overlay/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/overlay) | How the plugin’s dialogs open at the end of the page’s body and close, and the look that they share. |
| [`labels/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/labels) | The text that the controls and the dialogs show, such as how long ago a version was saved. |
| [`zip/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/zip) | The zip file in which the dialog of records downloads several records. |
| [`icons/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/icons) | The icons of Lucide that the plugin draws, which the build bundles into the package’s vendor file. |
| [`client/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/client) | The client of the storage API, with a method for each operation, which sends the operation to a service or to R. |
| [`testing/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/testing) | What the tests of the plugin share: a backend in memory, a stand-in for the Web Locks API, the plugin started on core’s `CoreApi` for tests, and a generator of random numbers from a seed. |
| `api/` | The types of the storage API, which Hey API writes from its description, and which git ignores. |
| [`build/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/build) | The build, which bundles the modules, and the script that copies the files of the site’s page of the storage API. |

The storage API is described in
[`inst/storage-api.json`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/inst/storage-api.json),
an OpenAPI 3.1 file. It gives the sixteen operations with their args,
their replies and their failures, the capability that gives each
operation, and the status of each failure’s code over HTTP. It gives an
example of the args and the reply of each operation, and of each
failure. A service of a deployment’s own is written against it, in any
language. The site renders it on the page [The storage
API](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/storage-api.md).
The vignette [Write a storage
service](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/storage-service.md)
documents the API for whoever writes such a service.

### What the scripts write

Before each npm script that reads the client, `typecheck`, `lint`,
`test`, `build` and `docs`, Hey API writes the types of the storage API
from `inst/storage-api.json` into `srcts/api`, through its plugin
`@hey-api/typescript`, as
[`openapi-ts.config.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/openapi-ts.config.ts)
has it. Git ignores `srcts/api`. So the types of the client always come
from the description, and the two cannot drift.

Hey API writes a type for each schema of the description, with the
schema’s description as its comment, such as `ReadVersionReply`. For
each operation, it writes the type of its data, such as
`ListRecordsData`, which names the operation by its URL,
`/list_records`, and holds its args in `body`, and the type of its
reply, such as `ListRecordsResponse`. The configuration patches one
schema, `Board`, into a string, since the client takes and gives a board
as the text of its JSON.

The build, `npm run build`, runs
[`srcts/build/build.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/build/build.ts):

| File | What the build writes it from | Who reads it |
|----|----|----|
| `inst/js/<name>.js` | Each module in `srcts/modules/`, unminified, through blockr.core’s build preset, `@blockr/core/build`, which extends blockr.ui’s, as `inst/js/record-storage.js` from `srcts/modules/record-storage/index.ts` | The page |
| `inst/js/vendor-<hash>.js` | The packages that `package.json` lists in `dependencies`, fflate alone, and the icons that `srcts/icons/index.ts` lists, minified, with a hash of the file’s content in its name | The modules, which import them from it |
| `inst/js/LICENSES` | The licenses of what the vendor file holds, through blockr.ui’s `licenses()` | Whoever reads the package’s code, as the field `Copyright` of `DESCRIPTION` says |
| `inst/js/preload.json` | What each file imports up front | Core’s R code, which names those files in the head of the page |

The module imports React, React Aria’s components, blockr.ui’s
components and core’s helpers in `@blockr/core/util`, which the page’s
import map names, so the bundle holds none of them. It imports fflate
and its icons from the vendor file, as blockr.dock’s modules do. The
vendor check of blockr.ui fails a build that puts code from
`node_modules` into the module itself. Git keeps what the build writes
into `inst/js`, since `R CMD check` and CRAN run no Node, and CI checks
that a rebuild changes nothing there.

Another script, `npm run docs`, writes the TypeScript reference into
`vignettes/articles/typescript`, which git ignores too. After TypeDoc,
it runs
[`srcts/build/assets.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/build/assets.ts),
which copies the description and Scalar’s bundle into `pkgdown/assets`
for the page of the storage API. It takes the bundle from Scalar’s
package, which it fetches at the version that it pins, and installs none
of the packages that Scalar’s package depends on, since the bundle holds
their code. Git ignores those copies as well.

## How an operation reaches a backend

The plugin makes the client with `createStorageClient()`, from R’s reply
to its request `backend`, which names the backend and the URL to send
each operation to. Where the reply names a service, the URL is the
service’s. Where it names `connect` or `folder`, the URL is that of R’s
endpoint, at which R serves the storage API on Connect or on a pins
folder. The client sends each operation to the URL in the same way,
whoever serves the API there.

Each method takes the operation’s args as one object, and resolves with
its reply, as `listRecords()` sends `list_records`. The args and the
replies keep the API’s snake_case.

Within the client, a board is the text of its JSON, as
`core.store.save()` writes it and `core.store.open()` opens it. So
`createRecord()` and `addVersion()` take that text, and `readVersion()`
gives it.

### To the backend

1.  The method splits the board, where its args hold one, from the other
    args.
2.  The client POSTs the args as JSON to the backend’s URL, with the
    operation’s name appended to the URL’s path. An operation that
    carries a board, `create_record` or `add_version`, sends the board’s
    text alone as the body instead, as `core.store.save()` wrote it, and
    its other args in the URL’s query. So the backend can store the
    board as it came.
3.  The call carries the header `Content-Type: application/json`, and
    the browser’s own credentials, through `credentials: "include"`. The
    client adds no credential of its own.
4.  The backend replies with the status 200 and the reply, or with the
    status of a failure’s code and the failure,
    `{ "error": { "code", "message", "sign_in" } }`.
5.  The method resolves with the reply, and with a board as the text of
    its JSON. It rejects with a `StorageError` of the failure’s code and
    message instead.

### Failures

A method rejects with a `StorageError`, whose `code` is the code of the
backend’s failure, such as `not_found`. Its `message` is the failure’s
message, which is for the user to read. A failure of the code
`unauthorized` may carry the URL of the service’s sign-in, in `signIn`.

A backend fails with the code `failed` if no other code names why the
operation failed. On Connect, R fails with `failed` and Connect’s
message for a failure of Connect that no other code stands for ([The
Connect backend](#the-connect-backend)).

The client gives the code `failed`, with a message of its own, to a
failure that the backend did not report:

- A backend that could not be reached.
- A backend that replied with a status of no code, or with no JSON of
  the API, such as a failure of another code than its status gives. R
  replies with the status 500 and the error’s text, rather than a
  failure, to an operation that fails for a fault of its own, such as a
  folder that it cannot write. The text of an error of R may name
  internal paths, so the client does not show it.

A reply of the status 401 that holds no failure of the API rejects with
`unauthorized` instead. Such a 401 still says that nobody is signed in.
Posit Connect gives such a reply itself, with a page of HTML, to a call
without a sign-in to an API that only signed-in users may open. A proxy
that signs users in does the same. The error then carries a message of
the client’s own, and no `signIn`. A 401 with the failure of another
code still rejects with `failed`.

The client checks that a reply is a JSON object, and that a board in a
reply is one too. It does not check each member of a reply against the
description.

## What R serves

The method of `plugin_requests()` for the plugin’s class gives one
request, `backend`, which the plugin sends once for each page. The
constructor
[`new_record_storage_plugin()`](https://bristolmyerssquibb.github.io/blockr.storage/dev/reference/new_record_storage_plugin.md)
makes the plugin, of class
`c("record_storage_plugin", "storage_plugin", "plugin")`, and the id of
its class is `blockr.storage-record_storage_plugin`. The [R
reference](https://bristolmyerssquibb.github.io/blockr.storage/dev/reference/new_record_storage_plugin.md)
describes the request and the blockr options that choose the backend.

R answers `backend` as core answers every request, with each value as an
array of one, and names the backend:

| Where | Reply |
|----|----|
| The blockr option `storage_backend` gives the URL of a service | `{ "backend": "service", "url": ... }`, with that URL |
| The blockr option `pins_backend` gives a pins folder board, or is unset off Posit Connect | `{ "backend": "folder", "url": ... }`, with the URL of R’s endpoint |
| The blockr option `pins_backend` is `"connect"`, and R holds the visitor’s key ([The visitor’s key](#the-visitors-key)) | `{ "backend": "connect", "url": ... }`, with the URL of R’s endpoint |

To serve a pins folder, or Connect once it holds the visitor’s key, the
request registers R’s endpoint on the page’s Shiny session, with
`session$registerDataObj()`. Shiny hands the endpoint the whole HTTP
request, inside the session, so that R answers each operation there as a
service does. The URL is relative to the page, and holds a query of
Shiny’s, which the client keeps as it appends the operation’s name to
the path. The endpoint lives as long as the page’s Shiny session.

R writes the body of `create_record` and `add_version`, the board’s
text, to the pin as it came, without reading it. It writes the reply of
`read_version` around that text, without reading the board either, so
that R holds no board state.

### The visitor’s key

On Posit Connect, where the blockr option `pins_backend` is `"connect"`,
R serves the storage API with the visitor’s own key of Connect’s API, so
that each visitor saves under their own account. R gets the key from
Connect in exchange for the visitor’s session token, and keeps it, so
that no reply carries it to the browser. The request `backend` takes
these steps, each call on the app’s own key, `CONNECT_API_KEY`, at the
address that `CONNECT_SERVER` gives:

1.  It lists the integrations that Connect associates with the app,
    through `GET /v1/content/{guid}/oauth/integrations/associations`,
    with the app’s GUID from `CONNECT_CONTENT_GUID`. Where none of them
    has the template `connect`, the Visitor API Key integration, the
    request fails. Connect associates none with an app that is open to
    anyone without a login.
2.  Where the page’s Shiny session names no user, the request fails.
    Shiny takes the user from the header `Shiny-Server-Credentials`,
    which Connect sets for a visitor who is signed in.
3.  It posts the visitor’s session token, from the header
    `Posit-Connect-User-Session-Token` of the HTTP request that opened
    the session, to `/__api__/v1/oauth/integrations/credentials`. The
    call is a token exchange of [RFC
    8693](https://datatracker.ietf.org/doc/html/rfc8693) that requests
    `urn:posit:connect:api-key`, sent as a form, as connectapi’s
    `get_oauth_credentials()` sends it. Where the app has other
    integrations too, it names the Visitor API Key integration in
    `audience`, which needs Connect 2025.07.0, while the exchange needs
    2025.01.0.
4.  It keeps the key under the session token, registers R’s endpoint,
    and replies `connect`.

Each exchange gives a new key, which Connect binds to the R process that
asked for it, and deletes as that process exits. So R keeps each key in
its process, and exchanges a session token once for each process. The
function of each operation takes the key that the process keeps under
the session’s token, and exchanges the token itself where the process
keeps none. The key holds the lesser of the visitor’s role and the role
that the integration caps it at. R never falls back to the app’s own
key, on which every visitor would save under the publisher’s account.
Where Connect gives no key, the request fails with Connect’s status and
error. Since `pins_backend` asks for the visitor’s key, each failure
names what is missing, and R never answers that there is no backend.

The tests of the exchange run against fixtures of Connect’s replies, in
[`tests/testthat/_fixtures/connect/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/tests/testthat/_fixtures/connect).
A run of the tests records them if the environment variables
`CONNECT_SERVER`, `CONNECT_API_KEY_A` and `CONNECT_API_KEY_B` name a
Connect server and the keys of two accounts on it, both of the Publisher
role. Only content that runs on Connect can exchange a session token, so
the run deploys the small plumber API of
[`tests/testthat/connect-api/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/tests/testthat/connect-api)
to the server, which makes the calls from inside Connect, and deletes it
as the run ends. The first account owns the API. The run gives the
second account the role `viewer` on the API and calls the API with the
second account’s key. This way, the API exchanges the session token of a
visitor who does not own the API. The run checks that the key from the
exchange names the second account. For an app with two integrations, the
run needs a second integration on the server besides the Visitor API Key
integration, which an administrator adds. One of the template
`anthropic` with a made-up key will do, since the run never uses it.

### The Connect backend

Once R holds the visitor’s key, its endpoint serves each operation of
the storage API through Connect’s API, on that key. So a visitor reaches
only the records that their own key reaches. The function
`connect_operations()` in
[`R/connect-backend.R`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/R/connect-backend.R)
makes the operations, and `connect_perform()` in
[`R/connect-api.R`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/R/connect-api.R)
makes each call to Connect. The [R
reference](https://bristolmyerssquibb.github.io/blockr.storage/dev/reference/new_record_storage_plugin.md)
says what a visitor sees on Connect: records as pins, keys, failures,
capabilities, shares and the Connect tag.

A record is a pin, a content item of the category `pin` that the
record’s key names, and each version of the record is a bundle of that
content item. Each operation on a record first finds its content item
through `GET /v1/content?name=<key>&include=owner`, as the pin of that
name that the record’s owner owns. Then R makes these calls, at paths
under `/__api__` but for the files of a version:

| Operation | What R calls |
|----|----|
| `capabilities` | None. R gives every capability, and Connect refuses an operation that the visitor’s key may not make |
| `user` | `GET /v1/user` |
| `list_records` | `GET /v1/content?include=owner`, or `GET /v1/search/content?q=tag:"<tag>"&include=owner` page by page if the Connect tag is set. R keeps the pins whose `app_role` is not `none` |
| `record_versions` | `GET /v1/content/{guid}/bundles`, page by page |
| `read_version` | The version’s `data.txt`, then the file that it names, from the path `/content/{guid}/_rev<version>/` |
| `suggest_key` | `GET /v1/user`, then `GET /v1/content?name=<key>&include=owner` for each key that R tries, until the visitor owns no content item of that name |
| `create_record` | `GET /v1/user` for the visitor’s username, `POST /v1/content`, then `GET /v1/tags` and `POST /v1/content/{guid}/tags` if the Connect tag is set. Then R uploads and deploys the first version as `add_version` does. If a call after `POST /v1/content` fails, `DELETE /v1/content/{guid}` frees the key again |
| `add_version` | `POST /v1/content/{guid}/bundles` with the version’s bundle, `POST /v1/content/{guid}/deploy`, then `GET /v1/tasks/{id}` until the deploy finishes. If the deploy fails, `DELETE /v1/content/{guid}/bundles/{id}` |
| `delete_version` | `DELETE /v1/content/{guid}/bundles/{version}` |
| `delete_record` | `DELETE /v1/content/{guid}` |
| `access` | `GET /v1/content/{guid}/permissions`, then `GET /v1/users/{guid}` or `GET /v1/groups/{guid}` for the name of each share |
| `set_access` | `PATCH /v1/content/{guid}` |
| `share` | `GET /v1/content/{guid}/permissions`, then `PUT /v1/content/{guid}/permissions/{id}` on the principal’s permission, or `POST /v1/content/{guid}/permissions` if the principal holds none |
| `unshare` | `GET /v1/content/{guid}/permissions`, then `DELETE /v1/content/{guid}/permissions/{id}` |
| `find_users` | `GET /v1/users?prefix=<query>`, page by page |
| `find_groups` | `GET /v1/groups?prefix=<query>`, page by page |

R writes the files of each version itself, with `write_bundle()` in
[`R/connect-bundle.R`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/R/connect-bundle.R),
rather than through pins. A save through pins makes at least six calls
to Connect, and a read through pins makes at least six. R makes at least
four for a save, and three for a read. The files follow pins’ own
format, so
[`pins::pin_download()`](https://pins.rstudio.com/reference/pin_download.html)
reads every record that R saved.

The function `connect_fail()` maps Connect’s failures to the codes of
the storage API, for the calls to Connect’s API and for the reads of a
version’s files alike:

- A 404 gives `not_found`, a 403 `forbidden`, and a 401 `unauthorized`.
- A 409 with Connect’s code 26 gives `key_taken`.
- A 400 with Connect’s code 5 gives `invalid_key`.
- Any other failure gives `failed`, with a message that says what R
  asked of Connect and what Connect answered.

R also fails with `failed` if Connect fails to deploy a version, or if
Connect does not have the Connect tag that the blockr option
`storage_tag` names ([Failures](#failures)).

The tests of the operations, in
[`test-connect-backend.R`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/tests/testthat/test-connect-backend.R),
call them through R’s endpoint, as the client does, against fixtures of
the calls that R makes to Connect. A fixture holds the calls of one test
in order: each call’s method, URL and body, and Connect’s reply. A test
fails if R makes other calls than the fixture holds, in another order,
with another body, or on another key than the visitor’s. The run that
records the fixtures of the exchange also records the fixtures of these
tests. It calls Connect from the R that runs the tests, with the first
account’s key as the visitor’s key, or with the second account’s key if
a test makes the second account the visitor. It creates the records that
each test needs, as either account, and deletes them as the test ends.
So the accounts share records with each other and with a group, and the
tests of `share`, `unshare` and `access` replay Connect’s own replies.
The second account adds a version, under a new name, to a record that
the first account shares with it as a collaborator. The first account
fails with 403 to add a version to a record that the second account
shares with it as a viewer. A fixture keeps only the test’s own records,
the two accounts, the group and the Connect tag of the run. The run puts
made-up values in place of the server’s address and of each account’s
names, email and GUID.

An administrator creates the group and the Connect tag on the server
once, since a key of the Publisher role may create neither. The group is
`blockr-storage-fixtures`, and the tag is `fixtures` beneath the
category `blockr-storage`, since Connect does not apply a category to
content. The run cannot make four cases: a failure of Connect, a deploy
that fails, a key whose role may not create or change content, and a
content item that another tool made, such as one with no title. Their
tests change the calls of a recorded fixture instead, with
`built_call()` and `change_reply()` in
[`helper-connect.R`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/tests/testthat/helper-connect.R).

## Record storage

The package lists the plugin’s class in its `._BLOCKR_MODULES_`, with
the module `js/record-storage.js`. So core runs the plugin in every app
wherever blockr.storage is installed, in place of its own storage
plugin. The module’s default export is the class without its id: its
`storage`, which gives the plugin’s `controls()`, `subscribe()` and
[`load()`](https://bristolmyerssquibb.github.io/blockr.core/dev/articles/typescript/Saving-and-opening.html#storageload),
and its `start`. The class keeps no state, so the board holds nothing
for it.

Opening a board starts core again, and the plugin’s `start` with it. So
what has to outlive an opening lives in the module, which loads once per
page:

- The backend, and the client of the storage API.
- The backend’s capabilities and user.
- The listing, which `list_records` gives.
- The open record, with its versions, and whether the user picked its
  version.
- The board object and the board’s text that the plugin opened or saved
  last.
- The blockr options of drafts, the drafts that wait, and whether the
  last write of a draft failed.

The function `recordStorage()` makes the class with that state, and the
module calls it once.

### Starting

1.  The plugin’s `storage.load()` sends the request `backend`, which
    core lets through before any board is open. If the page’s URL names
    no record, `storage.load()` resolves at once, and core opens the
    board that R sent. If the URL names a record, `storage.load()` opens
    that record instead, as [The URL](#the-url) describes.
2.  Once R replies, the plugin makes the client of the storage API from
    the reply.
3.  The plugin asks the backend’s `capabilities` and `user`.
4.  Once both replies have come, the plugin lists the records. As each
    reply comes, the plugin calls back through `subscribe()`, and the
    frontend draws the controls again.

Under the load lock, core calls no `storage.load()`, so the plugin sends
`backend` as its `start` first runs. Where the request fails, core tells
the user why, and the plugin sends the request again as the next board
opens. Until the backend has answered `capabilities` and `user`, Save is
greyed out, since the capabilities say whether the backend saves
records. Drafts do not wait for any of these replies, since the plugin
starts its work on drafts when each board opens ([Drafts](#drafts)).

### The controls

The controls are those of today’s piece of the navbar, in today’s order,
each one of core’s three kinds. They call a record a workflow, as
today’s do.

| Id | Kind | What it holds |
|----|----|----|
| `workflows` | Menu | The menu “Open”: the ten records of the latest saves other than the open one, each of which opens its record in place, then “All workflows…”, “New workflow” and “New in a new tab”. A record’s row says the record’s name, which each save sets to the name of its board, or the record’s key if the listing gives no name, with the record’s key and how long ago it was saved as its tooltip. Until the listing comes, and if it fails, the menu holds its last three rows alone. Under the load lock, the plugin leaves the menu out. |
| `drafts` | Button | “1 draft” or “3 drafts”, with the tooltip “Unsaved work from an earlier session”. The button opens the drafts dialog, and shows only while drafts wait ([Drafts](#drafts)). |
| `status` | Status | The save status: “Saving…” while a save runs, “Saved as draft” once the plugin wrote the board’s draft, “Autosave failed” if that write failed, “Read-only” if the backend saves nothing, “Not saved” while no record is open, and otherwise how long ago the open version was saved. While a record is open, the tooltip of that time, of “Saved as draft” and of “Read-only” names the record and gives the time when the open version was saved, as `sales-review · Saved at 14:32`, so that the user sees which record is open. The tooltip of “Autosave failed” says why the write failed. |
| `save-menu` | Menu | “Save…” alone while no record is open. Otherwise Save, “Save as new workflow…”, Download, the menu “Version history”, which holds the last three versions and “All versions…”, and “Share…”, which opens the sharing settings. |
| `avatar` | Status | The initials of the user whom a service or Connect knows, with the user’s name as its tooltip. The folder backend gives none. |

A record of another user shows the owner before the key, as
`jane/q3-cohorts`. So the tooltip of that record’s row reads
`jane/q3-cohorts · Saved 2 days ago`. Two records may hold boards of the
same name, as after “Save as new workflow…”, and their keys tell them
apart. Core’s basic frontend and the dock draw the tooltip of a menu’s
row as a line below the row’s label, so the user sees the key without
hovering. The rows of the version history mark the open version
“(Current)”, and grey it out. Save and “Save as new workflow…” carry the
shortcuts `Mod+S` and `Mod+Shift+S`, which every frontend binds.
“Share…” shows only on the user’s own records. It shows only where the
backend’s capabilities give `sharing` or `visibility`, and the folder
backend’s give neither. The plugin’s `subscribe()` calls back each
minute, so that the save status says how long ago anew.

Under the load lock, the controls leave out what opens a board: the
workflows menu, the drafts button, and the version history of the Save
menu. So the dialogs of records, of versions and of drafts do not open
under that lock. The save status still names the open record in its
tooltip.

If the plugin does not use the backend, the workflows menu lists no
records, and Save is greyed out ([A backend that the plugin does not
use](#a-backend-that-the-plugin-does-not-use)). If the backend saves
nothing, Save and “Save as new workflow…” are greyed out ([A backend
that saves nothing](#a-backend-that-saves-nothing)).

### Saving

Save takes these steps:

1.  Where no record holds the board, Save opens the key chooser.
2.  Where the store still holds the board object that the plugin opened
    or saved last, Save reports “No changes to save”.
3.  Where the object is new, but `core.store.save()` writes the same
    text, Save reports the same. This catches an edit that an undo took
    back. For drafts, the plugin then takes the board as saved, as when
    a save lands.
4.  Where the listing says that the user may only open another user’s
    record, Save opens the key chooser, with a line that says so.
5.  Otherwise Save adds a version through `add_version`. Where
    `add_version` refuses with `forbidden`, Save opens the key chooser
    in the same way. Where it refuses with `not_found`, the plugin drops
    the record, and Save opens the key chooser with a line saying that
    the record no longer exists.

“Save as new workflow…” opens the key chooser as well. The key chooser
creates the record through `create_record`, and the plugin holds that
record as open, with no reload. So “Save as new workflow…” opens
nothing, since the board on the page is the one that the new record
holds.

Both `create_record` and `add_version` take the board’s name beside the
board, and the backend keeps the name with the record. So `list_records`
gives the name of the board in each record’s latest version, without
reading the board, and the workflows menu shows it.

The key chooser is a modal dialog of blockr.ui’s components, with the
field “Workflow ID”:

1.  As the chooser opens, the plugin asks `suggest_key` for the field’s
    first value. At a first save, it passes the board’s name, and
    otherwise the record’s key, with `-copy` unless the record no longer
    exists.
2.  Until the reply comes, the field is empty, and a key that the user
    types meanwhile stays.
3.  As the user types, the chooser says where the user holds a record of
    that key in the listing, and Save stays greyed out until the key is
    free.
4.  Where `create_record` fails, the chooser stays open and shows the
    failure’s message.

The chooser checks no form of a key, since each backend takes the keys
that it can keep. It closes as the next board opens.

The plugin saves or opens one board at a time. While it does, Save,
“Save as new workflow…” and every control that opens a board grey out.

Once a save lands, the plugin keeps the board that it saved, for Save.
For drafts, it records the number of the undo list’s last step that Save
read with the board. It then checks the board on the page. So the plugin
deletes the board’s draft, or writes what changed while the save ran
([Drafts](#drafts)).

### Opening and New

A row of the workflows menu, or of the version history, opens its
version in these steps:

1.  The plugin reads the version through `read_version`.
2.  It checks the board on the page, so that the board’s unsaved work
    waits in a draft ([Drafts](#drafts)). It waits for that check for 2
    seconds at most.
3.  It opens the board’s text through `core.store.open()`, with no
    reload.
4.  It holds the record as open, with the board that the store opened as
    the one that the plugin opened last.

A record that does not open leaves the board as it was. Where the
backend fails, the plugin tells the user why. Where the store refuses
the board, core does.

“New workflow” checks the board in the same way, then opens the board
that R sent, through `core.store.open()` given no text, and drops the
record. Opening a board drops the requests that R still holds, so New
waits for R’s reply to `backend` first. “New in a new tab” opens the
page’s URL in a new tab, without the query parameters `id`, `user` and
`version`. It opens the tab before it awaits anything, since a browser
opens a tab only within the user’s click. A board that opens without the
plugin’s call, as where another plugin calls `core.store.open()`, holds
no record, so the plugin drops the record then too.

Download gives the open version as the backend stores it, in a file
named after the key, as `sales-review.json`.

### The sharing settings

“Share…” opens the sharing settings of the open record, a modal dialog
of blockr.ui’s components, whose title names the record, as “Share
sales-review”. The plugin passes `openSharing()` the record, the
backend’s capabilities, the plugin’s client of the storage API and the
log of blockr.storage. The settings close when the user closes them, and
when the next board opens.

The settings have three parts:

- The access says who may open the record, as four radios: Private,
  Restricted, Logged-in and Public. Private is the access `acl` with no
  shares, Restricted is `acl` with shares, Logged-in is `logged_in`, and
  Public is `all`. Picking a radio sets the access through `set_access`.
  Picking Private also removes every share through `unshare`.
- The shares are the users and groups that the record is shared with, as
  `access` gives them, collaborators on Connect included. Each share has
  a radio in the column “Can view” and one in the column “Can edit”,
  which set the share’s `writable` through `share`, and Remove, which
  calls `unshare`.
- The search is a field in which the user types the start of a name.
  Once the user pauses, the settings send `find_users` and
  `find_groups`, and list the users and groups that they find. Picking a
  user or a group shares the record with them through `share`, as “Can
  view”. The list greys out each user or group that holds a share
  already, as “Already shared” at the end of the row, since `share`
  would set that share to “Can view”.

In the shares and in the search, an icon before each name shows whether
it names a user or a group, and a screen reader reads a group’s icon as
“Group”. A user’s username follows their name, as `find_users` and
`access` give it, unless it is the name. How the backend names users is
its own concern: a backend whose usernames are email addresses gives the
email address as the username.

The shares and the search show under Restricted, Logged-in and Public.
Under Logged-in and Public, everyone may open the record, so a share
that can only view changes nothing. A share that can edit still lets its
user save the record, so the settings list only the shares that can edit
there, under “Who can also edit it”, each with Remove alone. Their
search then adds a share that can edit, and greys out each user or group
that can edit already, as “Can already edit”. The shares that can only
view stay, and show again when the user picks Restricted. When the user
removes the last share under Restricted, the settings keep Restricted
picked, so that the search stays and the user can add another share.

The settings read the access through `access` when they open, and show
“Loading…” until it comes. They run one change at a time, and read the
access again after each change, whether the change worked or not. While
a change runs, their controls take no input, but they keep the focus
rather than grey out, since a disabled control loses the focus to the
page. So they show what the backend holds. If a change or a search
fails, the settings show the failure’s message, and raise no
notification. Someone may remove a share in Connect’s own settings while
the sharing settings are open. If the user then removes that share, the
settings say that it is gone, by the name that they list it by. If what
failed is not a `StorageError`, it is a fault of code, since the client
turns each failure of a call into a `StorageError`. The settings then
also log it at the level error, through the log of blockr.storage, so
that its stack reaches the log. If the read after a change fails, they
show why in place of the access, the shares and the search, rather than
the access as it was before the change. If a change fails after the user
closed the settings, the plugin raises the failure as a notification,
which holds until the user opens the settings again.

The settings leave out what the backend’s capabilities do not give:

- Without `visibility`, the settings cannot call `access`, so they leave
  out the access and the shares, and show the search alone.
- Without `sharing`, they leave out the shares and the search. Since
  they can then neither add a share nor remove one, Private and
  Restricted are one radio: Restricted if the record has shares, and
  Private otherwise.
- Without `user_discovery`, the search leaves out users, and without
  `group_discovery`, it leaves out groups.

### The URL

The page’s URL names the open record in three query parameters, as
today’s does: `id` holds its key, `user` its owner and `version` its
version. A link made today names its record the same way. So it opens
the record once a deployment has converted it.

If the URL names a record as the page starts, `storage.load()` takes
these steps:

1.  It waits for R’s reply to the request `backend`, and for the
    backend’s `capabilities` and `user`.
2.  It reads the record’s version through `read_version`. The owner
    comes from `user`, or else from the backend’s `user`. The version
    comes from `version`, or else it is the latest.
3.  It resolves with the board’s text and a function `loaded()`. Core
    opens that board in place of the board that R sent, before anything
    is drawn or evaluated.

Once a board has opened, core calls `loaded()` with true if that board
came from `storage.load()`, and with false otherwise. The plugin holds
the record as open only if core passes true. Core calls `loaded()`
before the frontend draws the board, so the controls show the record
from their first draw.

If a step fails, `storage.load()` rejects with the reason, and core
opens the board that R sent. Core does the same if the store refuses the
record’s board, and then passes false to `loaded()`. In both cases, core
tells the user why through a notification of the code
`board_open_failed`. The plugin then holds no record open, so the next
save asks for a key rather than adding the board that R sent to the
record. The URL keeps naming the record, so that a reload tries it
again.

The first step fails if the plugin does not use the backend that R names
([A backend that the plugin does not
use](#a-backend-that-the-plugin-does-not-use)). Then `storage.load()`
rejects with the reason that the plugin gives the user.

If the URL names no record, `storage.load()` resolves at once. The
plugin reads no other parameter, such as today’s `board_name`, `new` and
`recover`, and leaves each of them in the URL.

From then on, the plugin keeps the URL in step with the open record:

| Event | The URL |
|----|----|
| A record opens, from the URL, a row of the workflows menu or the version history | Names the record |
| A save adds a version to the open record | Names the record, without `version` |
| A save creates a record, at a first save or through “Save as new workflow…” | Names the new record |
| New, a save that finds the record deleted, or a board that opens without the plugin’s call | Names no record |

The URL names `user` for every record. So the URL opens the record for
every user who may open it. Today’s URL leaves `user` out if the user
owns the record. If a URL does not name `user`, the plugin reads the
record of the backend’s `user`, as step 2 above says. Once that record
opens, the plugin replaces the URL with one that names `user`. The URL
names `version` only if the user picked the version, in the version
history or in a link, and the next save drops `version` from the URL.
The plugin replaces the URL in place, through `history.replaceState()`.
So Back leaves the app rather than opening the record before, which
could drop unsaved work. The plugin keeps every other parameter of the
URL, such as the dock’s `view`.

Under the load lock, the page opens its opening board whatever the URL
names. So the plugin leaves the URL as it is, and takes no record from
it as open.

### The dialog of records

“All workflows…” opens the dialog of records, a modal dialog of
blockr.ui’s components, with a search field, Upload, a table of the
records, and Close. The plugin lists the records again when the dialog
opens, and the table shows the listing that the plugin holds until the
new one comes. The dialog closes when the next board opens.

The dialog asks the plugin for all that it shows and does, through the
`RecordsSource` that the plugin passes to `openRecords()`. So it knows
no backend, and the plugin holds what the controls and the dialog share,
such as the listing and the open record.

- The search field filters the records by the names of their boards,
  their keys and their owners, ignoring case and accents, as core’s
  searches do. The table shows ten rows, and ten more as it scrolls to
  its end. The backend neither searches nor pages.
- Each row shows the name of the board in the record’s latest version,
  with the record’s key below it in a muted line, as the workflows menu
  does. The key has its owner before it if another user owns the record.
  If the listing gives no name for the record, as for a pin that another
  tool created, the row shows the key alone. The row also shows how long
  ago the record was saved. It has Load, which closes the dialog and
  opens the record in place, a link that opens the record in a new tab,
  Download and Delete.
- A row expands to the record’s versions, which the plugin asks
  `record_versions` for. Each version has the same four, but the open
  version has no Load and no Delete, and the latest version has no
  Delete, since `delete_version` refuses it. If the backend keeps no
  versions, as its capability `versioning` says, no row expands.
- A record’s row has a checkbox that selects the record, and the
  header’s checkbox selects every record that the search leaves, the
  rows that the table does not show yet included. A version’s row has no
  checkbox. The selection downloads the records that it holds, and
  deletes those of them that the user owns.
- The link opens the page’s URL, which names the row’s record as [The
  URL](#the-url) describes. The link of a version’s row names the
  version in `version` as well.

Download gives the JSON board that a version stores. A record’s latest
version comes in a file named after its key, as `sales-review.json`, and
a version in a file named after the key and the version, as
`sales-review_v6.json`. Several records come as one zip file,
`workflows.zip`, which the browser builds itself. The zip file holds
another user’s record in a folder named after its owner, as
`john/q3-cohorts.json`, and compresses each file.

Delete shows only on the user’s own records and their versions. A user
whose share is `writable` may add versions to another user’s record, but
deletes nothing of it. Delete asks first, in a dialog of blockr.ui’s
that names the record, the version or how many records the selection
holds. After a delete, the plugin lists the records again. Deleting the
open record leaves its board on the page, and the plugin drops the
record, so that the next save asks for a key.

Upload takes one or several files, and stores each in turn as a new
record:

1.  Upload opens the browser’s file picker within the user’s click,
    since a browser opens a file picker only there.
2.  For each file, the plugin reads the board through
    `core.store.read()`, which checks it as the store would open it. It
    skips a file that the store refuses, a file of today’s stack among
    them.
3.  It asks `suggest_key` for a key from the file’s name without
    `.json`, such as `sales-review-1` for `sales-review (1).json`. So an
    upload never adds a version to another record.
4.  It creates the record through `create_record`, with the name of the
    board in the file. If the backend refuses the key, as when another
    page took it in the meantime, it skips the file.
5.  Once every file is done, the plugin lists the records again, and
    tells the user what it uploaded and why it skipped each file it
    skipped.

If the backend’s capability `saving` is false, the dialog leaves out
Upload and Delete.

### The dialog of versions

“All versions…”, the last row of the version history, opens the dialog
of versions, a modal dialog of blockr.ui’s components. Its title names
the open record, as “All versions of sales-review”, and it holds a table
of the record’s versions, and Close. The plugin lists the versions again
through `record_versions` when the dialog opens, and the table shows the
versions that the plugin holds until the new ones come. The dialog and
the version history show the same versions. The dialog closes when Load
opens a version, and when the next board opens.

The dialog asks the plugin for all that it shows and does through the
same `RecordsSource` as the dialog of records, which the plugin passes
to `openVersions()`.

- The table shows ten rows, the latest version first, and ten more as it
  scrolls to its end.
- Each row shows the version and how long ago it was saved. It has Load,
  the link, Download and Delete, as a version’s row in the dialog of
  records has them. The open version has no Load and no Delete, and the
  latest version has no Delete.
- Delete shows only if the user owns the record, and asks first. After a
  delete, the plugin lists the versions again.

If the backend’s capability `saving` is false, the dialog leaves out
Delete.

### Drafts

The plugin writes drafts of unsaved work to the browser’s own storage,
so that the work outlives a page that closes or crashes before the user
saves. The plugin writes a draft without calling a backend, so drafts
work with every backend, and also if the request `backend` fails. The
plugin reads the two blockr options of drafts through
`core.blockrOption()`, and R neither reads nor checks them:

- The blockr option `storage_drafts` says when the plugin checks the
  board after a change. With its default, `TRUE`, the plugin checks 5
  seconds after the first change, and with a number, that many seconds
  after it. With `0`, the plugin checks once the task that took the step
  ends. The value `FALSE` turns drafts off: the plugin does not write
  drafts, and the controls leave out the drafts button. Once the plugin
  has read the value, it stops following the board.
- The blockr option `storage_draft_ttl` is the number of days that a
  draft lasts, 7 by default.

Core gives each value as R sent it, so the value of an environment
variable comes as a string. The plugin reads such a string as R’s
`as.logical()` would, or else as R’s `as.numeric()` would. If a value is
one that the plugin does not take, the plugin raises an error of the
code `blockr_option_invalid` that names the value, does not write
drafts, and stops following the board. If R does not send the values,
the plugin raises an error of the same code that says why, and logs the
failure at error. It does not write drafts of that board either, and
reads the values again as the next board opens. Under the load lock, the
plugin does not write drafts either, and the controls leave out the
drafts button, since the user cannot open a draft’s board there.

A draft is a value in the database `blockr-storage` of the browser’s
IndexedDB, in its object store `drafts`, under the draft’s id:

| Property | What it holds |
|----|----|
| `id` | The id that the page minted through `core.mintId()` as it first wrote the draft, in the shape that the blockr option `rand_id` names, such as `calm_heron` by default. |
| `app` | The path of the page’s URL, so that two apps on one server keep their drafts apart. |
| `record` | The open record’s `owner`, `key` and `version`, and when that version was `saved`, or null for a board that no record holds. |
| `name` | The board’s name. |
| `board` | The board’s text, as `core.store.save()` writes it. |
| `written` | When the plugin last wrote the draft, in ISO 8601. An index of the object store orders the drafts by it. |

The browser keeps one such database for each origin, so the apps on one
server share it. The plugin does not ask the browser to keep its storage
through `navigator.storage.persist()`, so a browser that runs short of
space may delete drafts. If the browser closes the plugin’s connection
to the database, as when the user clears the site’s data, the plugin
opens the database again when it next needs it. When the plugin catches
a failure of the browser, it logs the failure at error, with what the
browser threw as the cause.

#### When the plugin writes a draft

Unsaved work is what undo can take back. When a board opens, the plugin
waits until every plugin’s `start` has run on it. It then records the
number that `core.store.lastUndoStep()` gives, the number of the undo
list’s last step, since the board holds no unsaved work yet. When a save
lands, the plugin records the number that Save read with the board. It
does so too when Save finds that the board’s text is the one saved last.
The board holds unsaved work while the store gives another number than
the one that the plugin recorded.

A step that undo does not take back leaves the number as it is. The dock
takes such a step when it switches the view, the DAG when it lays out a
board that holds no positions, and the assistant when it adds a message.
So the plugin does not write a draft of a board that only such steps
changed. After an undo back to where the plugin recorded the number, the
two numbers are the same again, and the plugin deletes the board’s
draft. In two cases, the numbers differ although the board holds no
unsaved work, and the plugin keeps a draft that it does not need:

- The user changes the board back by hand, as by typing an old value
  again. The draft then stays until the user saves, when Save finds no
  changes.
- Undos of two different origins take steps out of the middle of the
  undo list. The list can then come back to the steps that it held when
  the plugin recorded the number, but under another number.

Save compares the board with the one that it opened or saved last, not
the numbers. So Save still adds a version after steps that undo does not
take back, such as a switch of views.

The first change after a check starts a timer of the seconds that
`storage_drafts` gives, and later changes do not restart it. The plugin
checks the board when the timer runs out, when the page hides or shows,
and before it opens another board. When the plugin checks the board, it
compares the numbers first. So it calls `core.store.save()` only for a
board that holds unsaved work, however many messages a long conversation
with the assistant adds. Then:

- If the board holds no unsaved work, or no block, the plugin deletes
  the board’s draft.
- If the draft holds the board’s text already, the plugin writes
  nothing. It writes the draft again only if another page deleted it, or
  if the browser does not say whether it still holds the draft.
- Otherwise the plugin writes the board’s text as the board’s draft.

The checks of one board run one after the other. After a write, the save
status says “Saved as draft”, or “Autosave failed” if the write failed,
and no toast shows. The tooltip of “Autosave failed” says why: the
browser does not let the page store drafts, the browser’s storage for
the site is full, or the browser did not write the draft.

Before the plugin opens another board, it waits for the check of the
board on the page for 2 seconds at most, since IndexedDB hangs in some
browsers. If that check fails or takes longer, the plugin opens the next
board anyway. The save status of the next board then says “Autosave
failed” until the plugin checks that board. Its tooltip says that the
browser did not write the draft of the previous board. If the check took
longer, the tooltip says that the browser did not write that draft
within 2 seconds. If the store refuses the next board after a check that
took longer, the board on the page stays. Its save status then says
“Autosave failed” as well, with a tooltip that says the browser did not
write the board’s draft within 2 seconds. If another plugin opens a
board through `core.store.open()`, the plugin does not check the board
on the page first. So the draft of the board before holds that board as
the plugin last checked it.

#### The drafts button and its dialog

Before the plugin first writes a board’s draft, it mints the draft’s id
through `core.mintId()`, so that the id takes the shape that the blockr
option `rand_id` names, as the app’s other ids do. The id is one that no
draft in the browser holds, those of every app on the server included.
The page then takes the Web Lock named `blockr-storage-draft:` followed
by the id, and holds it until the next board opens or the page closes.
If another page holds that lock, as when that page minted the same id
and has not written its draft yet, the plugin mints another id. So once
no page holds a draft’s lock, no page writes that draft any more: its
page closed, crashed or opened another board. The drafts button counts
the app’s drafts whose locks no page holds, as “1 draft” or “3 drafts”.
A browser offers the Web Locks API only to a secure page, such as one
served over HTTPS. Without it, the button counts every draft of the app
but the page’s own, those of the app’s other open pages included. The
plugin reads the drafts and the locks when each board opens, when the
page shows, and before the drafts dialog opens. If the browser does not
read them, the plugin keeps the drafts that it read last, and raises a
warning of the code `drafts_read_failed`, which holds until a later read
works. If a later read fails too, the plugin does not raise the warning
again, so that a frontend does not show it anew each time the page
shows. If the read fails when the user presses the drafts button, the
plugin does not open the dialog, and raises the warning again, so that
the user sees why. Core withdraws the warning with every other
notification when the next board opens, so the plugin raises it again if
that board’s read fails too.

The drafts button opens the drafts dialog, “Recover drafts”, a modal
dialog of blockr.ui’s components that looks as the dialog of records
does. It lists the drafts that wait, the latest first, in a table whose
rows scroll under its header. Each row names the draft’s record by its
key, with the owner before it if another user owns the record, or else
the board’s name. The row also says how long ago the plugin wrote the
draft, and holds the buttons Restore and Discard. The dialog closes when
the user presses Close or Escape or clicks outside it, and when the next
board opens. The plugin opens one dialog at a time. So while the drafts
dialog, the dialog of records or the dialog of versions is open, the
buttons that open the other two do nothing. The drafts dialog opens once
the plugin has read the drafts, and during that read, “All workflows…”
and “All versions…” do nothing as well.

Restore takes these steps:

1.  It closes the dialog, and reads the draft again, since another page
    may have restored or discarded it meanwhile.
2.  It checks the board on the page, as before every opening, and opens
    the draft’s board through `core.store.open()`, with no reload.
3.  It holds the draft’s record as open, so that the URL names it, or
    drops the record if the draft names none. The plugin does not record
    a number of the undo list for drafts, and does not keep a board for
    Save, since the work that the board holds is saved nowhere else. So
    the board holds unsaved work, and the next Save adds a version, even
    if the user changes nothing.
4.  It checks the board at once, so that the page’s own draft holds the
    work. Once that write worked, it deletes the restored draft.

Restore greys out while the plugin saves or opens a board. A draft that
does not open leaves the board as it was, and stays. If another page
restored or discarded the draft meanwhile, the plugin says so through an
error of the code `board_open_failed`. If the browser does not read the
draft, the same error says so, and names the draft as its row does. If
the store refuses the draft’s board, core says why. Discard deletes the
draft, and the dialog closes once no draft is left. If the browser does
not delete the draft, the draft stays, and an error of the code
`draft_discard_failed` names it as its row does.

When the first board of a page opens, the plugin deletes the drafts of
the app that were last written longer ago than `storage_draft_ttl`
gives. It keeps those whose lock a page holds, since a page still writes
them.

### A backend that the plugin does not use

The plugin does not use the backend that R’s reply names in two cases:

- The backend’s `capabilities` give in `api` another version of the
  storage API than the one that the client speaks, `API_VERSION`. An
  error of the code `api_mismatch` names both versions.
- A service refuses `user` with `unauthorized` as the plugin starts. An
  error with the service’s code and message says so.

Both are faults of the deployment: the service and the app are out of
step, or the sign-in that guards the app does not reach the service. So
the plugin does not save and open files in the backend’s place, as
core’s own Save and Open do. It lists no records, and Save is greyed
out, as if the request `backend` had failed. The dialog of records shows
no records either, and leaves out Upload and Delete. As the next board
opens, the plugin sends the request again, and so tells the user again
after core has withdrawn the error.

R never replies that there is no backend. If R cannot reach Connect’s
pins with the visitor’s key, the request `backend` fails instead ([The
visitor’s key](#the-visitors-key)).

### A backend that saves nothing

If the backend’s capability `saving` is false, as on Connect for a
visitor with the Viewer role, the controls list and open records as with
a backend. Save and “Save as new workflow…” are greyed out, and the save
status reads “Read-only”. While a record is open, its tooltip names the
record and gives the time when the open version was saved, as the
tooltip of that time does elsewhere. Then it says that the user may open
workflows here but not save them. The dialogs leave out Upload and
Delete.

### Notifications

The plugin raises its notifications through
`core.notifications.notify()`, and the frontend shows them as toasts:

| Code | Severity | What it reports |
|----|----|----|
| `saved` | Message | “Saved workflow” with the record, after a save that worked. |
| `no_changes` | Message | “No changes to save”. |
| `deleted` | Message | “Deleted workflow” with the record, “Deleted version” with the version, or how many records a delete of the selection deleted. |
| `uploaded` | Message | “Uploaded” with the file and its key, or how many files an upload stored. |
| `board_open_failed` | Error | A record whose version the backend could not read, with the failure’s message, a file that Upload skipped since the store refused it, with the store’s message, or a draft that the browser no longer holds or could not read. |
| `api_mismatch` | Error | A backend that speaks another version of the storage API than the client, naming both versions. |
| `blockr_option_invalid` | Error | A blockr option of drafts whose value the plugin does not take, naming the value, or values of these options that R did not send, saying why. |
| `drafts_read_failed` | Warning | Drafts that the browser did not read, so that the drafts button may be out of date, or a browser that does not let the page store drafts. |
| `draft_discard_failed` | Error | A draft that the browser did not delete, named as its row in the drafts dialog names it. |
| The failure’s code, such as `forbidden` or `failed` | Error | Any other failure of the backend, with the failure’s message. If a download, a delete or an upload in one of the dialogs fails, a sentence that names what failed comes first, as “The workflow sales-review was not deleted.” |

Each notification holds until the plugin next does the same, such as the
next save for a save’s. So a save that works takes back why the save
before it failed. A failure that concerns one record, one version of a
record, one file or one draft holds until the plugin next does the same
to that record, version, file or draft. So deleting one record does not
take back why another was not deleted, and discarding one draft does not
take back why another was not discarded. Deleting a record also takes
back why one of its versions was not deleted. Core withdraws every
notification as the next board opens. A failure that the key chooser or
the sharing settings show raises no notification. A change that fails
after the user closed the sharing settings raises one, with a sentence
that names the record before the failure’s message.

## The modules

### The plugin’s class

- **Entry point:**
  [`srcts/modules/record-storage/index.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/modules/record-storage/index.ts),
  whose default export is the plugin’s class without its id.
- **Data:** what `recordStorage()` makes, once per page.
- **Calls:** the plugin.
- **Tests:** none of its own, since it only calls `recordStorage()`.
- **Reference:** [Record
  storage](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Record-storage.md).

### The plugin

- **Entry point:**
  [`srcts/plugin/index.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/plugin/index.ts),
  which offers `recordStorage()`.
- **Data:** what outlives the opening of a board ([Record
  storage](#record-storage)).
- **Calls:** the client of the storage API, the key chooser, the
  dialogs, the sharing settings, the labels, the zip file, the drafts,
  `CoreApi`, `download()`, `asLogical()` and `asNumber()` of
  `@blockr/core/util`, and the page’s `location`, `history`, `document`,
  `indexedDB` and `navigator.locks`. It calls these members of
  `CoreApi`: `request()`, `blockrOption()`, `mintId()`, `store.board()`,
  `store.save()`, `store.lastUndoStep()`, `store.open()`,
  `store.read()`, `store.subscribe()`, `notifications.notify()` and
  `log()`.
- **Tests:** they start the plugin on core’s `CoreApi` for tests, with R
  played from the fixtures of core’s wire protocol and a backend in
  memory in the place of the client’s. A stand-in for the key chooser
  picks keys as the user would, and a stand-in for the sharing settings
  keeps what the plugin passes them.
  [`plugin.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/plugin/plugin.test.ts)
  covers the start and the controls.
  [`saving.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/plugin/saving.test.ts)
  covers Save, the key chooser’s part in it and “Save as new workflow…”.
  [`opening.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/plugin/opening.test.ts)
  covers opening, New and Download.
  [`sharing.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/plugin/sharing.test.ts)
  covers where “Share…” shows, what the plugin passes the sharing
  settings, and the notification of a change that fails after they
  closed.
  [`without-backend.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/plugin/without-backend.test.ts)
  covers a backend that the plugin does not use, in each case, and one
  that saves nothing.
  [`loading.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/plugin/loading.test.ts)
  covers `storage.load()`, for a URL that names a record, one that names
  none, and a record that does not load.
  [`url.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/plugin/url.test.ts)
  covers what a URL names, and how the plugin keeps the URL in step with
  the open record.
  [`backend.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/plugin/backend.test.ts)
  covers R’s reply to `backend`. The tests of the dialogs cover what the
  plugin does for them, the URLs of their links among it.
  [`drafts.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/plugin/drafts.test.ts)
  covers drafts, with an IndexedDB in memory from fake-indexeddb, a
  stand-in for the Web Locks API and a stand-in for the drafts dialog.
  It covers the blockr options of drafts, when the plugin writes and
  deletes a draft, steps that undo does not take back, the drafts
  button, Restore, Discard and expiry, and what the plugin does when the
  browser fails. It also checks the board after steps in random orders,
  Save among them, against a model of the undo list that tells whether
  the board holds unsaved work. A second test reads the drafts in random
  orders, when the page shows, when the user presses the drafts button
  and when a board opens, against a model of the warning that the drafts
  button may be out of date.

### The drafts

- **Entry point:**
  [`srcts/drafts/index.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/drafts/index.ts),
  which offers `draftStore()`, `holdLock()`, `lockedDrafts()` and
  `showDrafts()`.
- **Data:** none. The browser’s IndexedDB holds the drafts, and its Web
  Locks tell which page writes each draft.
- **Calls:** IndexedDB, the Web Locks API, React, `openOverlay()` and
  `StorageDialog`, and blockr.ui’s `Table`, `Text` and `Button`.
- **Tests:**
  [`store.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/drafts/store.test.ts)
  covers the database of drafts on an IndexedDB in memory, from
  fake-indexeddb.
  [`dialog.test.tsx`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/drafts/dialog.test.tsx)
  draws the drafts dialog on happy-dom through blockr.ui’s stubs, and
  drives it as the user would.

### The key chooser

- **Entry point:**
  [`srcts/chooser/index.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/chooser/index.ts),
  which offers `chooseKey()`.
- **Data:** while it is open, the key in its field and the failure that
  it shows.
- **Calls:** React, `openOverlay()`, and blockr.ui’s `Modal`, `Dialog`,
  `Form`, `TextField` and `Button`.
- **Tests:**
  [`chooser.test.tsx`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/chooser/chooser.test.tsx)
  draws the chooser on happy-dom through blockr.ui’s stubs, and drives
  it as the user would.

### The dialogs

- **Entry point:**
  [`srcts/records/index.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/records/index.ts),
  which offers `openRecords()`, `openVersions()` and `sameRecord()`.
- **Data:** while the dialog of records is open, the search, how many
  rows the table shows, the selection, the rows that are expanded and
  the versions that came for them. While the dialog of versions is open,
  how many rows its table shows. Each dialog takes the rest from the
  plugin, through the `RecordsSource`.
- **Calls:** React, the labels, `openOverlay()` and `StorageDialog`,
  blockr.ui’s `Modal`, `AlertDialog`, `SearchField`, `FileTrigger`,
  `Table`, `Link`, `Button`, `Tooltip` and `useFilter()`, and React
  Aria’s `TableLoadMoreItem`, which calls back as a table scrolls to its
  end.
- **Tests:**
  [`records.test.tsx`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/records/records.test.tsx)
  starts the plugin as the plugin’s tests do, opens the dialogs through
  “All workflows…” and “All versions…”, and drives them as the user
  would, through blockr.ui’s stubs. It plays the browser’s downloads and
  its file picker. It also plays the browser’s `IntersectionObserver`,
  which happy-dom leaves out, and through which `TableLoadMoreItem`
  watches the end of a table’s rows.

### The sharing settings

- **Entry point:**
  [`srcts/sharing/index.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/sharing/index.ts),
  which offers `openSharing()`.
- **Data:** while the settings are open, the access and the shares that
  `access` last gave, whether a change runs, and the failure that they
  show. The search holds what the user typed, the users and groups that
  it found, and its own failure.
- **Calls:** React, `openOverlay()` and `StorageDialog`, the client of
  the storage API and the log of blockr.storage that the plugin passes,
  `errorMessage()` of `@blockr/core/util`, blockr.ui’s `RadioGroup`,
  `Radio`, `GridList`, `GridListItem`, `ComboBox`, `ComboBoxItem`,
  `Icon`, `Text` and `Button`, and React Aria’s `RadioGroup`.
- **Tests:**
  [`sharing.test.tsx`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/sharing/sharing.test.tsx)
  draws the settings on happy-dom through blockr.ui’s stubs, over a
  backend in memory, and drives them as the user would. It covers each
  access, the shares, the search, failures and each capability left out.
  Random runs of changes check after each change that the settings show
  what the backend holds.

### The overlays

- **Entry point:**
  [`srcts/overlay/index.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/overlay/index.ts),
  which offers `openOverlay()`, `StorageDialog`, `TITLE`, `TABLE_BOX`
  and `TABLE_HEADER`. The key chooser, the dialogs and the sharing
  settings open through `openOverlay()`. The dialog of records, the
  dialog of versions, the drafts dialog and the sharing settings draw
  themselves with `StorageDialog`. The dialog of records, the dialog of
  versions and the drafts dialog hold a table, so they are `wide`. They
  draw the table with `TABLE_BOX` and `TABLE_HEADER`. The key chooser
  draws a modal of its own, since it ends with Cancel and Save in a
  form. It takes the look of its title from `TITLE`.
- **Data:** while an overlay is open, the element at the end of the
  page’s body in which React draws it.
- **Calls:** React, and blockr.ui’s `Modal`, `Dialog`, `Heading` and
  `Button`.
- **Tests:**
  [`overlay.test.tsx`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/overlay/overlay.test.tsx)
  opens an overlay on happy-dom, and closes it as the overlay closes and
  as its signal aborts.
  [`dialog.test.tsx`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/overlay/dialog.test.tsx)
  draws `StorageDialog` on happy-dom, and checks the size of its title,
  the room below it, and the dialog’s width, with and without `wide`.

### The labels

- **Entry point:**
  [`srcts/labels/index.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/labels/index.ts),
  which offers `ago()`, `savedAgo()`, `savedAt()`, `recordLabel()`,
  `initials()` and `otherApi()`.
- **Data:** none.
- **Calls:** nothing beyond JavaScript’s `Date`.
- **Tests:**
  [`labels.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/labels/labels.test.ts)
  covers how long ago a version was saved, the time of a save, the label
  of a record and the initials of a user.

### The zip file

- **Entry point:**
  [`srcts/zip/index.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/zip/index.ts),
  which offers `zip()`. The plugin hands the zip file to `download()` of
  `@blockr/core/util`.
- **Data:** none.
- **Calls:** fflate’s `zipSync()`, from the vendor file.
- **Tests:**
  [`zip.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/zip/zip.test.ts)
  reads the zip file back with fflate, and reads each file’s time from
  its header.

### The icons

- **Entry point:**
  [`srcts/icons/index.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/icons/index.ts),
  which lists the icons of Lucide that the plugin draws, from
  `@blockr/ui/icons`. It is the one module of the package that imports
  them.
- **Data:** none.
- **Calls:** nothing. The build bundles what it exports into the vendor
  file, and leaves each import of it an import of the vendor file.
- **Tests:** none of their own.

### The client

- **Entry point:**
  [`srcts/client/index.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/client/index.ts),
  which offers `createStorageClient()`, `StorageError` and the types of
  the storage API.
- **Data:** none. A method sends its operation, and keeps nothing of its
  reply.
- **Calls:** `fetch()`, for every backend. It takes the types of the
  storage API from `srcts/api`. Each method names its operation by the
  URL that the type of the operation’s data gives, so `tsc` fails where
  a method names no operation of the description, or takes other args
  than its operation does.
- **Tests:**
  [`description.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/client/description.test.ts)
  checks the description against the tables of the storage API: its
  operations, the capability that gives each, the failures of each, and
  examples that fit their schemas.
  [`client.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/client/client.test.ts)
  sends each operation with the examples of the description, with
  `fetch()` stubbed, to a service and to R’s endpoint. It checks what
  the client sends, and that each method resolves with the example of
  its reply and rejects with the example of each failure.
- **Reference:** the comments of the [client’s
  source](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/client),
  and the page [The storage
  API](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/storage-api.md).

### The build

- **Entry point:**
  [`srcts/build/build.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/build/build.ts),
  which `npm run build` runs.
- **Data:** none.
- **Calls:** esbuild, with blockr.core’s build preset and blockr.ui’s
  vendor check, for the modules and the vendor file, and blockr.ui’s
  `bundledPackages()` and `licenses()`, for `LICENSES`.
- **Tests:** none of its own. The typescript job of blockr.ci runs the
  build, and fails where the build leaves `inst/` other than committed.
