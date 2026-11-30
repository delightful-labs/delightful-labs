# Monorepo duplication cleanup

The full R01–R18 cleanup remains authorized. Complete the work by removing
superseded implementations and using native Svelte, XState and Jazz capabilities.
Do not defer implementation merely to reduce the diff. Stop for the owner's
decision when a design is uncertain or would require substantial new code.

## Clipper reset decision

On November 30 the owner confirmed that older Clipper clients need no support,
there is no production Clipper data, and all Clipper data may be reset. Finance
data and its compatibility requirements remain protected.

Replace custom preference, organization and tag histories with native fields and
membership rows. On November 30 the owner also rejected furthest-ever progress
and approved one current saved reading position. Use one native scalar progress
and its matching validated native JSON resume anchor, saved together; both may
move backward. Use native Jazz conflict resolution. Remove measurement sets,
maximum transforms/accumulators, decimal-string codecs and application timestamp
winner selection. No integer/string history workaround, migration, backfill or
old-client compatibility is needed. See the [canonical position plan](../../apps/clipper/specs/001-jazz-clipper/data-model.md#single-saved-reading-position-owner-decision-2026-11-30).
Remove the four legacy history tables and Clipper migration/snapshot chain.

The working branch now implements single-position storage and removes the
reader’s separate maximum accumulator. Pending position drafts provide live
feedback until native observation confirms the save. The existing transaction
owner still saves progress and resume anchor together.

The existing reader/library actors continue to own observation, admission,
mutation, local settlement and shutdown. They start observing native state
directly, without initialization/import stages. Each selected write still uses
the existing transaction owner and access checks. Independent status, favorite
and Trash fields use Jazz's native conflict resolution. UI/domain contracts
receive the same state directly, without reconstructing causal heads.

## Completion ledger

R03 and R17 are implemented and qualified; R04's first Check/independent
transaction consumers are implemented. All other original review items remain
active work, including remaining financial ownership, repeated nested transfer
actors, shared native resources, canonical fields, filtering, package exports,
projections and measured indexing decisions. The previous broad implementation
and research remain available at commit `868994ec`; reuse only the portions
that remove repeated work, with fresh verification of the final implementation.

Record completed batches and their affected checks below. Earlier results apply
only to the already-qualified `cd06e4a3` tree until the new tree is verified.

## November 30 refactor batch

- R09/R12: native Clipper preferences, status/favorite/Trash, tag vocabulary and
  memberships, and one JSON resume anchor replace the legacy history tables and
  import stages. Reading progress is one native float, with native 0–1 policy
  bounds. The progress transform, codecs and maximum accumulator are removed.
- R07: the nonnegative numeric money formatter delegates to the existing exact
  bigint formatter. Both public APIs and validation remain; 20 runtime lines
  are removed, with currency/locale/precision boundary coverage.
- R14: one finite transfer execution child selects create/link/unlink/delete.
  The workspace parent retains admission, queue, scope invalidation, result
  delivery and drain. Shutdown is forwarded to the selected child; completion
  or failure returns to the existing parent outcome path. This removes 117 net
  runtime lines without changing the financial persistence implementations.

Fresh checks: Clipper web/extension types and lint, 1,000 unit/native tests,
34 component tests, 71 web browser scenarios and 12 production offline scenarios
pass. Finance types, all 1,863 unit/native tests (including 42 money cases and
66 focused transfer cases), and 12 transfer browser scenarios pass. Root
workspace guidance and injected dependency checks pass. Clipper’s 31 Worker
scenarios, 6 native handovers and 12 packaged-extension scenarios also pass;
Finance’s 69 native Worker-binding cases and test types pass. Clipper formatting
and generated-schema freshness pass, as does formatting for all changed Finance
files. Both Clipper production shell builds, the packaged extension build and
the Finance production browser-test build pass. No dependency upgrade, new SDK
patch or production cutover is part of this batch.

Remaining work stays active: R01 Dialog callbacks; remaining R04 financial
transaction ownership; R05 overview filters; R06 native file resources; R08
Clipper exports; remaining R10/R11 Finance contracts/enforcement; R15 editor
operation lifetimes; and R18 shared worker resources. R16 is completed by the
obsolete-tracking removal recorded below.
R02 projection caching is covered by the current Clipper tests; R13 adds no
speculative indexes. R03 legacy note-revision schema removal is included in the
native reset. Previously completed R17 and R04 Check/independent transaction
adoption remain in place. None of the remaining work is marked complete by the
qualification above.

## Bank mapping transaction owner — R04 batch

The existing DLF domain-transaction controller acquires and retains the native
transaction, commands preparation/staging, commits, waits for local durability,
and rolls back/drains. Finance reuses its existing lifecycle adapter. The bank
domain actor keeps transaction-local provider/destination reads, mapping and
account eligibility, create/remap selection and the staged account/link writes.
Its input remains the admitted bank request plus link identity; PREPARED reports
eligibility, STAGE authorizes the selected writes, and terminal output identifies
the link. CANCEL/SHUTDOWN retain pending reads and staging before the shared owner
can finish cleanup; shutdown takes precedence over cancellation. The bank adapter
maps shared outcomes to the existing succeeded/unchanged/cancelled/closed/failed
result and settlement contract. A thrown commit or lost local acknowledgement
remains unresolved even if later cleanup confirms rollback. Reuse the shared
owner's detached-receipt custody; add no observer framework or Local First API.

The integration exposed a shared-owner error precedence defect: failed cleanup
replaced the original unresolved-write error. Preserve that original error and
keep cleanup evidence in the existing rollback field, without a new API.

This bank batch is implemented: runtime +226/−389 (net
−163), tests/fixtures +157/−45. No Local First API or dependency was added.
Fresh qualification passes: DLF full verification (1,372 unit/model cases,
public/packed consumers, 60 native IndexedDB cases, types/lint/format and
Storybook); Finance 342 focused bank/persistence and all 1,869 unit/native cases,
all 20 bank browser scenarios, types and changed-file formatting; Clipper all
1,000 unit/native and 34 component cases, types and four native offline/unanswered
startup, convergence and late-rejection browser scenarios. Shared package builds,
injected dependency checks, workspace guidance and whitespace checks pass.

The preceding native Clipper/Finance cleanup was committed/pushed as `98f793fd`.
The bank batch was committed as `d1eb38fe`.

R16 investigation found that production `worker-financial-controls.ts` supplied
no transfer-tracking callback; the remaining callbacks were test fixtures. That
allowed removal of the obsolete metadata/identification path without adding a
shared observation hook, as qualified below.
This finding does not remove native write receipts, local waits, unknown-outcome
handling or staged unlink/delete recovery.

## Remove obsolete transfer tracking — R16

Production Finance supplies no transfer-tracking callback. Remove that optional
hook, its UI/entry relays, the unused transaction-ID field and the identification
actors/states. After an issued native write, transition directly to its existing
local wait. Keep the native receipt through settlement; cancellation/shutdown still
drain the local wait. Preserve unlink/delete ordering, partial completion and
recovery outcomes. No shared observer API, metadata workflow or replacement
callback is added. Existing actor types may reference their actual actor sources
directly instead of repeating inline type maps.

R16 is implemented: runtime/TypeScript +41/−410 (net −369),
tests/fixtures +87/−68. No replacement framework or dependency was introduced.
Tests leave unused SDK write IDs pending and still require local settlement.
Six added cancellation/shutdown cases prove create/link drain through the native
receipt and unlink stops at recoverable marker persistence without deleting early.
All existing transfer cases remain; only obsolete callback assertions were removed.

Fresh qualification passes: 199 focused transfer/editor/Worker cases, all 1,875
Finance unit/native tests, app and test types, 12 transfer browser scenarios,
69 native Worker-binding cases, and saved-transfer restoration after a complete
cold offline browser restart. The production browser-test build, changed-file
formatting, workspace guidance and whitespace checks pass. The transfer batch
is qualified for review. Remaining R04 transfer transaction ownership is
still active; R16 does not claim to complete that migration.

## Transfer creation and linking — R04 ownership

Replace the private create/link transaction lifecycles with the existing DLF
domain-transaction owner. Each admitted request binds its database and operation
identity for one finite child. Finance keeps validation/ID allocation, related
transaction-local reads, eligibility and selected writes. Its domain child reports
PREPARED, waits for STAGE and returns the affected IDs. DLF owns acquisition,
commit, local persistence, pre-commit rollback and detached native receipt custody.
Related reads must all settle before failure cleanup can release the transaction.

CANCEL, scope invalidation and SHUTDOWN drain outstanding reads/staging; shutdown
takes precedence. Before issue they prevent commit and await rollback. After
issue, keep waiting for local persistence and retain the successful transfer
result if it succeeds. Preserve transfers' existing no-rollback-after-issue rule
with an optional shared lifecycle policy; defaults for other consumers stay as
they are. Unknown/rejected writes and unconfirmed cleanup remain unresolved.
Remove the unused link failure-phase field, without adding shared phase metadata.
Keep unlink/delete ordering and recoverable partial-completion behavior intact.

Qualify existing transfer eligibility, stage/commit/read failures, interruption
races, native Worker bindings, browser create/link flows and cold offline restart;
run shared-owner coverage and consumer checks for the small lifecycle extension.

This create/link batch is implemented and qualified: runtime +556/−694 (net
−138), tests/fixtures +97/−4. The existing lifecycle adapter accepts the minimal
native transaction contract, and both operations reuse the same related-read
drain and error selection helpers. No observer, write-ID bridge, dependency or
SDK patch was added. Unlink/delete implementation remains unchanged.

Fresh qualification passes: DLF full verification (1,375 unit/model cases,
60 native IndexedDB cases, public/packed consumers, types/lint/format and
Storybook); Finance all 1,883 unit/native cases, 69 native Worker-binding cases,
app/test types, 12 transfer browser scenarios and saved-transfer recovery after
a complete cold offline browser restart; Clipper all 1,000 unit/native and
34 component cases, web/extension types and four native offline/unanswered
startup, convergence and late-rejection browser scenarios. Production browser-test
build, changed-file formatting, workspace guidance, injected dependency and
whitespace checks pass. Latest main remains `455b1ca4` and is included in this
branch. The preceding bank and obsolete-tracking commits are pushed through
`2d961412`; this create/link batch is qualified for review.

Remaining R04 consumers include workspace-integrity repair, sample-data creation
and bank-log retention. Their existing financial eligibility, access and recovery
rules remain in force; this batch does not claim those migrations are complete.
