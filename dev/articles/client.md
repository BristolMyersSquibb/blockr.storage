# The client of blockr.storage

The client of blockr.storage is the TypeScript in `srcts/`, which the
package runs in the browser. It will hold the package’s storage plugin,
Record storage, which reaches every backend through the storage API. So
far it holds the client of that API, which the plugin’s controls and
dialogs will call alone, so that they know no backend.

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
to its request `backend`, which names the backend. Where the reply names
a service, with its URL, the client sends each operation to that
service. Where it names `connect` or `folder`, the client sends each
operation to R, which serves the storage API on Connect or on a pins
folder. A reply of `none` makes no client.

Each method takes the operation’s args as one object, and resolves with
its reply, as `listRecords()` sends `list_records`. The args and the
replies keep the API’s snake_case.

Within the client, a board is the text of its JSON, as
`core.store.save()` writes it and `core.store.open()` opens it. So
`createRecord()` and `addVersion()` take that text, and `readVersion()`
gives it.

### To a service

1.  The method splits the board, where its args hold one, from the other
    args.
2.  The client POSTs the args as JSON to the service’s URL, with the
    operation’s name appended to the URL’s path. It puts the board into
    that JSON as the object that the board’s text holds, without reading
    it.
3.  The call carries the header `Content-Type: application/json`, and
    the browser’s own credentials, through `credentials: "include"`. The
    client adds no credential of its own.
4.  The service replies with the status 200 and the reply, or with the
    status of a failure’s code and the failure,
    `{ "error": { "code", "message", "sign_in" } }`.
5.  The method resolves with the reply, and with a board as the text of
    its JSON. It rejects with a `StorageError` of the failure’s code and
    message instead.

### To R

1.  The method splits the board, where its args hold one, from the other
    args.
2.  The client sends the plugin’s request of the operation’s name
    through `core.request()`, with the other args as the request’s args.
    It sends the board in the request’s body, as the text that
    `core.store.save()` wrote. So no message on the websocket carries a
    board.
3.  R replies with the JSON that a service replies with, a failure
    included, without a status. It gives the reply of `read_version`,
    which holds a board, in the reply’s body.
4.  The method resolves with the reply, or rejects with the failure, as
    for a service.

The client takes the notifications of R’s replies, so that core raises
none of them, and the plugin alone tells the user why a call failed.
Where R fails to answer, the message of its error goes into the message
of the `StorageError`. The client logs the messages and warnings of a
reply that R answered.

### Failures

A method rejects with a `StorageError`, whose `code` is the code of the
backend’s failure, such as `not_found`. Its `message` is the failure’s
message, which is for the user to read. A failure of the code
`unauthorized` may carry the URL of the service’s sign-in, in `signIn`.

The code `failed` stands for a failure that the backend did not report:

- A service that could not be reached.
- A service that replied with a status of no code, or with no JSON of
  the API, such as a failure of another code than its status gives.
- A request that R failed to answer or dropped.
- A reply of R that is no JSON object, or no failure of the API.

The client checks that a reply is a JSON object, and that a board in a
reply is one too. It does not check each member of a reply against the
description.

## The modules

### The client

- **Entry point:**
  [`srcts/client/index.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/client/index.ts),
  which offers `createStorageClient()`, `StorageError` and the types of
  the storage API.
- **Data:** none. A method sends its operation, and keeps nothing of its
  reply.
- **Calls:** core, through `core.request()` and `core.log()`, for R, and
  `fetch()`, for a service. It takes the types of the storage API from
  `srcts/api`. Each method names its operation by the URL that the type
  of the operation’s data gives, so `tsc` fails where a method names no
  operation of the description, or takes other args than its operation
  does.
- **Tests:**
  [`description.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/client/description.test.ts)
  checks the description against the tables of the storage API: its
  operations, the capability that gives each, the failures of each, and
  examples that fit their schemas.
  [`client.test.ts`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/srcts/client/client.test.ts)
  sends each operation with the examples of the description, to a
  service with `fetch()` stubbed, and to R on core’s stub of `CoreApi`.
  It checks what the client sends, and that each method resolves with
  the example of its reply and rejects with the example of each failure.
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
