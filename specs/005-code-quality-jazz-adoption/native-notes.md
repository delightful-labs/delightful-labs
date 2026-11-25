# R03: one active native note-content runtime

Status: implementation and scoped qualification complete; ready for review.
Baseline: R17 commit `36aa7d14`, with main still at `455b1ca4` after fetch.
The user authorized continuing implementation and tests after committing R17.

## Consumer trace and retained data

`createLibraryRecords` constructs `notes: createNoteRecords(...)`, but the only
callers of that capability are the legacy `notes.test.ts` and
`note-offline.test.ts`. The adapter, note-creation/revision domain charts,
eligibility helpers and causal projection have no live web or extension caller.
There is no note-specific backup/export or fake-data consumer of that runtime.

Live readers, editors, annotations, publication, worker renderers and extension
capture use native `app.notes.text`, its text merge/editedFrom semantics and Jazz
history. `annotations/recovery.ts`, `NoteEditor.svelte` and the library capability
still use the local draft store and its bounded note-target/draft contracts.
Those contracts and persisted IndexedDB draft representation remain unchanged,
including the larger recoverable-text bound and `baseRevisionIds` field.

`noteRevisions` remains in the schema, generated bindings, native permissions and
historical snapshots. Its existing data remains directly queryable by authorized
SDK users, with the existing immutable-history policy. No table, row, permission,
migration or stored history is removed or rewritten. No legacy-to-native text
import or alternate reader is introduced: the retired runtime already had no
production reader. The existing native text reader remains the sole application
content authority.

## Actor/resource design before edits

Remove the uncalled legacy `create`/`stage` transaction roots from library records
and delete their exclusive helpers/tests. The production actor tree remains:
annotation owner → prepare → DLF domain transaction owner → annotation domain
read/admission/stage → native commit/local settlement → existing receipt handling.
No new owner, cancellation protocol, retry, session, or database resource is added.
The existing note-draft owner retains its queue, native IndexedDB settlement,
recovery and scope/sequence acknowledgment lifecycle.

## Qualification

Remove tests that only exercise deleted causal revision behavior. Keep native
schema/permission retention coverage and offline persistence, using the current
annotation transaction path. Exercise native text editing while legacy rows are
present, exact legacy-row preservation, local close/reopen and draft contracts.
Run Clipper type/lint/format, unit/components and affected native browser/offline
flows. R17's unrelated remove/re-add annotation failure is recorded in
[validation.md](validation.md) and is not represented as a new passing result.


## Implemented change and evidence

Removed `backend/jazz/notes.ts`, its two obsolete domain charts and eligibility
helpers, the legacy attempt fixture, the revision-only test suite and causal
projection validators/tests. `createLibraryRecords` no longer constructs the
unused capability. `notes/schema.ts` now defines only the live bounded text,
target, local draft and acknowledgment contracts directly, with the same stored
shape, limits and validation behavior.

The native annotation tests now verify that observing/editing native note text
never substitutes legacy revision content, retained revision rows remain exact,
foreign readers cannot access them, and immutable-history permissions still
reject overwrites/deletion. The persistent offline test now uses the real
annotation transaction workflow and verifies native text and legacy rows after
close/reopen without an authority.

| Check | Result |
| --- | --- |
| Full `pnpm verify` | Passed: vendor, formatting, lint, type/Svelte/service-worker checks, 997 unit tests, 34 component tests and production build |
| Native worker host/account-binding browser cases | 11 passed |
| Current annotation edit/recovery browser cases | 3 passed |
| Scoped draft persistence browser case | 1 passed |
| Packaged Chromium extension suite | 12 passed |
| Production offline/restart suite / two production builds | 12 passed, including two complete offline browser restarts and native annotation reconciliation |

The only initial targeted-test failure was the sandbox refusing the policy
fixture's listener. Running verification with native execution access resolved
that environment restriction. No assertions were weakened. The earlier unrelated
annotation remove/re-add failure remains separately recorded, rather than being
reported as a passing full annotation suite.


Schema generation remains up to date without modifying schema, generated
bindings, permissions or migration artifacts. There are no remaining production
legacy-revision references outside the intentionally retained schema/policy.
The user authorized the R03 local commit on 2026-11-24. R17 and the
review/specification records were committed as `36aa7d14`. No remote branch,
deployment or user data changed.
