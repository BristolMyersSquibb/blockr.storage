# Listing and reading

The args and the replies of `list_records`, `record_versions` and
`read_version`.

Import them from `srcts/client`.

## ListRecordsReply

> **ListRecordsReply** = `object`

Defined in: srcts/api/types.gen.ts:125

Every record that the user may open, the user’s own and those shared
with them.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `records` | `object`\[\] | The records, the latest save first. | srcts/api/types.gen.ts:129 |

------------------------------------------------------------------------

## RecordVersionsArgs

> **RecordVersionsArgs** = `object`

Defined in: srcts/api/types.gen.ts:152

The record whose versions to list.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:156 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:160 |

------------------------------------------------------------------------

## RecordVersionsReply

> **RecordVersionsReply** = `object`

Defined in: srcts/api/types.gen.ts:166

Every version of the record.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `versions` | `object`\[\] | The versions, the latest first. | srcts/api/types.gen.ts:170 |

------------------------------------------------------------------------

## ReadVersionArgs

> **ReadVersionArgs** = `object`

Defined in: srcts/api/types.gen.ts:185

The version to read.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:189 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:193 |
|  `version?` | [`Version`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#version) | The version to read. Without it, the operation reads the record’s latest version. | srcts/api/types.gen.ts:197 |

------------------------------------------------------------------------

## ReadVersionReply

> **ReadVersionReply** = `object`

Defined in: srcts/api/types.gen.ts:203

The version, with the JSON board that its save stored.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `version` | [`Version`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#version) | The version that the operation read. | srcts/api/types.gen.ts:207 |
|  `saved` | [`Time`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#time) | The time of the save that added the version. | srcts/api/types.gen.ts:211 |
|  `board` | [`Board`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#board) | The JSON board that the save stored. | srcts/api/types.gen.ts:215 |
