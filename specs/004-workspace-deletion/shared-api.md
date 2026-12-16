# Workspace deletion integration

`delightful-local-first/workspace/deletion/workflow` exports
`createWorkspaceDeletionTransaction`, `WorkspaceDeletionRequest`,
`WorkspaceDeletionResult` and `WorkspaceDeletionSpawner`.

`delightful-local-first/workspace` exports `WorkspaceDeletionDialog`. It accepts
the target name, a scope identity, caller-localized messages, an admitted
`canDelete` value and an `onDelete` callback. It owns simple disclosure and focus
return. Dismissal before submission has no mutation effect. Closing a submitted
dialog does not cancel or reverse deletion.

The application worker admits the current identity/target, drains domain
resources, and invokes deletion under an owner that outlives route rendering.
Use the existing owned-operation spawner boundary to keep the native machine and
SDK resources private. Later scope replacement forwards `CANCEL`; host shutdown
forwards `SHUTDOWN` and waits for completion before releasing the SDK.

The shared workflow records and confirms deletion intent, then opens a separate
transaction to remove the current graph. Both phases use the same shared
transaction custody, assessment, staging and settlement implementation as
workspace creation. The host supplies leaf capabilities:

- Optional `prepare` loads authority scopes before acquiring a transaction. It must not mutate data.
- `open`, `read` and pure `assess` bind and validate one transaction snapshot.
- `mark` stages the explicit, durable deletion intent.
- `stage` stages the selected graph removal after the second assessment.
- `commit`, `persist` and `rollback` report actual native outcomes.
- `retainDetached` retains the exact receipts if settlement or cleanup is unknown.
- Optional `readTimeoutMs` bounds a read before staging; timeout requires actual
  rollback confirmation, not an invented cancellation acknowledgement.

`intent` separately reports whether deletion intent was confirmed. The deletion
`result.settlement.kind` becomes `confirmed` only after graph removal is accepted
by the authority. Cancellation or shutdown after issue preserves the real
settlement. An unknown issued write must not be blindly replayed. Navigation
failure after confirmed deletion is a separate retry and never repeats mutation.

Finance supplies its native schema, owner/membership policy, related-record graph,
permission rules, resource drain and chooser navigation. Clipper can supply its
own schema and ownership policy through the same operation and presentation APIs.
The shared implementation contains no Finance table names, roles or currency rules.
Archive is a separate future operation; no archive behavior is introduced here.

Finance loads the selected authority scopes through `Db` before each transaction,
then reads them locally inside the serializable transaction. Authority commit
validates that read set. Its native adapter deliberately orders reads: concurrent
reads of one open transaction stalled in the alpha.67 browser worker, while the
ordered sequence passes both authority and real-browser coverage. No SDK patch is
required, and this version-specific ordering stays in the native adapter.
