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

> **CreateRecordArgs** = `object`

Defined in: srcts/api/types.gen.ts:241

The record to create.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The key to create the record under. | srcts/api/types.gen.ts:245 |
|  `board` | [`Board`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#board) | The JSON board of the record’s first version. | srcts/api/types.gen.ts:249 |

------------------------------------------------------------------------

## CreateRecordReply

> **CreateRecordReply** = `object`

Defined in: srcts/api/types.gen.ts:255

The record that the operation created, with its first version.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner, the user whom the backend knows. | srcts/api/types.gen.ts:259 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:263 |
|  `version` | [`Version`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#version) | The record’s first version. | srcts/api/types.gen.ts:267 |
|  `saved` | [`Time`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#time) | The time of the save. | srcts/api/types.gen.ts:271 |

------------------------------------------------------------------------

## AddVersionArgs

> **AddVersionArgs** = `object`

Defined in: srcts/api/types.gen.ts:277

The record, and the board of its new version.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:281 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:285 |
|  `board` | [`Board`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#board) | The JSON board of the new version. | srcts/api/types.gen.ts:289 |

------------------------------------------------------------------------

## AddVersionReply

> **AddVersionReply** = `object`

Defined in: srcts/api/types.gen.ts:295

The version that the operation added.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `version` | [`Version`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#version) | The version that the save added. | srcts/api/types.gen.ts:299 |
|  `saved` | [`Time`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#time) | The time of the save. | srcts/api/types.gen.ts:303 |

------------------------------------------------------------------------

## DeleteVersionArgs

> **DeleteVersionArgs** = `object`

Defined in: srcts/api/types.gen.ts:309

The version to delete.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:313 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:317 |
|  `version` | [`Version`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#version) | The version to delete. | srcts/api/types.gen.ts:321 |

------------------------------------------------------------------------

## DeleteRecordArgs

> **DeleteRecordArgs** = `object`

Defined in: srcts/api/types.gen.ts:327

The record to delete.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:331 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:335 |
