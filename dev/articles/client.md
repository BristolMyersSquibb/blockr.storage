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
([Record storage](#record-storage)). For each module, it names the entry
point, the data that the module holds, the modules that it calls and the
tests that show how it behaves. The [TypeScript
reference](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/index.md)
holds the signatures.

## The source

Each directory of `srcts/` is a module. A lint rule in
[`eslint.config.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/eslint.config.ts)
has every file outside a module import it through its `index.ts`, so the
`index.ts` of a module names what it offers.

| Directory | What it holds |
|----|----|
| [`modules/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/modules) | The module of the plugin’s class, which the build bundles into `inst/js/record-storage.js`. |
| [`plugin/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/plugin) | Record storage: its storage controls, saving, opening and New, what the dialogs do, and what outlives the opening of a board. |
| [`chooser/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/chooser) | The key chooser, the dialog in which the user picks the key of the record that a save creates. |
| [`records/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/records) | The dialog of records, which “All workflows…” opens, and the dialog of versions, which “All versions…” opens. |
| [`sharing/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/sharing) | The sharing settings, the dialog in which the user sets who may open a record of theirs. |
| [`overlay/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/overlay) | How the key chooser, the dialogs and the sharing settings open at the end of the page’s body, and close. |
| [`labels/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/labels) | The text that the controls and the dialogs show, such as how long ago a version was saved. |
| [`zip/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/zip) | The zip file in which the dialog of records downloads several records. |
| [`icons/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/icons) | The icons of Lucide that the plugin draws, which the build bundles into the package’s vendor file. |
| [`client/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/client) | The client of the storage API, with a method for each operation, which sends the operation to a service or to R. |
| [`testing/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/testing) | What the tests of the plugin share: a backend in memory, and the plugin started on core’s `CoreApi` for tests. |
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
A run of the tests records them where the environment variables
`CONNECT_SERVER` and `CONNECT_API_KEY_A` name a Connect server and a key
on it. Only content that runs on Connect can exchange a session token,
so the run deploys the small plumber API of
[`tests/testthat/connect-api/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/tests/testthat/connect-api)
to the server, which makes the calls from inside Connect, and deletes it
as the run ends. For an app with two integrations, the run needs a
second integration on the server besides the Visitor API Key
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
with another body, or on another key than the visitor’s. A run of the
tests records the fixtures if `CONNECT_SERVER` and `CONNECT_API_KEY_A`
name a Connect server and a key on it, as it records those of the
exchange. That run calls Connect from the R that runs the tests, with
`CONNECT_API_KEY_A` as the visitor’s key. It creates the records that
each test needs, and deletes them as the test ends. A fixture keeps only
the test’s own records and the account of that key. The run puts made-up
values in place of the server’s address and of the account’s names,
email and GUID.

Some cases need what the run cannot make with a key of the Publisher
role: a Connect tag, a group, a share with another user, a refusal with
403, and a deploy that fails. Their tests build Connect’s replies from
the description of Connect’s API instead, with `built_call()` and
`share_calls()` in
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
records.

### The controls

The controls are those of today’s piece of the navbar, in today’s order,
each one of core’s three kinds. They call a record a workflow, as
today’s do.

| Id | Kind | What it holds |
|----|----|----|
| `workflows` | Menu | The ten records of the latest saves, each of which opens its record in place, then “All workflows…”, “New workflow” and “New in a new tab”. Until the listing comes, and where it fails, the menu holds those three alone. The menu is named after the open record’s key, or “Untitled workflow” while no record is open. |
| `status` | Status | The save status: “Not saved” while no record is open, “Saving…” while a save runs, and otherwise how long ago the open version was saved, with the time of the save as its tooltip. |
| `save-menu` | Menu | “Save…” alone while no record is open. Otherwise Save, “Save as new workflow…”, Download, the menu “Version history”, which holds the last three versions and “All versions…”, and “Share…”, which opens the sharing settings. |
| `avatar` | Status | The initials of the user whom a service or Connect knows, with the user’s name as its tooltip. The folder backend gives none. |

A record of another user shows the owner before the key, as
`jane/q3-cohorts`. The rows of the version history mark the open version
“(Current)”, and grey it out. Save and “Save as new workflow…” carry the
shortcuts `Mod+S` and `Mod+Shift+S`, which every frontend binds.
“Share…” shows only on the user’s own records. It shows only where the
backend’s capabilities give `sharing` or `visibility`, and the folder
backend’s give neither. The plugin’s `subscribe()` calls back each
minute, so that the save status says how long ago anew.

Under the load lock, the controls leave out what opens a board. A status
in the place of the workflows menu names the record, under the same id,
and the Save menu holds no version history. So neither the dialog of
records nor the dialog of versions opens under that lock.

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
    back.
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

### Opening and New

A row of the workflows menu, or of the version history, opens its
version in these steps:

1.  The plugin reads the version through `read_version`.
2.  It opens the board’s text through `core.store.open()`, with no
    reload.
3.  It holds the record as open, with the board that the store opened as
    the one that the plugin opened last.

A record that does not open leaves the board as it was. Where the
backend fails, the plugin tells the user why. Where the store refuses
the board, core does.

“New workflow” opens the board that R sent, through `core.store.open()`
given no text, and drops the record. Opening a board drops the requests
that R still holds, so New waits for R’s reply to `backend` first. “New
in a new tab” opens the page’s URL in a new tab, without the query
parameters `id`, `user` and `version`. It opens the tab before it awaits
anything, since a browser opens a tab only within the user’s click. A
board that opens without the plugin’s call, as where another plugin
calls `core.store.open()`, holds no record, so the plugin drops the
record then too.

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

The URL names `user` only if another user owns the record. It names
`version` only if the user picked the version, in the version history or
in a link, and the next save drops it. The plugin replaces the URL in
place, through `history.replaceState()`. So Back leaves the app rather
than opening the record before, which could drop unsaved work. The
plugin keeps every other parameter of the URL, such as the dock’s
`view`.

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

- The search field filters the records by their key and their owner,
  ignoring case and accents, as core’s searches do. The table shows ten
  rows, and ten more as it scrolls to its end. The backend neither
  searches nor pages.
- Each row shows the record’s key, with its owner before it if another
  user owns it, and how long ago it was saved. It has Load, which closes
  the dialog and opens the record in place, a link that opens the record
  in a new tab, Download and Delete.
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
2.  For each file, the plugin checks the board through
    `core.store.check()`, as the store would open it. It skips a file
    that the store refuses, a file of today’s stack among them.
3.  It asks `suggest_key` for a key from the file’s name without
    `.json`, such as `sales-review-1` for `sales-review (1).json`. So an
    upload never adds a version to another record.
4.  It creates the record through `create_record`. If the backend
    refuses the key, as when another page took it in the meantime, it
    skips the file.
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
status reads “Read-only”. Its tooltip says that the user may open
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
| `board_open_failed` | Error | A record whose version the backend could not read, with the failure’s message, or a file that Upload skipped since the store refused it, with the store’s message. |
| `api_mismatch` | Error | A backend that speaks another version of the storage API than the client, naming both versions. |
| The failure’s code, such as `forbidden` or `failed` | Error | Any other failure of the backend, with the failure’s message. If a download, a delete or an upload in one of the dialogs fails, a sentence that names what failed comes first, as “The workflow sales-review was not deleted.” |

Each notification holds until the plugin next does the same, such as the
next save for a save’s. So a save that works takes back why the save
before it failed. A failure that concerns one record, one version of a
record or one file holds until the plugin next does the same to that
record, version or file. So deleting one record does not take back why
another was not deleted. Deleting a record also takes back why one of
its versions was not deleted. Core withdraws every notification as the
next board opens. A failure that the key chooser or the sharing settings
show raises no notification. A change that fails after the user closed
the sharing settings raises one, with a sentence that names the record
before the failure’s message.

## The modules

### The plugin’s class

- **Entry point:**
  [`srcts/modules/record-storage/index.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/modules/record-storage/index.ts),
  whose default export is the plugin’s class without its id.
- **Data:** what `recordStorage()` makes, once per page.
- **Calls:** the plugin.
- **Tests:** none of its own, since it only calls `recordStorage()`.

### The plugin

- **Entry point:**
  [`srcts/plugin/index.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/plugin/index.ts),
  which offers `recordStorage()`.
- **Data:** what outlives the opening of a board ([Record
  storage](#record-storage)).
- **Calls:** the client of the storage API, the key chooser, the
  dialogs, the sharing settings, the labels, the zip file, `CoreApi`,
  `download()` of `@blockr/core/util`, and the page’s `location` and
  `history`. It calls these members of `CoreApi`: `request()`,
  `store.board()`, `store.save()`, `store.open()`, `store.check()`,
  `notifications.notify()` and `log()`.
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
- **Calls:** React, the labels, `openOverlay()`, blockr.ui’s `Modal`,
  `Dialog`, `AlertDialog`, `SearchField`, `FileTrigger`, `Table`,
  `Link`, `Button`, `Tooltip` and `useFilter()`, and React Aria’s
  `TableLoadMoreItem`, which calls back as a table scrolls to its end.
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
- **Calls:** React, `openOverlay()`, the client of the storage API and
  the log of blockr.storage that the plugin passes, `errorMessage()` of
  `@blockr/core/util`, blockr.ui’s `Modal`, `Dialog`, `Heading`,
  `RadioGroup`, `Radio`, `GridList`, `GridListItem`, `ComboBox`,
  `ComboBoxItem`, `Icon`, `Text` and `Button`, and React Aria’s
  `RadioGroup`.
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
  which offers `openOverlay()`. The key chooser, the dialogs and the
  sharing settings open through it.
- **Data:** while an overlay is open, the element at the end of the
  page’s body in which React draws it.
- **Calls:** React.
- **Tests:**
  [`overlay.test.tsx`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/overlay/overlay.test.tsx)
  opens an overlay on happy-dom, and closes it as the overlay closes and
  as its signal aborts.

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
- **Reference:** [Storage
  client](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Storage-client.md),
  [Records and
  versions](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.md),
  [The backend and its
  user](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/The-backend-and-its-user.md),
  [Listing and
  reading](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Listing-and-reading.md),
  [Saving](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Saving.md)
  and
  [Sharing](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Sharing.md).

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
