# Delightful Tags

Finance and Clipper share this tag model, schema fields, name rules and native
mutation planning. Tags and assignments use opaque UUIDs; all selections use tag
IDs. Existing longer names remain readable; create and rename use the same limits.

`tagChangeRefusal` and `prepareTagSelection` assess records in an authorized
namespace. `stageTagChange` and `stageTagSelection` issue the selected native writes
through a small table binding. They do not open transactions, own settlement or
perform access checks. The caller's existing Worker/transaction owner retains
those responsibilities. Finance supplies its kind/category fields in that binding.

`schema` exports native field factories using the consumer's Jazz builders, so the
feature introduces no separate SDK instance. UI components remain in DUI and
receive IDs, labels, comparison functions and callbacks.

Run `pnpm tags:check` and `pnpm tags:test` at the workspace root. Both consumers'
native permission and transaction tests qualify their actual bindings.
