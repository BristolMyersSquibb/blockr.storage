# Saving

The args and the replies of `suggest_key`, `create_record`,
`add_version`, `delete_version` and `delete_record`, which the
capability `saving` gives.

Import them from `srcts/client`.

## SuggestKeyArgs

> **SuggestKeyArgs** = `object`

Defined in: srcts/api/types.gen.ts:221

The name to make a key from.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `name` | `string` | The name, such as the board’s name or the name of an uploaded file. | srcts/api/types.gen.ts:225 |

------------------------------------------------------------------------

## SuggestKeyReply

> **SuggestKeyReply** = `object`

Defined in: srcts/api/types.gen.ts:231

The key that the backend makes from the name.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | A key that the backend takes, and which is free for the user. | srcts/api/types.gen.ts:235 |

------------------------------------------------------------------------

## CreateRecordArgs

Defined in:
[srcts/client/client.ts:105](https://github.com/BristolMyersSquibb/blockr.storage/blob/a8871ee6455456b491937d05fc881efc28affae0/srcts/client/client.ts#L105)

The args of `createRecord()`. The client sends the board alone as the
body of the request, and the key in the URL’s query.

### Properties

| Property | Modifier | Type | Description | Defined in |
|----|----|----|----|----|
|  `key` | `readonly` | `string` | The key to create the record under. | [srcts/client/client.ts:107](https://github.com/BristolMyersSquibb/blockr.storage/blob/a8871ee6455456b491937d05fc881efc28affae0/srcts/client/client.ts#L107) |
|  `board` | `readonly` | `string` | The board of the record’s first version, as the text of its JSON, as `core.store.save()` writes it. | [srcts/client/client.ts:112](https://github.com/BristolMyersSquibb/blockr.storage/blob/a8871ee6455456b491937d05fc881efc28affae0/srcts/client/client.ts#L112) |

------------------------------------------------------------------------

## CreateRecordReply

> **CreateRecordReply** = `object`

Defined in: srcts/api/types.gen.ts:241

The record that the operation created, with its first version.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner, the user whom the backend knows. | srcts/api/types.gen.ts:245 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:249 |
|  `version` | [`Version`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#version) | The record’s first version. | srcts/api/types.gen.ts:253 |
|  `saved` | [`Time`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#time) | The time of the save. | srcts/api/types.gen.ts:257 |

------------------------------------------------------------------------

## AddVersionArgs

Defined in:
[srcts/client/client.ts:120](https://github.com/BristolMyersSquibb/blockr.storage/blob/a8871ee6455456b491937d05fc881efc28affae0/srcts/client/client.ts#L120)

The args of `addVersion()`. The client sends the board alone as the body
of the request, and the owner and the key in the URL’s query.

### Properties

| Property | Modifier | Type | Description | Defined in |
|----|----|----|----|----|
|  `owner` | `readonly` | `string` | The record’s owner. | [srcts/client/client.ts:122](https://github.com/BristolMyersSquibb/blockr.storage/blob/a8871ee6455456b491937d05fc881efc28affae0/srcts/client/client.ts#L122) |
|  `key` | `readonly` | `string` | The record’s key. | [srcts/client/client.ts:124](https://github.com/BristolMyersSquibb/blockr.storage/blob/a8871ee6455456b491937d05fc881efc28affae0/srcts/client/client.ts#L124) |
|  `board` | `readonly` | `string` | The board of the new version, as the text of its JSON, as `core.store.save()` writes it. | [srcts/client/client.ts:129](https://github.com/BristolMyersSquibb/blockr.storage/blob/a8871ee6455456b491937d05fc881efc28affae0/srcts/client/client.ts#L129) |

------------------------------------------------------------------------

## AddVersionReply

> **AddVersionReply** = `object`

Defined in: srcts/api/types.gen.ts:263

The version that the operation added.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `version` | [`Version`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#version) | The version that the save added. | srcts/api/types.gen.ts:267 |
|  `saved` | [`Time`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#time) | The time of the save. | srcts/api/types.gen.ts:271 |

------------------------------------------------------------------------

## DeleteVersionArgs

> **DeleteVersionArgs** = `object`

Defined in: srcts/api/types.gen.ts:277

The version to delete.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:281 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:285 |
|  `version` | [`Version`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#version) | The version to delete. | srcts/api/types.gen.ts:289 |

------------------------------------------------------------------------

## DeleteRecordArgs

> **DeleteRecordArgs** = `object`

Defined in: srcts/api/types.gen.ts:295

The record to delete.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:299 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:303 |
