# The backend and its user

The replies of `capabilities` and `user`.

Import them from `srcts/client`.

## CapabilitiesReply

> **CapabilitiesReply** = `object`

Defined in: srcts/api/types.gen.ts:77

The version of the storage API that the backend speaks, and the flags of
its capabilities.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `api` | `number` | The version of the storage API that the backend speaks, 1 for the API that this description gives. The plugin uses a backend only where it speaks the backend’s version. | srcts/api/types.gen.ts:81 |
|  `saving` | `boolean` | Whether the backend gives the user `suggest_key`, `create_record`, `add_version`, `delete_version` and `delete_record`. A backend may withhold them from a user who may only open records, as Connect withholds them from a viewer. | srcts/api/types.gen.ts:85 |
|  `versioning` | `boolean` | Whether the backend keeps every version of a record. Where it keeps none, a record holds one version, which `add_version` replaces. | srcts/api/types.gen.ts:89 |
|  `sharing` | `boolean` | Whether the backend gives `share` and `unshare`. | srcts/api/types.gen.ts:93 |
|  `visibility` | `boolean` | Whether the backend gives `access` and `set_access`. | srcts/api/types.gen.ts:97 |
|  `user_discovery` | `boolean` | Whether the backend gives `find_users`. | srcts/api/types.gen.ts:101 |
|  `group_discovery` | `boolean` | Whether the backend gives `find_groups`. | srcts/api/types.gen.ts:105 |

------------------------------------------------------------------------

## UserReply

> **UserReply** = `object`

Defined in: srcts/api/types.gen.ts:111

The user whom the backend knows.

### Properties

| Property | Type | Description | Defined in |
|----|----|----|----|
|  `owner` | [`Owner`](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.html#owner) | The user as an owner of records. | srcts/api/types.gen.ts:115 |
|  `name` | `string` | The user’s name, from which the plugin takes the initials that it shows. | srcts/api/types.gen.ts:119 |
