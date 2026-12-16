# Saving

The args and the replies of `suggest_key`, `create_record`,
`add_version`, `delete_version` and `delete_record`, which the
capability `saving` gives.

Import them from `srcts/client`.

## SuggestKeyArgs

> **SuggestKeyArgs** = `object`

Defined in: srcts/api/types.gen.ts:225

The name to make a key from.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `name` | `string` | The name, such as the board’s name or the name of an uploaded file. | srcts/api/types.gen.ts:229 |

------------------------------------------------------------------------

## SuggestKeyReply

> **SuggestKeyReply** = `object`

Defined in: srcts/api/types.gen.ts:235

The key that the backend makes from the name.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | A key that the backend takes, and which is free for the user. | srcts/api/types.gen.ts:239 |

------------------------------------------------------------------------

## CreateRecordArgs

Defined in:
[srcts/client/client.ts:113](https://github.com/BristolMyersSquibb/blockr.storage/blob/e398835f14c7d42fbd315e55fb625ea4ad16a49d/srcts/client/client.ts#L113)

The args of `createRecord()`. The client sends the board alone as the
body of the request, and the key and the board’s name in the URL’s
query.

### Properties

| Property | Modifier | Type | Description | Defined in |
|----|----|----|----|----|
|  `key` | `readonly` | `string` | The key to create the record under. | [srcts/client/client.ts:115](https://github.com/BristolMyersSquibb/blockr.storage/blob/e398835f14c7d42fbd315e55fb625ea4ad16a49d/srcts/client/client.ts#L115) |
|  `name` | `readonly` | `string` | The board’s name, which the backend keeps with the record, so that `listRecords()` gives it without reading the board. | [srcts/client/client.ts:120](https://github.com/BristolMyersSquibb/blockr.storage/blob/e398835f14c7d42fbd315e55fb625ea4ad16a49d/srcts/client/client.ts#L120) |
|  `board` | `readonly` | `string` | The board of the record’s first version, as the text of its JSON, as `core.store.save()` writes it. | [srcts/client/client.ts:125](https://github.com/BristolMyersSquibb/blockr.storage/blob/e398835f14c7d42fbd315e55fb625ea4ad16a49d/srcts/client/client.ts#L125) |

------------------------------------------------------------------------

## CreateRecordReply

> **CreateRecordReply** = `object`

Defined in: srcts/api/types.gen.ts:245

The record that the operation created, with its first version.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner, the user whom the backend knows. | srcts/api/types.gen.ts:249 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:253 |
|  `version` | [`Version`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#version) | The record’s first version. | srcts/api/types.gen.ts:257 |
|  `saved` | [`Time`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#time) | The time of the save. | srcts/api/types.gen.ts:261 |

------------------------------------------------------------------------

## AddVersionArgs

Defined in:
[srcts/client/client.ts:133](https://github.com/BristolMyersSquibb/blockr.storage/blob/e398835f14c7d42fbd315e55fb625ea4ad16a49d/srcts/client/client.ts#L133)

The args of `addVersion()`. The client sends the board alone as the body
of the request, and the owner, the key and the board’s name in the URL’s
query.

### Properties

| Property | Modifier | Type | Description | Defined in |
|----|----|----|----|----|
|  `owner` | `readonly` | `string` | The record’s owner. | [srcts/client/client.ts:135](https://github.com/BristolMyersSquibb/blockr.storage/blob/e398835f14c7d42fbd315e55fb625ea4ad16a49d/srcts/client/client.ts#L135) |
|  `key` | `readonly` | `string` | The record’s key. | [srcts/client/client.ts:137](https://github.com/BristolMyersSquibb/blockr.storage/blob/e398835f14c7d42fbd315e55fb625ea4ad16a49d/srcts/client/client.ts#L137) |
|  `name` | `readonly` | `string` | The board’s name, which the backend keeps with the record in place of the one before, so that `listRecords()` gives it without reading the board. | [srcts/client/client.ts:142](https://github.com/BristolMyersSquibb/blockr.storage/blob/e398835f14c7d42fbd315e55fb625ea4ad16a49d/srcts/client/client.ts#L142) |
|  `board` | `readonly` | `string` | The board of the new version, as the text of its JSON, as `core.store.save()` writes it. | [srcts/client/client.ts:147](https://github.com/BristolMyersSquibb/blockr.storage/blob/e398835f14c7d42fbd315e55fb625ea4ad16a49d/srcts/client/client.ts#L147) |

------------------------------------------------------------------------

## AddVersionReply

> **AddVersionReply** = `object`

Defined in: srcts/api/types.gen.ts:267

The version that the operation added.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `version` | [`Version`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#version) | The version that the save added. | srcts/api/types.gen.ts:271 |
|  `saved` | [`Time`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#time) | The time of the save. | srcts/api/types.gen.ts:275 |

------------------------------------------------------------------------

## DeleteVersionArgs

> **DeleteVersionArgs** = `object`

Defined in: srcts/api/types.gen.ts:281

The version to delete.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:285 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:289 |
|  `version` | [`Version`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#version) | The version to delete. | srcts/api/types.gen.ts:293 |

------------------------------------------------------------------------

## DeleteRecordArgs

> **DeleteRecordArgs** = `object`

Defined in: srcts/api/types.gen.ts:299

The record to delete.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:303 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:307 |
