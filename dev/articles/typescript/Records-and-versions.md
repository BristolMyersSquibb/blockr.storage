# Records and versions

What names a record and a version, the JSON board that a version holds,
and the empty args and reply.

Import them from `srcts/client`.

## Owner

> **Owner** = `string`

Defined in: srcts/api/types.gen.ts:10

The owner of a record, a string that the backend gives, such as the
account’s name on Connect. Its owner and its key name a record, so two
owners may each hold a record under the same key.

------------------------------------------------------------------------

## Key

> **Key** = `string`

Defined in: srcts/api/types.gen.ts:15

The key under which the backend keeps a record, which the user picks at
the record’s first save and which never changes. The storage API fixes
no form for a key: each backend takes the keys that it can keep, and
refuses any other with `invalid_key`.

------------------------------------------------------------------------

## Version

> **Version** = `string`

Defined in: srcts/api/types.gen.ts:20

A version of a record, by a string that the backend gives, such as the
version of a pin.

------------------------------------------------------------------------

## Time

> **Time** = `string`

Defined in: srcts/api/types.gen.ts:25

A time, as a string in ISO 8601, with its time zone.

------------------------------------------------------------------------

## Board

> **Board** = `string`

Defined in: srcts/api/types.gen.ts:30

A JSON board, the JSON object that blockr.core writes as a board’s file.
A backend gives back the JSON board that a save stored, with the members
of each object in the order that they came. That order carries meaning:
a board’s cards follow the order of its blocks, and a variadic input
takes its links in order. R stores the text that the client sent, and
gives it back without reading it. The client takes and gives it as the
text of its JSON, as blockr.core’s store writes and opens it, and sends
and reads it as the JSON object.

------------------------------------------------------------------------

## Empty

> **Empty** = `object`

Defined in: srcts/api/types.gen.ts:45

An empty object, which an operation that takes no args takes, and an
operation that gives nothing back replies with.

### Index Signature

\$\$\`key\`: \`string\`\$\$: `never`
