# Storage client

The client of the storage API, which the plugin makes from R’s reply to
its request `backend`, and the error with which its methods reject.

Import them from `srcts/client`.

## Client

### createStorageClient()

> **createStorageClient**(`backend`, `core`):
> [`StorageClient`](#storageclient)

Defined in:
[srcts/client/client.ts:230](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L230)

The client of the storage API for the backend that R’s reply to the
plugin’s request `backend` names.

To a service, the client sends each operation with `fetch()`, as a POST
of the args as JSON to the service’s URL with the operation’s name
appended to its path, with the browser’s own credentials and none of its
own. To R, it sends each operation as the plugin’s request of the
operation’s name, through `core.request()`.

Within the client, a board is the text of its JSON, as
`core.store.save()` writes it and `core.store.open()` opens it. The
client sends it to a service as the JSON object that the text holds, and
to R in the request’s body, as the text. A reply that holds a board,
that of `readVersion()`, gives it as the text of its JSON.

It throws a TypeError for a backend of another kind, and for a service
whose URL is no URL.

#### Parameters

| Parameter | Type                  |
|-----------|-----------------------|
| `backend` | [`Backend`](#backend) |
| `core`    | `CoreApi`             |

#### Returns

[`StorageClient`](#storageclient)

------------------------------------------------------------------------

### StorageClient

Defined in:
[srcts/client/client.ts:116](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L116)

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
[srcts/client/client.ts:121](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L121)

Sends `capabilities`, which every backend gives: the version of the
storage API that the backend speaks, and the flags of its capabilities.

###### Returns

`Promise`\<[`CapabilitiesReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/The-backend-and-its-user.html#capabilitiesreply)\>

##### user()

> **user**():
> `Promise`\<[`UserReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/The-backend-and-its-user.html#userreply)\>

Defined in:
[srcts/client/client.ts:126](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L126)

Sends `user`, which every backend gives: the user whom the backend
knows. A service fails with `unauthorized` while nobody is signed in.

###### Returns

`Promise`\<[`UserReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/The-backend-and-its-user.html#userreply)\>

##### listRecords()

> **listRecords**():
> `Promise`\<[`ListRecordsReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Listing-and-reading.html#listrecordsreply)\>

Defined in:
[srcts/client/client.ts:131](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L131)

Sends `list_records`, which every backend gives: every record that the
user may open, the latest save first.

###### Returns

`Promise`\<[`ListRecordsReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Listing-and-reading.html#listrecordsreply)\>

##### recordVersions()

> **recordVersions**(`args`):
> `Promise`\<[`RecordVersionsReply`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Listing-and-reading.html#recordversionsreply)\>

Defined in:
[srcts/client/client.ts:136](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L136)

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
[srcts/client/client.ts:142](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L142)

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
[srcts/client/client.ts:148](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L148)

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
[srcts/client/client.ts:156](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L156)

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
[srcts/client/client.ts:163](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L163)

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
[srcts/client/client.ts:169](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L169)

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
[srcts/client/client.ts:174](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L174)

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
[srcts/client/client.ts:180](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L180)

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
[srcts/client/client.ts:186](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L186)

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
[srcts/client/client.ts:192](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L192)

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
[srcts/client/client.ts:197](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L197)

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
[srcts/client/client.ts:202](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L202)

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
[srcts/client/client.ts:207](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L207)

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

> **Backend** = { `backend`: `"service"`; `url`: `string`; } \| {
> `backend`: `"connect"` \| `"folder"`; }

Defined in:
[srcts/client/client.ts:86](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L86)

The backend that R’s reply to the plugin’s request `backend` names, to
which the client sends each operation: a service of the deployment’s
own, by its URL, or R, which serves the storage API on Connect or on a
pins folder. A reply that names no backend, `none`, makes no client.

#### Union Members

##### Type Literal

{ `backend`: `"service"`; `url`: `string`; }

| Name | Type | Description | Defined in |
|----|----|----|----|
| `backend` | `"service"` | A service that speaks the storage API over HTTP. | [srcts/client/client.ts:89](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L89) |
| `url` | `string` | The service’s URL, which the blockr option `storage_backend` gives. | [srcts/client/client.ts:91](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L91) |

------------------------------------------------------------------------

##### Type Literal

{ `backend`: `"connect"` \| `"folder"`; }

| Name | Type | Description | Defined in |
|----|----|----|----|
| `backend` | `"connect"` \| `"folder"` | R, which serves the storage API on Connect with the visitor’s key, or on a pins folder, the folder backend. | [srcts/client/client.ts:98](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/client.ts#L98) |

## Failures

### StorageError

Defined in:
[srcts/client/errors.ts:15](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/errors.ts#L15)

Why a method of the client of the storage API rejected.

Where the backend reported a failure, the error carries the failure’s
code, such as `not_found`, and its message, which is for the user to
read. The code `failed` stands for a failure that the backend did not
report: a service that could not be reached, or that replied with
another status or with no JSON of the API, and a request that R failed
to answer, dropped, or answered with no JSON of the API.

#### Extends

- `Error`

#### Constructors

##### Constructor

> **new StorageError**(`code`, `message`, `signIn?`):
> [`StorageError`](#storageerror)

Defined in:
[srcts/client/errors.ts:30](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/errors.ts#L30)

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
|  `name` | `readonly` | `"StorageError"` | `"StorageError"` | The name of the error’s class, `StorageError`. | `Error.name` | [srcts/client/errors.ts:17](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/errors.ts#L17) |
|  `code` | `readonly` | [`Code`](#code) \| `"failed"` | `undefined` | The code of the backend’s failure, or `failed`. | \- | [srcts/client/errors.ts:19](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/errors.ts#L19) |
|  `signIn` | `readonly` | `string` \| `undefined` | `undefined` | The URL of the service’s sign-in, which a failure of the code `unauthorized` may carry, and the plugin links in place of the records. | \- | [srcts/client/errors.ts:24](https://github.com/BristolMyersSquibb/blockr.storage/blob/bc2cfb857588847083c45037f83ca30181fc622e/srcts/client/errors.ts#L24) |

------------------------------------------------------------------------

### Code

> **Code** = `"not_found"` \| `"key_taken"` \| `"invalid_key"` \|
> `"forbidden"` \| `"unauthorized"` \| `"unsupported"` \| `"invalid"`

Defined in: srcts/api/types.gen.ts:52

The code of a failure, which says why the operation failed. Over HTTP,
each code has a status of its own: 404 for `not_found`, 409 for
`key_taken`, 422 for `invalid_key`, 403 for `forbidden`, 401 for
`unauthorized`, 501 for `unsupported` and 400 for `invalid`.
