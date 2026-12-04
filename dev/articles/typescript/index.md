# TypeScript reference

## srcts/client

The client of the storage API, through which Record storage reaches
every backend, so that its controls and dialogs know no backend. The
plugin makes the client from R’s reply to its request `backend`, with
[createStorageClient](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Storage-client.html#createstorageclient).
The client sends each operation over HTTP, to a service of the
deployment’s own or to R, which serves the API at an endpoint of the
page’s Shiny session, on Connect or on a pins folder.

Hey API writes the types of the operations’ args and replies from the
API’s description, `inst/storage-api.json`, which a service is written
against in any language. The args and the replies keep the API’s
snake_case.

### The client

| Page | Description |
|----|----|
| [Storage client](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Storage-client.md) | The client of the storage API, which the plugin makes from R’s reply to its request `backend`, the version of the storage API that it speaks, and the error with which its methods reject. |

### Args and replies

| Page | Description |
|----|----|
| [Records and versions](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Records-and-versions.md) | What names a record and a version, the JSON board that a version holds, and the empty args and reply. |
| [The backend and its user](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/The-backend-and-its-user.md) | The replies of `capabilities` and `user`. |
| [Listing and reading](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Listing-and-reading.md) | The args and the replies of `list_records`, `record_versions` and `read_version`. |
| [Saving](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Saving.md) | The args and the replies of `suggest_key`, `create_record`, `add_version`, `delete_version` and `delete_record`, which the capability `saving` gives. |
| [Sharing](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/typescript/Sharing.md) | The args and the replies of `access` and `set_access`, which the capability `visibility` gives, of `share` and `unshare`, which `sharing` gives, and of `find_users` and `find_groups`, which `user_discovery` and `group_discovery` give. |
