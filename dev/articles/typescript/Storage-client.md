# Storage client

The client of the storage API, which the plugin makes from R’s reply to
its request `backend`, and the error with which its methods reject.

Import them from `srcts/client`.

## Client

### createStorageClient()

> **createStorageClient**(`backend`): [`StorageClient`](#storageclient)

Defined in:
[srcts/client/client.ts:268](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L268)

The client of the storage API for the backend that R’s reply to the
plugin’s request `backend` names.

The client sends each operation with `fetch()`, as a POST of the args as
JSON to the backend’s URL with the operation’s name appended to its
path, with the browser’s own credentials and none of its own. An
operation that carries a board sends the board alone as the body
instead, and its other args in the URL’s query. A service and R take the
operations alike, and reply alike.

Within the client, a board is the text of its JSON, as
`core.store.save()` writes it and `core.store.open()` opens it. The
client sends that text as it is, so that a backend can store it as it
came. A reply that holds a board, that of `readVersion()`, gives it as
the text of its JSON.

It throws a TypeError for a backend of another kind, and for a URL that
is no URL.

#### Parameters

| Parameter | Type                  |
|-----------|-----------------------|
| `backend` | [`Backend`](#backend) |

#### Returns

[`StorageClient`](#storageclient)

------------------------------------------------------------------------

### StorageClient

Defined in:
[srcts/client/client.ts:153](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L153)

The client of the storage API, with a method for each operation of its
description, `inst/storage-api.json`, named in camelCase, as
[`listRecords()`](#storageclientlistrecords) for `list_records`. A
method takes the operation’s args as one object, and resolves with its
reply.

A method rejects with a [`StorageError`](#storageerror), which carries
the code of the failure. Every operation fails with `invalid` where its
args do not fit it, and with `unauthorized` where it needs a user and
nobody is signed in. An operation that a capability gives fails with
`unsupported` where the backend’s capabilities do not give it. Each
method below names the failures of its own.

#### Methods

##### capabilities()

> **capabilities**():
> `Promise`\<[`CapabilitiesReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/The-backend-and-its-user.html#capabilitiesreply)\>

Defined in:
[srcts/client/client.ts:158](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L158)

Sends `capabilities`, which every backend gives: the version of the
storage API that the backend speaks, and the flags of its capabilities.

###### Returns

`Promise`\<[`CapabilitiesReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/The-backend-and-its-user.html#capabilitiesreply)\>

##### user()

> **user**():
> `Promise`\<[`UserReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/The-backend-and-its-user.html#userreply)\>

Defined in:
[srcts/client/client.ts:163](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L163)

Sends `user`, which every backend gives: the user whom the backend
knows. A service fails with `unauthorized` while nobody is signed in.

###### Returns

`Promise`\<[`UserReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/The-backend-and-its-user.html#userreply)\>

##### listRecords()

> **listRecords**():
> `Promise`\<[`ListRecordsReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Listing-and-reading.html#listrecordsreply)\>

Defined in:
[srcts/client/client.ts:168](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L168)

Sends `list_records`, which every backend gives: every record that the
user may open, the latest save first.

###### Returns

`Promise`\<[`ListRecordsReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Listing-and-reading.html#listrecordsreply)\>

##### recordVersions()

> **recordVersions**(`args`):
> `Promise`\<[`RecordVersionsReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Listing-and-reading.html#recordversionsreply)\>

Defined in:
[srcts/client/client.ts:173](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L173)

Sends `record_versions`, which every backend gives: every version of the
record, the latest first. It fails with `not_found`.

###### Parameters

| Parameter | Type |
|----|----|
| `args` | [`RecordVersionsArgs`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Listing-and-reading.html#recordversionsargs) |

###### Returns

`Promise`\<[`RecordVersionsReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Listing-and-reading.html#recordversionsreply)\>

##### readVersion()

> **readVersion**(`args`):
> `Promise`\<[`ReadVersionReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Listing-and-reading.html#readversionreply)\>

Defined in:
[srcts/client/client.ts:179](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L179)

Sends `read_version`, which every backend gives: the version, or the
record’s latest where the args name none, with its board as the text of
its JSON. It fails with `not_found`.

###### Parameters

| Parameter | Type |
|----|----|
| `args` | [`ReadVersionArgs`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Listing-and-reading.html#readversionargs) |

###### Returns

`Promise`\<[`ReadVersionReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Listing-and-reading.html#readversionreply)\>

##### suggestKey()

> **suggestKey**(`args`):
> `Promise`\<[`SuggestKeyReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Saving.html#suggestkeyreply)\>

Defined in:
[srcts/client/client.ts:185](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L185)

Sends `suggest_key`, which the capability `saving` gives: a key that the
backend makes from the name, which it takes and which is free for the
user.

###### Parameters

| Parameter | Type |
|----|----|
| `args` | [`SuggestKeyArgs`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Saving.html#suggestkeyargs) |

###### Returns

`Promise`\<[`SuggestKeyReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Saving.html#suggestkeyreply)\>

##### createRecord()

> **createRecord**(`args`):
> `Promise`\<[`CreateRecordReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Saving.html#createrecordreply)\>

Defined in:
[srcts/client/client.ts:193](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L193)

Sends `create_record`, which the capability `saving` gives: it creates a
record under the key, with the board, the text that `core.store.save()`
wrote, as its first version. It fails with `key_taken` where a record of
the user holds the key already, and with `invalid_key` where the backend
does not take the key.

###### Parameters

| Parameter | Type |
|----|----|
| `args` | [`CreateRecordArgs`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Saving.html#createrecordargs) |

###### Returns

`Promise`\<[`CreateRecordReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Saving.html#createrecordreply)\>

##### addVersion()

> **addVersion**(`args`):
> `Promise`\<[`AddVersionReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Saving.html#addversionreply)\>

Defined in:
[srcts/client/client.ts:200](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L200)

Sends `add_version`, which the capability `saving` gives: it adds the
board, the text that `core.store.save()` wrote, to the record as its
latest version. It fails with `not_found`, and with `forbidden` where
the user may not add versions to the record.

###### Parameters

| Parameter | Type |
|----|----|
| `args` | [`AddVersionArgs`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Saving.html#addversionargs) |

###### Returns

`Promise`\<[`AddVersionReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Saving.html#addversionreply)\>

##### deleteVersion()

> **deleteVersion**(`args`):
> `Promise`\<[`Empty`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#empty)\>

Defined in:
[srcts/client/client.ts:206](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L206)

Sends `delete_version`, which the capability `saving` gives: it deletes
one version of the record. It fails with `not_found` and `forbidden`,
and with `invalid` for the record’s latest version.

###### Parameters

| Parameter | Type |
|----|----|
| `args` | [`DeleteVersionArgs`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Saving.html#deleteversionargs) |

###### Returns

`Promise`\<[`Empty`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#empty)\>

##### deleteRecord()

> **deleteRecord**(`args`):
> `Promise`\<[`Empty`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#empty)\>

Defined in:
[srcts/client/client.ts:211](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L211)

Sends `delete_record`, which the capability `saving` gives: it deletes
the record with every version. It fails with `not_found` and
`forbidden`.

###### Parameters

| Parameter | Type |
|----|----|
| `args` | [`DeleteRecordArgs`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Saving.html#deleterecordargs) |

###### Returns

`Promise`\<[`Empty`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#empty)\>

##### access()

> **access**(`args`):
> `Promise`\<[`AccessReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Sharing.html#accessreply)\>

Defined in:
[srcts/client/client.ts:217](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L217)

Sends `access`, which the capability `visibility` gives: the record’s
access, and the users and groups that it is shared with. It fails with
`not_found`.

###### Parameters

| Parameter | Type |
|----|----|
| `args` | [`AccessArgs`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Sharing.html#accessargs) |

###### Returns

`Promise`\<[`AccessReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Sharing.html#accessreply)\>

##### setAccess()

> **setAccess**(`args`):
> `Promise`\<[`Empty`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#empty)\>

Defined in:
[srcts/client/client.ts:223](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L223)

Sends `set_access`, which the capability `visibility` gives: it sets the
record’s access, and leaves its shares as they are. It fails with
`not_found` and `forbidden`.

###### Parameters

| Parameter | Type |
|----|----|
| `args` | [`SetAccessArgs`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Sharing.html#setaccessargs) |

###### Returns

`Promise`\<[`Empty`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#empty)\>

##### share()

> **share**(`args`):
> `Promise`\<[`Empty`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#empty)\>

Defined in:
[srcts/client/client.ts:229](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L229)

Sends `share`, which the capability `sharing` gives: it lets a user or a
group open the record, and also add versions to it where `writable`
holds. It fails with `not_found` and `forbidden`.

###### Parameters

| Parameter | Type |
|----|----|
| `args` | [`ShareArgs`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Sharing.html#shareargs) |

###### Returns

`Promise`\<[`Empty`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#empty)\>

##### unshare()

> **unshare**(`args`):
> `Promise`\<[`Empty`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#empty)\>

Defined in:
[srcts/client/client.ts:234](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L234)

Sends `unshare`, which the capability `sharing` gives: it removes the
share of a user or a group. It fails with `not_found` and `forbidden`.

###### Parameters

| Parameter | Type |
|----|----|
| `args` | [`UnshareArgs`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Sharing.html#unshareargs) |

###### Returns

`Promise`\<[`Empty`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#empty)\>

##### findUsers()

> **findUsers**(`args`):
> `Promise`\<[`FindUsersReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Sharing.html#findusersreply)\>

Defined in:
[srcts/client/client.ts:239](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L239)

Sends `find_users`, which the capability `user_discovery` gives: the
users whose name starts with the query.

###### Parameters

| Parameter | Type |
|----|----|
| `args` | [`FindUsersArgs`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Sharing.html#findusersargs) |

###### Returns

`Promise`\<[`FindUsersReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Sharing.html#findusersreply)\>

##### findGroups()

> **findGroups**(`args`):
> `Promise`\<[`FindGroupsReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Sharing.html#findgroupsreply)\>

Defined in:
[srcts/client/client.ts:244](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L244)

Sends `find_groups`, which the capability `group_discovery` gives: the
groups whose name starts with the query.

###### Parameters

| Parameter | Type |
|----|----|
| `args` | [`FindGroupsArgs`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Sharing.html#findgroupsargs) |

###### Returns

`Promise`\<[`FindGroupsReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Sharing.html#findgroupsreply)\>

------------------------------------------------------------------------

### Backend

Defined in:
[srcts/client/client.ts:86](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L86)

The backend that R’s reply to the plugin’s request
[`backend`](#property-backendbackend) names, with the URL to which the
client sends each operation. A service of the deployment’s own serves
the storage API there, or R, at an endpoint of the page’s Shiny session,
on Connect or on a pins folder. A reply that names no backend, `none`,
makes no client.

#### Properties

| Property | Modifier | Type | Description | Defined in |
|----|----|----|----|----|
|  `backend` | `readonly` | `"service"` \| `"connect"` \| `"folder"` | Who serves the storage API: `service` for a service of the deployment’s own, `connect` for R on Connect with the visitor’s key, and `folder` for R on a pins folder, the folder backend. | [srcts/client/client.ts:92](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L92) |
|  `url` | `readonly` | `string` | The URL to which the client sends each operation: the service’s, which the blockr option `storage_backend` gives, or that of R’s endpoint, relative to the page. | [srcts/client/client.ts:98](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/client.ts#L98) |

## Failures

### StorageError

Defined in:
[srcts/client/errors.ts:18](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/errors.ts#L18)

Why a method of the client of the storage API rejected.

Where the backend reported a failure, the error carries the failure’s
code, such as `not_found`, and its message, which is for the user to
read. The code `failed` stands for a failure that the backend did not
report: a backend that could not be reached, or that replied with
another status or with no JSON of the API, as R does with the status 500
for a fault of its own. Where the backend replied with the status 401
but with no failure of the API, the error carries `unauthorized`
instead, with a message of the client’s own and no sign-in, since a 401
says that nobody is signed in.

#### Extends

- `Error`

#### Constructors

##### Constructor

> **new StorageError**(`code`, `message`, `signIn?`):
> [`StorageError`](#storageerror)

Defined in:
[srcts/client/errors.ts:33](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/errors.ts#L33)

An error of the code, with the message, and the URL of the service’s
sign-in where a failure of the code `unauthorized` carries one.

###### Parameters

| Parameter | Type                          |
|-----------|-------------------------------|
| `code`    | [`Code`](#code) \| `"failed"` |
| `message` | `string`                      |
| `signIn?` | `string`                      |

###### Returns

[`StorageError`](#storageerror)

###### Overrides

`Error.constructor`

#### Properties

| Property | Modifier | Type | Default value | Description | Overrides | Defined in |
|----|----|----|----|----|----|----|
|  `name` | `readonly` | `"StorageError"` | `"StorageError"` | The name of the error’s class, `StorageError`. | `Error.name` | [srcts/client/errors.ts:20](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/errors.ts#L20) |
|  `code` | `readonly` | [`Code`](#code) \| `"failed"` | `undefined` | The code of the backend’s failure, or `failed`. | \- | [srcts/client/errors.ts:22](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/errors.ts#L22) |
|  `signIn` | `readonly` | `string` \| `undefined` | `undefined` | The URL of the service’s sign-in, which a failure of the code `unauthorized` may carry, and the plugin links in place of the records. | \- | [srcts/client/errors.ts:27](https://github.com/BristolMyersSquibb/blockr.storage/blob/349c96f26bd6f9f8ea7abc4b5e0106d401c6b3d3/srcts/client/errors.ts#L27) |

------------------------------------------------------------------------

### Code

> **Code** = `"not_found"` \| `"key_taken"` \| `"invalid_key"` \|
> `"forbidden"` \| `"unauthorized"` \| `"unsupported"` \| `"invalid"`

Defined in: srcts/api/types.gen.ts:52

The code of a failure, which says why the operation failed. Over HTTP,
each code has a status of its own: 404 for `not_found`, 409 for
`key_taken`, 422 for `invalid_key`, 403 for `forbidden`, 401 for
`unauthorized`, 501 for `unsupported` and 400 for `invalid`.
