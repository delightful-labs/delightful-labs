# Workspace deletion design and verification

Current integration baseline: `faf44bf9` with Jazz `2.0.0-beta.9`.
The initial alpha.67 qualification at `e7b8f5e7` remains historical evidence;
the checks below are rerun against the integrated implementation.

## Upstream integration

- Preserve the current worker's leased resource group and independent access
  observations. Deletion waits for the existing forms/resource shutdown boundary.
- Preserve authority-required creation, explicit native rejection, staging against
  assessed records, attempt-bound acquisition/custody and rollback evidence in the
  extracted shared transaction lifecycle. The creation API remains compatible.
- Delete native attachment bytes with the file row; the removed `fileParts` table
  is not restored. Include assigned and unassigned shared tag links in cleanup.
- Grant deletion-only reads for legacy check-detail rows whose ordinary read
  permission remains disabled, so the selected cleanup graph includes them.
- Regenerate schema, permissions and the additive migration from the current
  `ede6f21e7398` schema to `fe2864dcf18d`, preserving upstream migration history.
- Use the SDK's current `device-account` authentication mode in native fixtures.

## Behavior

Finance workspace settings now compose Local First's deletion confirmation
dialog. Only the owner can initiate deletion, and the worker rejects stale
scope headers, duplicate intents and observed offline admission. Existing product
messages are reused; the sole new message is the user-approved generic
`status.confirm_delete_name`: “Delete {name}? This cannot be undone.”

The host withdraws ordinary commands/queries, shuts down the financial operation
group, and waits for actual resource release. An owned-operation boundary keeps
the SDK-bound child private and alive through cancellation and shutdown.

The shared deletion workflow loads authority scopes before acquiring each
transaction. It confirms owner-authored intent, then rereads the loaded graph
locally and deletes it in a separate serializable transaction. Reads are ordered
inside each transaction; authority commit validates the read set. Ordinary
editing cannot delete system categories; the new deletion-only permission branch
requires committed owner intent. Ordinary writes are refused once intent is
recorded. Profile initialization provenance remains intact, so the existing
initializer does not recreate a workspace simply because its data was deleted.

Deletion reports success only after authority confirmation. Unknown intent and
unknown graph writes remain distinct, retain exact receipts, and disable a blind
repeat in that host. Read timeouts require rollback confirmation. Issued-write
timeouts preserve uncertainty. Navigation failure can be retried without deleting
again. Completed feedback is cleared on session binding replacement.

## Shared boundaries

- `packages/local-first/src/lib/machines/workspaces/transaction.ts`: extracted
  transaction lifetime; creation retains its existing public adapter and behavior.
- `workspace/deletion/workflow`: public deletion request/result/spawner contracts
  and the shared operation factory. No Finance schemas or roles are embedded.
- `workspace`: public caller-localized `WorkspaceDeletionDialog` composition.
- Finance's adapter supplies owner/membership checks, native ID-only graph reads,
  selected deletes and exact Jazz receipts. Its worker owns financial drain and
  routing. The additive schema migration initializes deletion intent to null.

Clipper can supply its own native graph/policy through the public spawner and use
the same dialog with i18next messages. No Clipper management UI or archive option
is introduced by this change.

## Verification

Node 24.22.2 / pnpm 10.28.0, Jazz `2.0.0-beta.9`:

- Full Local First unit suite: 1,396 tests passed, including creation/deletion,
  custody, authority rejection and rollback evidence.
- Full Finance unit/native suite: 1,970 tests passed. This includes worker drain,
  stale/duplicate refusal, shutdown custody, owner/non-owner authorization,
  native attachment bytes, hidden legacy check details and unassigned tag links.
- Clipper unit suite: 996 tests passed after building its required parser-worker fixture.
- Full Local First type/Svelte check (including test fixtures), shared library builds and strict publint
  passed. Finance, Clipper coordinator/web/extension type/Svelte checks passed.
- Shared packed consumer verification and native ES-module worker smoke checks passed.
- Finance production build and browser-fixture TypeScript checks passed.
- Real-browser deletion test passed with disposable Jazz on port 5287: approved
  confirmation copy, Cancel focus, Escape dismissal, focus return, final-workspace
  removal and reload without replacement initialization.
- Workspace dependency identity/link check, targeted lint, six-context guidance
  validation and whitespace checks passed.

Native fixtures and browser runs use disposable authorities/storage; no production
data operation is performed. Hosted CI results remain separate from these local checks.
