# The client of blockr.storage

The client of blockr.storage is the TypeScript in `srcts/`, which the
package runs in the browser. It will hold the package’s storage plugin,
Record storage, which reaches every backend through the storage API. So
far it holds the client of that API, which the plugin’s controls and
dialogs will call alone, so that they know no backend. R serves the
storage API at an endpoint of the page’s Shiny session, which the
plugin’s one request, `backend`, names ([What R
serves](#what-r-serves)).

This guide maps the source, and follows how an operation of the storage
API reaches a backend. For each module, it names the entry point, the
data that the module holds, the modules that it calls and the tests that
show how it behaves. The [TypeScript
reference](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/index.md)
holds the signatures.

## The source

Each directory of `srcts/` is a module. A lint rule in
[`eslint.config.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/eslint.config.ts)
has every file outside a module import it through its `index.ts`, so the
`index.ts` of a module names what it offers.

| Directory | What it holds |
|----|----|
| [`client/`](https://github.com/BristolMyersSquibb/blockr.storage/tree/js-state/srcts/client) | The client of the storage API, with a method for each operation, which sends the operation to a service or to R. |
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
| `inst/js/<name>.js` | Each module in `srcts/modules/`, unminified, through blockr.ui’s build preset, `@blockr/ui/build` | The page |
| `inst/js/preload.json` | What each module imports up front | Core’s R code, which names those files in the head of the page |

The package has no module in `srcts/modules/` yet, so the build writes
no file into `inst/js`. The module of the storage plugin’s class will be
the first. Git keeps what the build writes into `inst/js`, since
`R CMD check` and CRAN run no Node, and CI checks that a rebuild changes
nothing there.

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

## The modules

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
- **Calls:** esbuild, with blockr.ui’s build preset and its vendor
  check, for the modules.
- **Tests:** none yet, since the package has no module to bundle.
