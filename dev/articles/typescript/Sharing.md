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

Defined in: srcts/api/types.gen.ts:341

The record whose access and shares to give.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:345 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:349 |

------------------------------------------------------------------------

## AccessReply

> **AccessReply** = `object`

Defined in: srcts/api/types.gen.ts:355

Who may open the record.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `access` | [`Access`](#access) | Who may open the record. | srcts/api/types.gen.ts:359 |
|  `shares` | `object`\[\] | The users and groups that the record is shared with. On Connect, they are every user and group of the content item’s permissions, its collaborators included. | srcts/api/types.gen.ts:363 |

------------------------------------------------------------------------

## SetAccessArgs

> **SetAccessArgs** = `object`

Defined in: srcts/api/types.gen.ts:386

The record, and the access to give it.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:390 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:394 |
|  `access` | [`Access`](#access) | The access to give the record. | srcts/api/types.gen.ts:398 |

------------------------------------------------------------------------

## ShareArgs

> **ShareArgs** = `object`

Defined in: srcts/api/types.gen.ts:404

The record, and the user or the group to share it with.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:408 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:412 |
|  `principal` | [`Principal`](#principal) | The user that `find_users` gives, or the group that `find_groups` gives. | srcts/api/types.gen.ts:416 |
|  `group` | `boolean` | Whether the principal is a group rather than a user. | srcts/api/types.gen.ts:420 |
|  `writable` | `boolean` | Whether the user or the group’s members may also add versions to the record. | srcts/api/types.gen.ts:424 |

------------------------------------------------------------------------

## UnshareArgs

> **UnshareArgs** = `object`

Defined in: srcts/api/types.gen.ts:430

The record, and the user or the group whose share to remove.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The record’s owner. | srcts/api/types.gen.ts:434 |
|  `key` | [`Key`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#key) | The record’s key. | srcts/api/types.gen.ts:438 |
|  `principal` | [`Principal`](#principal) | A user or a group from the shares that `access` gives. | srcts/api/types.gen.ts:442 |

------------------------------------------------------------------------

## FindUsersArgs

> **FindUsersArgs** = `object`

Defined in: srcts/api/types.gen.ts:448

What the names of the users start with.

### Properties

| Property | Type     | Description                 | Defined in                 |
|----------|----------|-----------------------------|----------------------------|
|  `query` | `string` | The start of a user’s name. | srcts/api/types.gen.ts:452 |

------------------------------------------------------------------------

## FindUsersReply

> **FindUsersReply** = `object`

Defined in: srcts/api/types.gen.ts:458

The users whose name starts with the query.

### Properties

| Property | Type         | Description | Defined in                 |
|----------|--------------|-------------|----------------------------|
|  `users` | `object`\[\] | The users.  | srcts/api/types.gen.ts:462 |

------------------------------------------------------------------------

## FindGroupsArgs

> **FindGroupsArgs** = `object`

Defined in: srcts/api/types.gen.ts:485

What the names of the groups start with.

### Properties

| Property | Type     | Description                  | Defined in                 |
|----------|----------|------------------------------|----------------------------|
|  `query` | `string` | The start of a group’s name. | srcts/api/types.gen.ts:489 |

------------------------------------------------------------------------

## FindGroupsReply

> **FindGroupsReply** = `object`

Defined in: srcts/api/types.gen.ts:495

The groups whose name starts with the query.

### Properties

| Property  | Type         | Description | Defined in                 |
|-----------|--------------|-------------|----------------------------|
|  `groups` | `object`\[\] | The groups. | srcts/api/types.gen.ts:499 |
