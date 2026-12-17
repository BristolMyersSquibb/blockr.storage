# Record storage

## record-storage

The module of Record storage’s plugin class, record_storage_plugin of
blockr.storage.

The module’s default export is the class without its id
(<https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.1.12#a-plugin>).
Its `storage` gives the plugin’s controls, which every frontend draws,
and names the board to open as the page starts: the version of the
record that the page’s URL names, if it names one. Its `start` runs as
each board opens. The class keeps no state, so the board holds nothing
for it.

A module loads once per page, so the class made here holds what has to
outlive the opening of a board: the backend, the listing and the open
record.

### api

> `const` **api**: `1` = `1`

Defined in:
[srcts/modules/record-storage/index.ts:25](https://github.com/BristolMyersSquibb/blockr.storage/blob/3ca08cb0501ef312405b5905e53116c5ac061db4/srcts/modules/record-storage/index.ts#L25)

The major of core’s JS API that the module was built against, which core
checks as it loads the module.

------------------------------------------------------------------------

### default

> **default**:
> [`Required`](https://www.typescriptlang.org/docs/handbook/utility-types.html#requiredtype)\<[`Pick`](https://www.typescriptlang.org/docs/handbook/utility-types.html#picktype-keys)\<`PluginClass`,
> `"start"` \| `"storage"`\>\>

Defined in:
[srcts/modules/record-storage/index.ts:28](https://github.com/BristolMyersSquibb/blockr.storage/blob/3ca08cb0501ef312405b5905e53116c5ac061db4/srcts/modules/record-storage/index.ts#L28)

The plugin class without its id, with its `storage` and its `start`.
