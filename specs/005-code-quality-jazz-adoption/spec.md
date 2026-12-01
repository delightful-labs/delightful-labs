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

Completed batches and their qualification are recorded below. R04's recorded
consumer inventory is resolved by shared transaction-owner adoption and the
approved domain-specific bank-log retention owner with native confirmation
timeout. This does not claim that every Finance transaction uses the shared owner.
R15/R18 complete the recorded review inventory below. The
previous broad implementation and research remain available at commit `868994ec`;
reuse only the portions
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

R10/R11 and R15/R18 are completed below. R16 is completed by the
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

The remaining recorded R04 consumer at this stage was bank-log retention; its
approved disposition is recorded below. Sample-data creation and workspace-integrity
repair are completed by the batches below. Existing access and recovery rules
remain in force.

## Remaining transaction-owner investigation and sample creation — R04

Create/link ownership is committed as `d6733b9e`. Workspace-integrity repair previously had
different cleanup choices for a thrown commit and a failed local wait. The owner
has now approved aligning both with transfers: retain uncertain issued writes
without rollback after commit or local-persistence failure. Log retention carries authority-snapshot
matching and read deadlines, so retain those domain stages when replacing its
transaction owner. Its settlement deadline may finish while a native receipt is
still pending; the replacement must preserve that bounded result and retain the
issued receipt through existing custody, without treating timeout as rollback.

Sample creation can use the existing explicit-transaction owner directly: local
data check → authority snapshot → owner/category eligibility → plan preparation →
one serializable transaction → local recheck/eligibility → selected inserts →
authority confirmation or rollback. The sample parent keeps preflight admission,
plan preparation, cancellation/shutdown precedence and public counts/results. Its
finite transaction child binds the admitted database and plan; related recheck
reads drain together, and interrupted staging prevents commit. An issued commit
still drains through the authority receipt and reports confirmed settlement on
success, including interrupted results. Preserve current conservative unknown
failure classification and cleanup. Retain uncertain native receipts against the
original database lifetime. Add no shared-library API or new coordinator.

Qualify sample-generation and native concurrent-insert tests, cancellation/read/
stage/commit/authority/rollback failures, feature-flag browser flows and broader
Finance checks. Shared-package behavior is unchanged by this consumer migration.

Sample creation is implemented and qualified: runtime +139/−275 (net −136),
tests/fixtures +60/−15. The existing explicit-transaction owner is invoked directly;
no additional domain coordinator or shared-library API was needed. The Finance
receipt-retention leaf is shared against the original database rather than an
ephemeral transaction adapter. Native serializable isolation, one 123-row atomic
insert, authoritative confirmation, owner/emptiness/category rechecks and public
results remain covered, including competing native seed attempts.

Fresh qualification passes: 145 focused sample/persistence/transfer cases, all
1,887 Finance unit/native cases, app/test types, 69 native Worker-binding cases,
three sample-data/developer-menu flag browser scenarios, all 12 production transfer
browser scenarios and saved-transfer recovery after a complete cold offline
browser restart. Production browser-test build, changed-file formatting, workspace
guidance, injected dependencies and whitespace checks pass. Latest main remains
`455b1ca4` and is included. This sample batch is qualified for review.

## Workspace-integrity transaction ownership — R04

Reuse the existing explicit-transaction owner for one admitted user/workspace/
database/expected-plan binding. It owns acquisition → related local snapshot →
assessment → selected profile-link update → commit/local wait, pre-commit rollback
and detached custody. Evaluate the existing effect-free integrity assessment chart
with XState's public `initialTransition`; preserve its complete/partial/unavailable/
conflict decisions and verify the expected membership/profile pair before staging.
Translate terminal assessment reason codes back into the existing public result;
add no duplicate eligibility rules or shared-library API.

CANCEL/SHUTDOWN wait for outstanding reads/staging, prevent an unissued commit and
drain cleanup. Shutdown keeps precedence. An issued commit still drains the local
receipt; interrupted output retains actual settlement. The owner approved keeping
both commit exceptions and local-wait failures unresolved without rollback or
replay. Unconfirmed pre-commit cleanup also remains unresolved. Use the existing
database-lifetime receipt custody. The Finance adapter keeps only admission input,
interruption forwarding and public result mapping.

Qualify every terminal assessment mapping, the unchanged expected-plan/access
checks, synchronous/asynchronous read failures with sibling reads pending,
staging/commit/local-wait failures and cancellation/shutdown races. Run native
workspace/Worker and production workspace browser regressions, types, formatting
and cold offline restoration for the affected Finance runtime.

Workspace repair is implemented and qualified: its controller shrank from 540 to
184 lines, runtime +131/−487 (net −356), tests/fixtures +66/−6. The unchanged
canonical assessment chart is evaluated through the installed XState public pure
API. No new observer, coordinator, shared-library API, dependency or SDK patch
was needed. The approved no-rollback rule applies to issued commit/local-wait
failures, while pre-commit rollback, access/plan checks and interruption precedence
remain covered. This repair batch and the sample batch are qualified for review;
together they remove 492 net runtime lines (+270/−762).

Fresh qualification passes: 241 focused workspace/persistence/sample cases, all
1,893 Finance unit/native cases, app/test types, 69 native Worker-binding cases,
21 production workspace browser scenarios and three production cold-offline,
unanswered-connection and later-server-rejection scenarios. Both production test
builds, changed-file formatting, workspace guidance, injected dependency and
whitespace checks pass. Latest main remains `455b1ca4` and is included.

## Dialog callback composition — R01

Compose caller click/touch callbacks before DUI's fallback backdrop handler,
exactly once per native event. Synchronous `preventDefault()` suppresses the
fallback. Content and padding are inside the dialog; an outside fallback request
uses native `requestClose()` or a cancelable `cancel` event, so `oncancel` can
prevent dismissal. Native `closedby` implementations keep ownership of their
pointer dismissal and event ordering; callers guard close requests with
`oncancel` across both paths. Preserve existing focus return, immediate reopening,
controlled `open`, before-toggle, toggle and close handling.

Use a query-gated showcase fixture with existing example labels and non-announcing
test outputs; change no product copy or catalog. Qualify callback counts/order,
click/touch prevention, cancellation, content/padding, closedby opt-in, native and
fallback paths, existing Dialog behavior, types, unit/browser and package checks.

R01 qualification also exposed a pre-existing ESLint `no-undef` false positive
for Button's DOM `FocusOptions` type. Follow typescript-eslint's guidance: the
component type checker owns script names/types; keep JavaScript-file `no-undef`
enabled. No Button implementation or dependency change is needed.

R01 is implemented and qualified. Dialog itself is +29/−7 (net +22); the
query-gated showcase fixture loader adds nine lines and the lint configuration
adds two. Tests/fixtures add 217 lines. This is a callback-correctness fix, rather
than a code-removal batch. No application labels, catalogs, library exports,
dependencies or SDK patches changed.

Fresh qualification passes: DUI types, full lint/format, 131 unit cases,
34 native application browser cases and 12 Drawer/dialog-trigger Storybook
browser cases, production build/package/publint; DLF full verification with
1,375 unit/model and 60 native IndexedDB cases, public/packed consumers,
types/lint/format and Storybook. The seven new Dialog cases cover native APIs
and emulated absence of `closedBy`/`requestClose`, without claiming legacy-engine
certification. Finance types and three production image-editing/permission browser
scenarios pass; Clipper web/extension types and three account/recovery, mobile
drawer and Add Link modal browser scenarios pass. Shared builds, injected
dependency/workspace-guidance and whitespace checks pass.

## Bank-log retention ownership decision

The installed Jazz 2.0.0-beta.1 public write handle supports `timeoutMs` and a
typed `WriteWaitTimeoutError`; a timeout ends waiting without canceling the write.
Its public one-shot query options expose read tier/first-load waiting, without
a query deadline or cancellation signal. Retention's per-read deadlines,
authority/local identity matching and final access recheck therefore do not map
directly to the current shared transaction owner's contract. A full migration
would need additional shared controls; it is not marked implemented.

The owner approved retaining this domain-specific Finance owner and replacing
the confirmation timer with Jazz's native write-wait timeout. Keep the existing
authority/local coverage checks, final access recheck, cancellation drain,
pre-commit read deadlines and rollback semantics. The prior sample/repair and
transfer-owner changes are committed and pushed through `177586a9` on PR #57;
R01 is pushed as `fa66d24f`.

In the existing settling state, invoke the serializable handle's
`wait({ timeoutMs: deadlineMs })`; remove its duplicate state timer. Native
`WriteWaitTimeoutError` yields deferred/unresolved with zero claimed deletions;
other wait failures remain failed/unresolved. Neither result rolls back or
replays the issued commit. Retain the acquired transaction/write against the
original database lifetime using the existing Finance custody leaf. Cancellation
still preserves actual confirmation or unresolved settlement in the public result.
Remove the now-single-use transaction-leaf actor factory instead of introducing
new shared controls. This is an approved domain-specific R04 disposition, not a
claim that retention migrated to the generic transaction owner.

Qualify timeout classification/options, ordinary rejection, late confirmation,
scope replacement and shutdown, native queued-write acceptance after timeout,
the 100-completed-attempt retention boundary and existing Finance regressions.

This batch is implemented and qualified: runtime +26/−43 (net −17),
tests/fixtures +147/−10. The native SDK test pauses authority replies, observes
the typed timeout, then confirms acceptance through the same write receipt after
replies resume. No second application confirmation deadline remains. The
retention-specific transaction owner, read deadlines and financial checks remain;
no shared API, dependency or SDK patch was added.

Fresh qualification passes: 23 focused retention/native cases, all 1,896 Finance
unit/native cases, app/test types, 69 native Worker-binding cases, all 20 bank
browser scenarios and bank-history recovery after a full browser restart with an
unanswered authority and then offline. Production test builds, changed-TypeScript
formatting, workspace guidance, injected dependency and whitespace checks pass.
Fetched main remains `455b1ca4` and is included in the branch. R04's recorded
consumer inventory is resolved with this approved domain-specific disposition;
the remaining review items listed above stay active.

## Overview filter ownership — R05

The existing Finance Worker owns accepted overview filters and page reset. An
explicit scoped initialization applies only while filters are unset and preserves
the requested page; explicit user patches merge against current filters and reset
pagination only for actual changes. Public view data supplies those filters to a
controlled overview component. Remove prop-copy and publication effects, local
filter copies and default-preference writes; add no actor or lifecycle framework.

The route reads tab preferences once for each ready session/workspace activation
that needs initialization. Remounts and view updates cannot overwrite accepted
filters. User callbacks retain their mounted scope; the client checks session,
selection revision and activation before posting or saving, and the Worker checks
them again before consuming. Only explicit edits of persisted fields update tab
preferences; merge against current storage so rapid patches survive view latency.
Search remains in the current workspace's Worker across ordinary navigation but
is never stored; reload, workspace or identity replacement clears it. Retain the
existing stored shape and date semantics.
One local-calendar range helper serves defaults, presets and preset detection.

Qualify stored/default initialization without writes, remounts, user patch bursts,
session/workspace/activation replacement, unchanged-filter pagination, requested
page initialization and actual filter page reset. Cover local-calendar boundaries,
native controls, custom date editing, preference restoration, search and existing
Worker/browser regressions. This batch does not alter financial persistence,
catalogs, dependencies or shared-library APIs.

R05 is implemented and qualified. Runtime +170/−125 (net +45), including a
33-line reduction in the overview component; tests/fixtures +264/−1. The added
runtime handles explicit initialization, partial commands and scoped admission
through existing owners. Native Zod parsing replaces the stored preference's
handwritten shape checks. No new machine, generic host or dependency was needed.

Fresh qualification passes: 150 focused filter/presentation/Worker actor cases,
all 1,908 Finance unit/native cases, 69 native Worker-binding cases, app/test types,
changed-file formatting and 34 production browser scenarios covering overview,
workspace and pagination flows. The five overview browser scenarios also pass
with the final search-lifetime assertions: one initialization, one command per
user edit, no writes during initialization/remount/search, requested-page
preservation, actual edit page reset and search clearing after reload. The
production test build, workspace guidance, injected dependencies and whitespace
checks pass. Latest fetched main `455b1ca4` remains included. Other review items
remain active.

## Native file and preview resources — R06

Use two internal DUI helpers for repeated native file-list synchronization/reset
and Blob URL acquisition/disposal. A Svelte attachment owns the mounted input's
native resources; it synchronizes public files without synthetic input/change
events and observes the input's actual associated form at reset dispatch and
delivery. Deliver accepted reset after dispatch/default action with a zero-delay
task, preserving canceled resets and callbacks. Teardown removes its listener and
cancels outstanding tasks. Single-file replacement, multiple-file accumulation,
disabled behavior, focus and callback contracts stay with existing components.
One effect-owned preview helper revokes only URLs it creates on replacement or
unmount; supplied external preview/download URLs remain caller-owned. Add no
actor, global registry, generic input framework or public package API.

Investigated native `bind:files` before retaining custom code, using the installed
Svelte 5.57.2 and a disposable Chromium/Vite fixture with no application adapters.
After trusted canceled and accepted reset-button clicks, native `input.files`
was empty while the bound value still exposed the selected file. The fixture
reported no page errors. The installed reset adapter schedules a microtask from
document capture; that does not establish post-dispatch delivery. Do not replace
the existing contracts with this behavior or patch Svelte. Recheck on upgrades.
See [Svelte file bindings](https://svelte.dev/docs/svelte/bind#input-bind:files)
and [effect cleanup](https://svelte.dev/docs/svelte/$effect).

Qualify real chooser selection/accumulation, callbacks, parent updates, native
FormData, canceled/accepted reset, dynamic form association, teardown with reset
pending, preview replacement/error/revocation and external URL ownership. Run DUI
native/browser/package checks and affected shared-library/application consumers.

R06 is implemented and qualified: runtime +76/−78 (net −2), ESLint tooling
+10/−3 (net +7), tests/fixtures +146/−4. The two internal helpers replace the
duplicated effects without adding public exports. The lint change uses the
existing TypeScript parser for `.svelte.ts` rune modules; component/module type
checking owns names while JavaScript-file `no-undef` remains enabled. The touched
picker replaces its handwritten plus path with the existing premade add icon.

Fresh qualification passes: DUI types, full lint/format, 131 unit cases,
19 image/file-resource Storybook browser scenarios, all 34 application browser
scenarios, production build, package/publint and test Storybook build. Local First
full verification passes: 1,375 unit/model cases, 60 native IndexedDB cases,
public/packed consumers, types/lint/format, package and Storybook build; both
packed avatar-selection browser cases pass. Finance's nine production avatar/
attachment scenarios pass, including offline use, another-device recovery,
replacement, preview/crop, validation and same-file reattachment. Finance app/test,
Clipper web/extension and website types pass. Shared builds, injected dependency,
workspace guidance and whitespace checks pass. Latest fetched main `455b1ca4`
is included; no dependency, SDK patch or catalog changed.

Finance qualification exposed the previously recorded attachment-policy test
race: a local-first cached read was asserted as authoritative denial after local
unlink acknowledgement. Its fixture now reads Remote tier and the test polls
for the same required null result before reattaching the same file and verifying
the original bytes remotely. No production permission or persistence behavior,
expected denial or byte-retention assertion was weakened.

## Clipper web/extension export boundary — R08

Use the existing private `@delightful-clipper/web` workspace package as the
producer of 21 explicit source exports actually used by extension production
code. Add its first-party workspace dependency to the extension and replace
private `web/src` production imports with those supported subpaths. Keep one
domain/schema/localization/runtime implementation in place; do not create a new
package, copy modules or change actor lifetimes. A one-line identity-scope entry
exports the existing selector without exposing the host machine's other exports.
Test helpers remain private and are not reasons to expand the public surface.

These are bundler-facing TypeScript/Svelte source exports for the existing Vite
consumers, with a Svelte condition for the component entry. There are no wildcard
exports. Pack only the library source, excluding server handlers, routes, test
fixtures/support and deployment/environment artifacts. Keep existing DLF native
Worker asset integration and coherent SDK identities. Remove the unused extension
SvelteKit environment shim/aliases rather than maintaining fake framework modules.
No external dependency, public release or new shared workflow is part of this work.

Qualify every export and private-path refusal from a packed artifact in an
isolated consumer; build its browser/Svelte/native-worker graph without source
fallback or server modules, and execute canonical capture/URL/localization checks.
Run strict web/extension checks, both builds, unit/component tests and existing
web/Worker/packaged-extension scenarios. Preserve local web first use, explicit
extension sign-in, capture continuation, account namespaces and shutdown behavior.

R08 is implemented and qualified: runtime +49/−51 (net −2), including import
substitutions in 17 production files, one selector re-export and removal of the
unused environment shim. Export/dependency/verify manifests are +34/−3; extension
build/type configuration is +1/−5, package exclusions add five lines, and the
packed-consumer verification tool adds 143 lines. The lockfile's +15/−12 adds the
workspace link and rehashes injected DLF peer contexts; each consumer's snapshot
dependency contents and every external version are unchanged. No new package,
third-party dependency, copied implementation or workflow was added. See the
[supported export guide](../../apps/clipper/docs/shared-exports.md).

Fresh qualification passes: strict tooling/web/extension/service-worker types,
vendor integrity, full lint/format, all 21 packed exports/private-path refusal/
browser-Worker graph/canonical contract checks, 1,000 unit/native and 34 component
cases, both production builds, all 71 web browser scenarios, 31 native Worker
scenarios, six native handovers and a fresh full 12-case packaged Chrome extension
campaign. Workspace guidance, injected identities and whitespace checks pass.
Latest main was fetched again as `455b1ca4` and is included.

The initial extension campaign passed 11/12 and timed out waiting for the first
toolbar bar in the successive-tabs case. Captured page actor evidence ended after
successful account confirmation; it does not establish a root cause. The existing
macOS native-startup investigation records a similar symptom. An isolated run
with Chromium process logging passed (one case, no V8 fatal captured), then the
fresh uninstrumented full campaign passed 12/12. No product fix, deadline change,
weakened assertion or gesture/write replay was introduced. This records passing
qualification and the unexplained initial failure, not a claim to fix native
browser intermittency.

## Finance canonical contracts and enforcement — R10/R11

Use the existing generated `RowOf` declarations for stored/query rows. Keep
runtime Worker/HTTP parsers, textual form adapters and released backup allowlists;
Jazz does not generate those application contracts. Compose starter categories
and inline Check metadata from their canonical validators, share entity-name and
date-only predicates, and reuse existing enum contracts across native schemas,
Worker grants and backup rows. Add no schema-conversion framework.

On December 1 the owner approved applying ordinary name rules to restored target
rows: trim surrounding whitespace and reject all-whitespace labels. Existing
stored rows, source archives and archived source-history bytes stay unchanged.
The alpha.59 fixtures' tag `  exact tag  ` must become `exact tag` only in the new
target; every other financial field, reference and attachment keeps its exact
comparison. Validate affected restore fields during planning, before target
allocation or staging. Invalid input must not produce a successful restore.

Named native write transforms apply existing category/tag/workspace/profile
name rules, workspace selectable currencies and avatar byte bounds. Nullable
profile clearing still works. Identity read transforms preserve legacy values;
stored column types, optionality and enum order remain unchanged. Keep the frozen
pre-auth fixture's original schema and bind only its historical transforms.

Client transforms are validation, not authority enforcement. Add native
nonnegative/safe-integer policy bounds to transaction insert/update and nullable
legacy transfer amounts, including restore inserts. Prove rejection with a
client deliberately bypassing the amount transform. Zod 4's existing `.int()`
already enforces safe integers; do not add a redundant maximum validator.

Fresh qualification passes: app/service-worker and test types; all 1,928
unit/native cases, including legacy pre-auth migration, historical padded/blank
name reads, rollback, raw-client amount insert/update denial and optional transfer
amount denial; all 69 native Worker-binding cases; and 64 affected browser cases.
Both released alpha.59 backup versions restore with the approved target label,
unchanged source payload and attachment bytes, and exact remaining graph fields.
Three production startup cases pass: cold reads/edits and another restart offline
or with an unanswered connection, reconciliation, and later authority rejection.
Production browser-test and ordinary startup builds pass. All 29 stored tables
retain identical normalized column types, optionality, enum order and relations;
the migration chain is unchanged. Generated-schema freshness, changed-file
formatting, six-context guidance and whitespace checks pass.

Runtime +279/−221 (net +58); tests/fixtures +441/−5 (net +436); generated
bindings/schema/policies +209/−159 (net +50). Most policy diff lines are unchanged
expressions indented within the new native range predicates. No dependency,
SDK patch, schema conversion framework or production cutover is added.

## Editor attachments and native Worker resources — R15/R18

Qualify these together. One Finance attachment child owns active/replacing/closing
around the existing mutation request, returning the actual result and current,
replaced or closed intent. Shutdown wins over replacement; no obsolete feedback,
second request or early financial release. The editor retains eligibility,
feedback, recovery interpretation and navigation.

The existing DLF browser-broker export also acquires the primary Worker, its two
broker channels, message/error/network listeners and native release. Both apps
use it. Existing app owners retain request admission, deadlines, detachment and
drain/close policy; only a genuine close receipt authorizes normal release.
Acquisition failures release uninitialized resources, and transport faults retain
the independent control path for late closure. No second host statechart or
generic application protocol is introduced.

Fresh checks pass: DLF full verification, packed consumers, 60 native IndexedDB
cases and the final 1,378-case unit/model suite; Finance types, 1,935 unit/native,
69 Worker, 12 editor/transfer browser and four cold/rejection cases; Clipper types,
lint, all 21 packed exports, 1,000 unit/native, 34 component, 31 Worker, six
handover, 71 web, 12 packaged-extension and 12 production-offline cases. Consumer
and production builds pass. Runtime +266/−268 (net −2). The first Finance browser
run exposed a stale test-only Worker-construction injection and was stopped;
its replacement now fails at build time if its capture boundary drifts. The
fresh rebuilt campaign passes without timeout or assertion changes.
