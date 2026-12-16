# Write a storage service

Record storage, the storage plugin of blockr.storage, saves boards as
records and opens them again. It reaches every backend through the
storage API: a set of operations, such as `list_records` and
`create_record`. A deployment can keep its records in a database, in S3
or in other storage, behind a service of its own that speaks this API
over HTTP. The service can be written in any language. Without such a
service, R serves the same API itself, and keeps the records as pins on
Posit Connect or in a folder.

This vignette documents the storage API for whoever writes such a
service.

In blockr.session, a backend of one’s own was an R object with methods
for the rack generics. The storage API takes their place, and no call to
a service goes through R.

## The description of the API

The package installs the description of the storage API,
`storage-api.json`, an OpenAPI 3.1 file. A service is written against
this file. It gives each operation with its args, its reply and its
failures, the capability that gives the operation, and an example of
each. Its schemas and examples settle every detail that this vignette
leaves out. The package’s repository holds it as
[`inst/storage-api.json`](https://github.com/BristolMyersSquibb/blockr.storage/blob/js-state/inst/storage-api.json),
and R finds the installed file with `system.file()`:

``` r

path <- system.file("storage-api.json", package = "blockr.storage")
description <- jsonlite::read_json(path)
names(description$paths)
#>  [1] "/capabilities"    "/user"            "/list_records"    "/record_versions"
#>  [5] "/read_version"    "/suggest_key"     "/create_record"   "/add_version"    
#>  [9] "/delete_version"  "/delete_record"   "/access"          "/set_access"     
#> [13] "/share"           "/unshare"         "/find_users"      "/find_groups"
```

The tables and examples below are built from this file as the vignette
renders, so they cannot drift from it.

## Naming the service

An app names its service by the service’s URL, in the blockr option
`storage_backend`:

``` r

options(blockr.storage_backend = "https://example.com/storage")
```

As the page starts, the plugin asks R which backend to use. R replies
with that URL. From then on, the plugin’s client sends every operation
straight to the service, and no call to the service goes through R.

## How a call reaches the service

The client sends each operation as one HTTP request:

1.  The client sends a POST to the service’s URL, with the operation’s
    name appended to the URL’s path. For the URL above, `list_records`
    goes to `https://example.com/storage/list_records`.
2.  The request’s body holds the operation’s args as a JSON object, or
    `{}` for an operation that takes none. The two operations that carry
    a board, `create_record` and `add_version`, send the JSON board
    alone as the body instead, and their other args in the URL’s query
    ([The board](#the-board)). The request carries the header
    `Content-Type: application/json`.
3.  The browser adds its cookies for the service to the request ([Who
    the user is](#who-the-user-is)). The client adds no credential of
    its own.
4.  The service replies with the status 200 and the operation’s reply, a
    JSON object. Where the operation fails, the service replies with the
    status of the failure’s code and the failure instead
    ([Failures](#failures)).

This is how the client lists the versions of the record `sales-review`
of the user `jane`:

``` http
POST /storage/record_versions HTTP/1.1
Host: example.com
Content-Type: application/json

{
  "owner": "jane",
  "key": "sales-review"
}
```

The service replies with the versions, the latest first:

``` http
HTTP/1.1 200 OK
Content-Type: application/json

{
  "versions": [
    {
      "version": "20261201T093015Z-4c1d2",
      "saved": "2026-12-01T09:30:15Z"
    },
    {
      "version": "20261130T171204Z-9e0a7",
      "saved": "2026-11-30T17:12:04Z"
    }
  ]
}
```

## Failures

Where the record does not exist, the same call fails. The service
replies with the status of the failure’s code, and with a JSON object
whose `error` holds the `code` and a `message`:

``` http
HTTP/1.1 404 Not Found
Content-Type: application/json

{
  "error": {
    "code": "not_found",
    "message": "The workflow sales-review of jane does not exist."
  }
}
```

The `message` is for the user to read, and the plugin shows it in a
notification. Only `unauthorized` may carry a third member, `sign_in`,
the URL of the service’s sign-in ([Who the user is](#who-the-user-is)).
Each code has a status of its own:

| Code | Status | The service replies with it where |
|:---|:---|:---|
| `not_found` | 404 | The record or the version does not exist, or the user may not open it. |
| `key_taken` | 409 | A record of the user holds the key already. |
| `invalid_key` | 422 | The backend does not take the key. The message says which keys it takes. |
| `forbidden` | 403 | The user may not change the record, or may not create records. |
| `unauthorized` | 401 | Nobody is signed in, and the operation needs a user. The failure may carry the URL of the service’s sign-in in `sign_in`. |
| `unsupported` | 501 | The backend’s capabilities do not give the operation. |
| `invalid` | 400 | The args do not fit the operation, or the call is no JSON. |
| `failed` | 500 | The backend could not carry out the operation, for a reason that no other code names. The message says why. |

Every operation can fail with `invalid`, `unauthorized` and `failed`. An
operation that a capability gives can also fail with `unsupported`. The
table of the operations below gives the other failures of each.

A service replies `failed` if no other code names why the operation
failed, such as a database that does not answer. The user reads its
message, as with every failure. So the message should not hold the text
of the service’s own errors, since that text may name internal paths or
hosts.

The client checks that a failure carries the code of its status. It
takes any other status, and a reply that is no such JSON, for a failure
of the code `failed`, with a message of its own. So a failure whose code
does not fit its status reaches the user as `failed`, without the
service’s message. A reply of the status 401 that holds no failure is
the one exception. The client takes it for `unauthorized`, since such a
401 still says that nobody is signed in ([On Posit
Connect](#on-posit-connect)).

## The operations

Every backend gives the first ten operations, five of them only where
its capability `saving` says so. It gives the last six where its
capabilities say so ([The capabilities](#the-capabilities)). A member
marked `?` may be left out.

| Operation | Args | Reply | Fails with |
|:---|:---|:---|:---|
| `capabilities` | None | `{ api, saving, versioning, sharing, visibility, user_discovery, group_discovery }` |  |
| `user` | None | `{ owner, name }` |  |
| `list_records` | None | `{ records }`, each of `records` `{ owner, key, name?, saved, writable }` |  |
| `record_versions` | `{ owner, key }` | `{ versions }`, each of `versions` `{ version, saved }` | `not_found` |
| `read_version` | `{ owner, key, version? }` | `{ version, saved, board }` | `not_found` |
| `suggest_key` | `{ name }` | `{ key }` |  |
| `create_record` | `{ key, name }` in the query, and the board as the body | `{ owner, key, version, saved }` | `key_taken`, `invalid_key`, `forbidden` |
| `add_version` | `{ owner, key, name }` in the query, and the board as the body | `{ version, saved }` | `not_found`, `forbidden` |
| `delete_version` | `{ owner, key, version }` | `{}` | `not_found`, `forbidden` |
| `delete_record` | `{ owner, key }` | `{}` | `not_found`, `forbidden` |
| `access` | `{ owner, key }` | `{ access, shares }`, each of `shares` `{ principal, name, username?, group, writable }` | `not_found` |
| `set_access` | `{ owner, key, access }` | `{}` | `not_found`, `forbidden` |
| `share` | `{ owner, key, principal, group, writable }` | `{}` | `not_found`, `forbidden` |
| `unshare` | `{ owner, key, principal }` | `{}` | `not_found`, `forbidden` |
| `find_users` | `{ query }` | `{ users }`, each of `users` `{ principal, name, username? }` |  |
| `find_groups` | `{ query }` | `{ groups }`, each of `groups` `{ principal, name }` |  |

The operation `list_records` gives every record that the user may open,
all at once. The plugin searches and pages the records itself, so a
service needs no search and no paging of its own.

## The capabilities

The reply of `capabilities` gives `api`, the version of the storage API
that the service speaks, and a flag for each capability. This
description gives version 1. The plugin uses a service only where it
speaks the service’s version. Otherwise the plugin has no backend, and a
notification names both versions.

The flags say which operations the service gives:

| Capability | What it says |
|:---|:---|
| `saving` | Whether the backend gives the user `suggest_key`, `create_record`, `add_version`, `delete_version` and `delete_record`. A backend may withhold them from a user who may only open records, as Connect withholds them from a viewer. |
| `versioning` | Whether the backend keeps every version of a record. Where it keeps none, a record holds one version, which `add_version` replaces. |
| `sharing` | Whether the backend gives `share` and `unshare`. |
| `visibility` | Whether the backend gives `access` and `set_access`. |
| `user_discovery` | Whether the backend gives `find_users`. |
| `group_discovery` | Whether the backend gives `find_groups`. |

A service replies `unsupported` to an operation that its capabilities do
not give. The plugin leaves out the controls that need such an
operation. Where `saving` is false, the plugin saves a download in place
of a record. A service without sharing gives the first ten operations
alone, with `visibility`, `sharing`, `user_discovery` and
`group_discovery` false, as R does on a pins folder.

The service answers `capabilities` for the user who calls. So the flags
can differ from user to user, as Connect withholds `saving` from a
viewer, who may only open records.

## Records and versions

A record is a board that the service keeps under a key, with every
version of it. Each version holds the JSON board that one save stored,
and the time of that save.

### Owners and keys

Two things name a record: its owner and its key. So two users may each
hold a record under the same key, as two accounts on Connect may each
hold a pin of the same name. The owner is a string that the service
gives, such as the user’s name. The reply of `user` gives the user who
calls as an owner. The operation `create_record` creates each record
under that owner.

The storage API fixes no form for a key. The service takes the keys that
it can keep. The operation `create_record` refuses any other key with
`invalid_key`, whose message says which keys the service takes. The
plugin checks no key itself, and shows that message to the user. A key
never changes once the user picks it. A URL and every link to the record
name the record by its key.

The service also makes keys, by a rule of its own, in `suggest_key`. It
makes the key from a name, such as the board’s or an uploaded file’s.
The key must pass `create_record`, and be free for the user. Where the
key that a name gives is taken, the service changes it until it is free,
as R adds `-2`, then `-3` and on.

The operation `create_record` refuses a key that a record of the user
holds already, with `key_taken`. So a first save never adds a version to
another record. The service checks the key and creates the record in one
step, as a unique constraint on the owner and the key does in a
database. Then no other call can take the key between the check and the
create.

### Versions

A version is a string that the service gives, such as
`20261201T093015Z-4c1d2`. A time, such as `saved`, is a string in ISO
8601 with its time zone, such as `2026-12-01T09:30:15Z`. The service
lists the records with the latest save first, and the versions of a
record with the latest first. The operation `read_version` reads the
latest version where its args name none.

The operation `delete_version` refuses to delete a record’s latest
version, with `invalid`. So a record always has a latest version. The
operation `delete_record` deletes a record with every version.

Where the service keeps no versions, its capability `versioning` is
false. A record then holds one version, which `add_version` replaces.

### Who may open and save a record

The service replies `not_found` where a record does not exist, and also
where the user may not open it. In the reply of `list_records`,
`writable` says whether the user may add versions to a record. The user
may add versions to each of their own records. They may also add
versions to a record that is shared with them `writable`, directly or
through a group. Where the user may not, `add_version` refuses with
`forbidden`. If the user may not create records at all, `create_record`
refuses with `forbidden` too.

### The board

The operations `create_record` and `add_version` take the JSON board
alone as the body of the request, and their other args in the URL’s
query. So a service can store the board as it came, without reading it.
The query also holds the board’s name, `name`. The service keeps that
name with the record, and replaces it at each save. The reply of
`list_records` gives it as each record’s `name`, which the plugin shows
in its workflows menu. This is how the client adds a version to the
record `sales-review` of the user `jane`:

``` http
POST /storage/add_version?owner=jane&key=sales-review&name=Sales%20review HTTP/1.1
Host: example.com
Content-Type: application/json

{
  "format": 1,
  "packages": {
    "blockr.core": "0.2.0"
  },
  "board": {
    "id": "curious_otter",
    "name": "Sales review",
    "blocks": {},
    "links": {},
    "stacks": {},
    "options": {},
    "plugins": {}
  }
}
```

The member `board` of a reply holds the JSON board itself: a JSON
object, not a string that holds the board’s text. This is how
`read_version` replies with a board:

``` http
HTTP/1.1 200 OK
Content-Type: application/json

{
  "version": "20261201T093015Z-4c1d2",
  "saved": "2026-12-01T09:30:15Z",
  "board": {
    "format": 1,
    "packages": {
      "blockr.core": "0.2.0"
    },
    "board": {
      "id": "curious_otter",
      "name": "Sales review",
      "blocks": {},
      "links": {},
      "stacks": {},
      "options": {},
      "plugins": {}
    }
  }
}
```

The service may store a board in any form, rows of tables included. It
must give back the same JSON board, with the members of each object in
the order that they came. That order carries meaning: a board’s cards
follow the order of its blocks, and a variadic input takes its links in
order. A Postgres `jsonb` column loses that order, since `jsonb` [does
not keep the order of object
keys](https://www.postgresql.org/docs/current/datatype-json.html). A
`json` or a `text` column keeps the text as it came. R stores the text
that the client sent, and gives it back without reading it.

## Sharing

A service that shares records gives the six operations of sharing,
behind the capabilities `visibility`, `sharing`, `user_discovery` and
`group_discovery`.

The access of a record says who may open it. An access of `acl` lets
only the owner and the users and groups of the record’s shares open it.
An access of `logged_in` lets every user who is signed in open it, and
`all` lets everyone. A record whose access is `acl`, with no shares, is
private.

A share names a user or a group by its `principal`, a string that the
service gives. Its member `group` tells the two apart. The members of a
group open a record that is shared with the group, and add versions to
it where the share is `writable`. So a member who joins the group later
needs no share of their own. The operation `share` adds a share, or sets
`writable` on the share that the principal holds already.

The operations `find_users` and `find_groups` give the users and the
groups whose name starts with a query. The user picks from them whom to
share a record with. A user that `find_users` gives carries a `username`
where the service has one, and so does a share of a user that `access`
gives. With it, the user tells apart two users of the same name. A
service whose usernames are email addresses gives the email address as
the username.

## Who the user is

The storage API leaves to the service how a user signs in. It fixes only
what the plugin needs to know. The operation `user` says who the user
is, and the failure `unauthorized` says that nobody is signed in.

The client sends every call with the browser’s own credentials, through
the option `credentials: "include"` of `fetch()`. So a call carries the
cookie of a sign-in that guards both the app and the service. From that
cookie, the service learns who the user is. Neither R nor the plugin
holds a credential of the service.

This needs a service on the app’s site: a path on the app’s server, or
another host of the app’s domain. An example is a service on
`storage.example.com` for an app on `apps.example.com`. Browsers
withhold the cookies of a sign-in from calls to another site. Safari
[blocks them by
default](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/),
and Firefox [keeps a separate cookie jar for each
site](https://blog.mozilla.org/en/mozilla/firefox-rolls-out-total-cookie-protection-by-default-to-all-users-worldwide/)
that the user visits.

While nobody is signed in, the service replies `unauthorized` to every
operation that needs a user. It may give the URL of its sign-in in
`sign_in`. The plugin then links that URL in place of the records.

### On Posit Connect

On Connect, the service runs as an API on the server that serves the
app, such as a [Plumber](https://docs.posit.co/connect/user/plumber/) or
a [FastAPI](https://docs.posit.co/connect/user/fastapi/) API. The app’s
page and the API then share one origin. So the page’s calls carry
Connect’s session cookie, and need no CORS. A call of the app’s page
reaches an API that only signed-in users may open, on that cookie alone.
Give the API the access of the app, or a wider one, so that every user
of the app may call it.

Connect passes the API no cookie of the sign-in. Instead, it passes the
user’s name and groups in the header `RStudio-Connect-Credentials`, as a
JSON object:

``` json
{"user": "jane", "groups": ["clinical-analytics"]}
```

This Plumber API answers `user` from the header:

``` r

#* @post /user
#* @serializer unboxedJSON
function(req, res) {
  credentials <- req$HTTP_RSTUDIO_CONNECT_CREDENTIALS
  if (is.null(credentials)) {
    res$status <- 401
    return(list(error = list(
      code = "unauthorized",
      message = "Sign in to open and save workflows."
    )))
  }
  user <- jsonlite::fromJSON(credentials)$user
  list(owner = user, name = user)
}
```

The header holds the username, and no full name, so this API gives the
username as the name as well.

While nobody is signed in, Connect refuses a call to an API that only
signed-in users may open, before the call reaches the API. Connect
replies with the status 401 and a page of its own. The client takes such
a reply for `unauthorized`, as though the API had refused the call
itself ([Failures](#failures)). Connect’s page gives no `sign_in`, so
the plugin shows that nobody is signed in, without a link to a sign-in.

## Keeping the user’s cookies safe

A page other than the app’s can send the service a call that carries the
user’s cookies. Two rules make sure that the service answers only the
calls of the app’s pages.

### CORS on another host

A service on another host of the app’s site answers the browser’s CORS
preflight. The client’s calls carry `Content-Type: application/json`, so
the browser asks the service before it sends such a call from the app’s
page:

``` http
OPTIONS /storage/list_records HTTP/1.1
Host: storage.example.com
Origin: https://apps.example.com
Access-Control-Request-Method: POST
Access-Control-Request-Headers: content-type
```

The service allows the app’s origin, with credentials:

``` http
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: https://apps.example.com
Access-Control-Allow-Credentials: true
Access-Control-Allow-Methods: POST
Access-Control-Allow-Headers: Content-Type
Vary: Origin
```

The service’s reply to the call itself carries
`Access-Control-Allow-Origin` and `Access-Control-Allow-Credentials` as
well. Without them, the browser withholds the reply from the page. The
service names the app’s origin, never `*`, since a browser refuses `*`
for a call with credentials. An API on Connect shares the app’s origin,
and needs no CORS.

### JSON alone

Every service replies `invalid` to a call whose `Content-Type` is not
`application/json`. A form, or a `fetch()` whose `Content-Type` is
`text/plain`, reaches another site without a preflight. Such a call
carries the cookies that the browser sends to that site. A service that
takes only `application/json` answers only the calls that a preflight
let through.

This Plumber filter refuses any other call before an endpoint runs:

``` r

#* @filter json
function(req, res) {
  type <- sub(";.*$", "", req$CONTENT_TYPE %||% "")
  if (!identical(tolower(trimws(type)), "application/json")) {
    res$status <- 400
    res$serializer <- plumber::serializer_unboxed_json()
    return(list(error = list(
      code = "invalid",
      message = "A call to the storage service takes JSON alone."
    )))
  }
  plumber::forward()
}
```

The filter sets the serializer of its reply. Without it, Plumber writes
each value as an array, such as `"code": ["invalid"]`. The client then
reports the call as `failed`, without the service’s message.

## Testing a service

The client checks only what it relies on in a reply. It checks that the
reply is a JSON object, that a failure carries the code of its status,
and that a board in a reply is a JSON object. It checks no other member
against the description. So a service that leaves out a member, such as
`records` in the reply of `list_records`, gets past the client. The
plugin then fails where it reads that member.

Test the service against the schemas and the examples of the
description, with any tool that reads OpenAPI 3.1:

1.  Call each operation, and check its reply against the schema of the
    reply.
2.  Make each operation fail in each way that the description gives,
    such as `create_record` with a key that a record of the user holds.
    Check the status and the failure.
3.  Save a board, and read it back. Check that it comes back the same,
    with the members of each object in the same order.

The examples give args and replies to start from. The tests of the
client run against the same examples.
