# The client of blockr.storage

The client of blockr.storage is the TypeScript in `srcts/`, which the
package runs in the browser. It holds the package’s storage plugin,
Record storage, and the client of the storage API, through which the
plugin reaches every backend. The plugin’s controls and its key chooser
call that client alone, so that they know no backend. R serves the
storage API at an endpoint of the page’s Shiny session, which the
plugin’s one request, `backend`, names ([What R
serves](#what-r-serves)).

This guide maps the source, follows how an operation of the storage API
reaches a backend, and follows the plugin as it starts, saves and opens
boards ([Record storage](#record-storage)). For each module, it names
the entry point, the data that the module holds, the modules that it
calls and the tests that show how it behaves. The [TypeScript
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
| [`plugin/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/plugin) | Record storage: its storage controls, saving, opening and New, and what outlives the opening of a board. |
| [`chooser/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/chooser) | The key chooser, the dialog in which the user picks the key of the record that a save creates. |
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
| `inst/js/preload.json` | What each module imports up front | Core’s R code, which names those files in the head of the page |

The module imports React, blockr.ui’s components and core’s helpers in
`@blockr/core/util`, which the page’s import map names, so the bundle
holds none of them. Git keeps what the build writes into `inst/js`,
since `R CMD check` and CRAN run no Node, and CI checks that a rebuild
changes nothing there.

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

The code `failed` stands for a failure that the backend did not report:

- A backend that could not be reached.
- A backend that replied with a status of no code, or with no JSON of
  the API, such as a failure of another code than its status gives. R
  replies with the status 500 to an operation that fails for a fault of
  its own, such as a folder that it cannot write.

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
names what is missing, and R never answers that there is no backend. The
endpoint serves no operation on Connect yet.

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

## Record storage

The package lists the plugin’s class in its `._BLOCKR_MODULES_`, with
the module `js/record-storage.js`. So core runs the plugin in every app
wherever blockr.storage is installed, in place of its own storage
plugin. The module’s default export is the class without its id: its
`storage`, which gives the plugin’s `controls()`, `subscribe()` and
[`load()`](https://rdrr.io/r/base/load.html), and its `start`. The class
keeps no state, so the board holds nothing for it.

Opening a board starts core again, and the plugin’s `start` with it. So
what has to outlive an opening lives in the module, which loads once per
page:

- The backend, and the client of the storage API.
- The backend’s capabilities and user.
- The listing, which `list_records` gives.
- The open record, with its versions.
- The board object and the board’s text that the plugin opened or saved
  last.

The function `recordStorage()` makes the class with that state, and the
module calls it once.

### Starting

1.  The plugin’s `storage.load()` sends the request `backend`, which
    core lets through before any board is open, and resolves at once.
    Core then opens the board that R sent.
2.  Once R replies, the plugin makes the client of the storage API from
    the reply.
3.  The plugin asks the backend’s `capabilities` and `user`, and lists
    the records. As each reply comes, the plugin calls back through
    `subscribe()`, and the frontend draws the controls again.

Under the load lock, core calls no `storage.load()`, so the plugin sends
`backend` as its `start` first runs. Where the request fails, core tells
the user why, and the plugin sends the request again as the next board
opens. Until a client exists, Save is greyed out.

### The controls

The controls are those of today’s piece of the navbar, in today’s order,
each one of core’s three kinds. They call a record a workflow, as
today’s do.

| Id | Kind | What it holds |
|----|----|----|
| `workflows` | Menu | The ten records of the latest saves, each of which opens its record in place, then “New workflow” and “New in a new tab”. The menu is named after the open record’s key, or “Untitled workflow” while no record is open. |
| `status` | Status | The save status: “Not saved” while no record is open, “Saving…” while a save runs, and otherwise how long ago the open version was saved, with the time of the save as its tooltip. |
| `save-menu` | Menu | “Save…” alone while no record is open. Otherwise Save, “Save as new workflow…”, Download and the menu “Version history”, which holds the last three versions. |
| `avatar` | Status | The initials of the user whom a service or Connect knows, with the user’s name as its tooltip. The folder backend gives none. |

A record of another user shows the owner before the key, as
`jane/q3-cohorts`. The rows of the version history mark the open version
“(Current)”, and grey it out. Save and “Save as new workflow…” carry the
shortcuts `Mod+S` and `Mod+Shift+S`, which every frontend binds. The
plugin’s `subscribe()` calls back each minute, so that the save status
says how long ago anew.

Under the load lock, the controls leave out what opens a board. A status
in the place of the workflows menu names the record, under the same id,
and the Save menu holds no version history.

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

### Notifications

The plugin raises its notifications through
`core.notifications.notify()`, and the frontend shows them as toasts:

| Code | Severity | What it reports |
|----|----|----|
| `saved` | Message | “Saved workflow” with the record, after a save that worked. |
| `no_changes` | Message | “No changes to save”. |
| `board_open_failed` | Error | A record whose version the backend could not read, with the failure’s message. |
| The failure’s code, such as `forbidden` or `failed` | Error | Any other failure of the backend, with the failure’s message. |

Each notification holds until the plugin next does the same, such as the
next save for a save’s. So a save that works takes back why the save
before it failed. Core withdraws every notification as the next board
opens. A failure that the key chooser shows raises no notification.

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
- **Calls:** the client of the storage API, the key chooser, and
  `CoreApi`: `request()`, `store.board()`, `store.save()`,
  `store.open()` and `notifications.notify()`.
- **Tests:** they start the plugin on core’s `CoreApi` for tests, with R
  played from the fixtures of core’s wire protocol and a backend in
  memory in the place of the client’s. A stand-in for the key chooser
  picks keys as the user would.
  [`plugin.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/plugin/plugin.test.ts)
  covers the start and the controls.
  [`saving.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/plugin/saving.test.ts)
  covers Save, the key chooser’s part in it and “Save as new workflow…”.
  [`opening.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/plugin/opening.test.ts)
  covers opening, New and Download.
  [`labels.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/plugin/labels.test.ts)
  and
  [`backend.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/plugin/backend.test.ts)
  cover the text of the controls, R’s reply to `backend`, and the URL of
  “New in a new tab”.

### The key chooser

- **Entry point:**
  [`srcts/chooser/index.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/chooser/index.ts),
  which offers `chooseKey()`.
- **Data:** while it is open, the key in its field and the failure that
  it shows.
- **Calls:** React, and blockr.ui’s `Modal`, `Dialog`, `Form`,
  `TextField` and `Button`.
- **Tests:**
  [`chooser.test.tsx`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/chooser/chooser.test.tsx)
  draws the chooser on happy-dom through blockr.ui’s stubs, and drives
  it as the user would.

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
  vendor check, for the modules.
- **Tests:** none of its own. The typescript job of blockr.ci runs the
  build, and fails where the build leaves `inst/` other than committed.
