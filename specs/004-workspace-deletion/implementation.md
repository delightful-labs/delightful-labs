# Workspace deletion design and verification

Initial qualification baseline: `e7b8f5e7` with Jazz `2.0.0-alpha.67`.

## Integration qualification

This record describes the tested alpha.67 implementation. It does not establish
compatibility with the newer `main` baseline `faf44bf9`, which uses Jazz
`2.0.0-beta.9`, native attachment bytes, and revised shared transaction/worker
contracts. Integration must preserve those upstream changes, regenerate the
schema and migration against the current chain, and rerun the affected native,
worker, shared-library, consumer and browser checks before merge. The branch
remains on its tested baseline for draft review.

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
for the alpha.67 browser worker; authority commit validates the read set. Ordinary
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

Passed under Node 24.22.2 / pnpm 10.28.0:

- Shared deletion, creation-transaction and domain-transaction suites: 54 tests.
- Finance worker host, workspace initialization and creation-transaction suites:
  125 tests, including financial drain, duplicate/stale refusal, shutdown custody,
  offline deletion admission, and independent identity readiness while workspace editing is withdrawn.
- Local First library type/Svelte checks, package build and strict publint.
- Finance type/Svelte checks and browser-fixture TypeScript checks.
- Clipper coordinator, web and extension type/Svelte checks.
- Workspace dependency identity/link check.
- Finance production build, including generated schema/permissions consistency.
- Targeted Local First lint and `git diff --check`.

Additional native and browser verification passed:

- Native deletion suite: 4 tests, asserting actual authority-side absence, related
  files/parts/uploads, system-category protection, preservation of another
  workspace, and non-owner refusal.
- Existing Finance authorization suite: 122 regression tests.
- Real-browser deletion test: confirmation wording, Cancel focus, Escape dismissal,
  trigger focus return, successful deletion, and reload without recreating the last
  workspace. The isolated preview build uses the in-memory Jazz fixture on port 5287.

Browser verification exposed two issues that were corrected: the test captured a
name before initial loading completed, and concurrent reads inside the browser
transaction did not settle. The adapter now loads authority scopes before opening
the transaction and performs its snapshot reads in order. The clean browser test
passes with temporary diagnostics removed. No dependency patch, destructive user
storage reset, or production operation was needed.
