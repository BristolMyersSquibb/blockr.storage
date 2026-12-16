# Sharing

The args and the replies of `access` and `set_access`, which the
capability `visibility` gives, of `share` and `unshare`, which `sharing`
gives, and of `find_users` and `find_groups`, which `user_discovery` and
`group_discovery` give.

Import them from `srcts/client`.

## Principal

> **Principal** = `string`

Defined in: srcts/api/types.gen.ts:35

A user or a group, by a string that the backend gives, such as the GUID
of a user or a group on Connect.

------------------------------------------------------------------------

## Access

> **Access** = `"acl"` \| `"logged_in"` \| `"all"`

Defined in: srcts/api/types.gen.ts:40

Who may open a record. An access of `acl` lets only the owner and the
users and groups that the record’s shares list open the record,
`logged_in` every user who is signed in, and `all` everyone. A record
whose access is `acl`, with no shares, is private.

------------------------------------------------------------------------

## AccessArgs

> **AccessArgs** = `object`

Defined in: srcts/api/types.gen.ts:313

The record whose access and shares to give.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:317 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:321 |

------------------------------------------------------------------------

## AccessReply

> **AccessReply** = `object`

Defined in: srcts/api/types.gen.ts:327

Who may open the record.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `access` | [`Access`](#access) | Who may open the record. | srcts/api/types.gen.ts:331 |
|  `shares` | `object`\[\] | The users and groups that the record is shared with. On Connect, they are every user and group of the content item’s permissions, its collaborators included. | srcts/api/types.gen.ts:335 |

------------------------------------------------------------------------

## SetAccessArgs

> **SetAccessArgs** = `object`

Defined in: srcts/api/types.gen.ts:362

The record, and the access to give it.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:366 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:370 |
|  `access` | [`Access`](#access) | The access to give the record. | srcts/api/types.gen.ts:374 |

------------------------------------------------------------------------

## ShareArgs

> **ShareArgs** = `object`

Defined in: srcts/api/types.gen.ts:380

The record, and the user or the group to share it with.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:384 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:388 |
|  `principal` | [`Principal`](#principal) | The user that `find_users` gives, or the group that `find_groups` gives. | srcts/api/types.gen.ts:392 |
|  `group` | `boolean` | Whether the principal is a group rather than a user. | srcts/api/types.gen.ts:396 |
|  `writable` | `boolean` | Whether the user or the group’s members may also add versions to the record. | srcts/api/types.gen.ts:400 |

------------------------------------------------------------------------

## UnshareArgs

> **UnshareArgs** = `object`

Defined in: srcts/api/types.gen.ts:406

The record, and the user or the group whose share to remove.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:410 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:414 |
|  `principal` | [`Principal`](#principal) | A user or a group from the shares that `access` gives. | srcts/api/types.gen.ts:418 |

------------------------------------------------------------------------

## FindUsersArgs

> **FindUsersArgs** = `object`

Defined in: srcts/api/types.gen.ts:424

What the names of the users start with.

### Properties

| Property | Type     | Description                 | Defined in                 |
|----------|----------|-----------------------------|----------------------------|
|  `query` | `string` | The start of a user’s name. | srcts/api/types.gen.ts:428 |

------------------------------------------------------------------------

## FindUsersReply

> **FindUsersReply** = `object`

Defined in: srcts/api/types.gen.ts:434

The users whose name starts with the query.

### Properties

| Property | Type         | Description | Defined in                 |
|----------|--------------|-------------|----------------------------|
|  `users` | `object`\[\] | The users.  | srcts/api/types.gen.ts:438 |

------------------------------------------------------------------------

## FindGroupsArgs

> **FindGroupsArgs** = `object`

Defined in: srcts/api/types.gen.ts:457

What the names of the groups start with.

### Properties

| Property | Type     | Description                  | Defined in                 |
|----------|----------|------------------------------|----------------------------|
|  `query` | `string` | The start of a group’s name. | srcts/api/types.gen.ts:461 |

------------------------------------------------------------------------

## FindGroupsReply

> **FindGroupsReply** = `object`

Defined in: srcts/api/types.gen.ts:467

The groups whose name starts with the query.

### Properties

| Property  | Type         | Description | Defined in                 |
|-----------|--------------|-------------|----------------------------|
|  `groups` | `object`\[\] | The groups. | srcts/api/types.gen.ts:471 |
