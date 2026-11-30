# Monorepo duplication, library practices, and Jazz schema adoption

**Created**: 2026-11-24  
**Review checkout branch**: `feat/clipper-indexeddb-account-store`

**Review baseline**: `origin/main` at `455b1ca4dec38b6413d191e8596117538ce958b4`  
**Status**: All scoped work and qualification complete; ready for combined owner review. See [the combined review](overnight-review.md).

The [investigation decisions](investigation.md) scope R09, R12, and R13 using
installed beta.1 contracts and disposable native probes. The owner clarified
that behavior may change when custom behavior has no good product reason.
Preserve useful guarantees, not incidental UUID tie-breaking or custom history.

The follow-up [actor duplication review](actor-duplication.md) expands R04 and
adds R14–R16 for repeated nested transfer execution and settlement lifecycles.
The [cross-app alignment review](cross-app-alignment.md) records existing
convergence and adds R17–R18 for remaining account-store and worker-host adoption.

## Problem and intended outcome

The monorepo uses Svelte 5, XState 6.0.0-beta.1, and Jazz
2.0.0-beta.1, including native schema definitions, relationships, generated
bindings, named transforms, validated JSON, text merging, and grow-only arrays.
Application code nevertheless retains duplicated lifecycle behavior, repeated
field contracts, legacy persistence paths, and avoidable projection work.

This specification consolidates both reviews requested by the owner: the general
duplication/library-practices review and the follow-up Jazz schema adoption review.
It records concrete fixes separately from candidates requiring behavioral or
performance evidence. The source review did not execute tests or establish
runtime performance measurements. Revalidate findings against the implementation
revision before changing code.

Success means one implementation for each reusable responsibility, supported
native library features where they meet the product contract, and explicit
evidence for any custom implementation retained. It does not require maximizing
the number of Jazz APIs used or replacing necessary domain validation.

## Scope and ownership

- DUI owns generic components and native interaction resources.
- Local First owns reusable transaction and lifecycle contracts.
- Finance owns money, financial policy, financial mutations, and report behavior.
- Clipper owns capture, annotations, reader behavior, and extension contracts.
- Preserve the separate shared-workspaces specification; coordinate overlapping
  extractions without editing its existing draft or inventing another owner.
- Preserve local-first startup, persisted identity, explicit extension sign-in,
  authorization, worker ownership, and the distinction between local durability
  and authority acceptance.
- Generated files and archived migration snapshots are not duplication targets.
- This document requests no dependency upgrade, SDK patch, product copy change,
  deployment, publication, data reset, or destructive history change. Follow the
  existing engineering review and testing requirements during implementation.

## Prioritized work inventory

Priority 1 is an initial implementation candidate. Priority 2 is subsequent
consolidation. Investigation items require a recorded decision before adoption;
they are not confirmed bugs or preselected migrations.

| ID  | Priority           | Work                                             | Completion condition                                                                                                     |
| --- | ------------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| R01 | 1                  | Compose Dialog event callbacks                   | Caller callbacks and native dismissal both work                                                                          |
| R02 | 1                  | Bound Clipper progress-driven projection work    | Progress changes avoid full-library recomputation                                                                        |
| R03 | 1                  | Retire obsolete note revision runtime            | One active note-content implementation; historical data accounted for                                                    |
| R04 | 2                  | Consolidate Finance transaction lifecycles       | Shared ownership implementation with financial behavior preserved                                                        |
| R05 | 2                  | Give overview filters one owner                  | Explicit initialization and user-command flow                                                                            |
| R06 | 2                  | Share native file-input behavior                 | Repeated synchronization/reset/URL behavior has a small DUI owner                                                        |
| R07 | 2                  | Share money-formatting internals                 | Both public formatters delegate to one exact implementation                                                              |
| R08 | 2                  | Publish Clipper web/extension boundaries         | Production extension code uses supported shared exports                                                                  |
| R09 | Scoped             | Simplify structured position storage             | Native JSON location; retain current progress transform; skip parent-array migrations for histories selected for removal |
| R10 | 2                  | Consolidate canonical field contracts            | Shared enums/validators; generated database types consumed                                                               |
| R11 | 2                  | Make invariant enforcement consistent            | Field invariants mapped to input, transform, and policy enforcement                                                      |
| R12 | Scoped             | Replace incidental causal conflict machinery     | Native preferences, organization, and tag memberships; documented changed conflict rules                                 |
| R13 | Deferred additions | Review schema indexes                            | No blanket indexes; focused workload benchmark before production changes                                                 |
| R14 | 2                  | Consolidate transfer mutation execution branches | One typed execution boundary for create/link/unlink/delete                                                               |
| R15 | 2                  | Share nested editor operation lifetimes          | Link/unlink/delete reuse active/replacing/closing coordination                                                           |
| R16 | 2                  | Share issued-transfer-write settlement           | One identify/track/local-wait actor; parent retains phase recovery                                                       |
| R17 | 1                  | Align Clipper account storage with Finance       | Both use DLF's IndexedDB owner; retire superseded Clipper storage RPC                                                    |
| R18 | 2                  | Share native worker-host lifetimes               | Common Worker/port/request/close lifecycle with typed app bindings                                                       |

## Requirements and acceptance criteria

### R01 — Preserve Dialog caller event handlers

Implemented in the overnight review tree; see [combined implementation and qualification](overnight-review.md).

**Evidence**: `packages/ui/src/lib/Components/Dialog.svelte` spreads attributes
before assigning internal `onclick` and `ontouchend` handlers. The public native
attribute type admits caller callbacks that those assignments overwrite.

Destructure and compose caller callbacks with the backdrop implementation.
Specify ordering and how `preventDefault()` affects dismissal. Preserve close,
toggle, before-toggle, focus restoration, and controlled `open` synchronization.

Acceptance:

- Caller click/touch callbacks execute once for the corresponding native event.
- Backdrop dismissal obeys `closedby` and the documented cancellation policy.
- Events originating inside dialog content do not incorrectly dismiss it.
- Native-support and fallback paths preserve reopening and focus behavior.

### R02 — Separate library membership from reader progress

The [implementation and measurement record](library-projections.md) records the
completed projection work, before/after evidence, remaining full-snapshot costs
and qualification.

**Evidence**: `apps/clipper/apps/web/src/lib/machines/capture/library.ts`,
`selectRows`, caches against progress as well as filter inputs. Progress changes
repeat filtering, ID-map construction, row copying, and readability projection.
`runtime/worker/views.ts` applies its visible limit after that work;
`runtime/worker/host-observation.ts` also maps tags over the full library.

Separate changes to membership/order/filter results from changes to an individual
document's progress. Decorate only the required render rows and update tag/binding
facts when their actual inputs change. Preserve search ordering, total counts,
pagination, accessibility, and immutable published values. Keep domain projection
in workers.

Acceptance:

- Progress-only updates do not refilter or copy every library row or rebuild the
  full tag map. Necessary one-time indexing is distinct from per-update work.
- Filters, search results, readable status, and visible progress remain current.
- Independent reader and library updates cannot publish stale bindings.
- Record representative small/large-library before/after measurements, including
  projection work and worker message volume. Do not claim a measured regression
  or a numeric budget until that evidence exists.

### R03 — Establish one active note-content implementation

The [consumer trace and implementation record](native-notes.md) records retirement
of the unused runtime, preservation of stored history, and qualification.

**Evidence**: `apps/clipper/apps/web/src/lib/backend/jazz/annotations.ts` uses
native mergeable `notes.text` with `editedFrom`. `backend/jazz/notes.ts` exposes
the older revision workflow, and `backend/jazz/records.ts` still constructs that
capability. `notes/schema.ts` also contains draft contracts used by annotations.

Trace production, extension, fixtures, backup, and historical-data consumers.
Remove unused runtime construction, legacy revision workflows, projection, and
tests tied solely to removed behavior once that trace confirms replacement.
Keep or relocate live draft/recovery contracts. Do not delete stored tables or
history simply because the runtime path is unused.

Acceptance:

- Active creation/edit/read flows use one canonical content model.
- No active caller writes revision content invisible to the native text reader.
- Existing draft recovery, concurrent edits, rejection handling, publication,
  and restart behavior remain correct.
- Record the disposition of existing `noteRevisions` data: retained compatibility,
  migration, or explicitly approved removal. A destructive disposition is not
  authorized by this draft.
- If a legacy reader must remain, isolate and document its compatibility scope.

### R04 — Share Finance transaction ownership

**Implementation**: the [transaction ownership record](transaction-ownership.md)
records the actor tree, narrow shared-contract extensions, native tests and
completed consumer qualification. Check and independent-transaction persistence now use
the shared owner. Bank mapping adoption is also
[implemented and qualified](bank-mapping-ownership.md). Transfer create/link now use
the same owner with R16 issued-write observation; unlink/delete retain their
explicit multi-write recovery. See [the combined implementation](overnight-review.md).

**Review-baseline evidence**: Finance's `machines/transactions/check-create-persistence.ts` and
`independent-transaction-persistence.ts` separately implement commit, settlement,
rejection classification, rollback, and interruption handling. Local First
already exposes a domain transaction workflow.

Compare both charts with `packages/local-first/src/lib/machines/workspaces/domain-transaction.ts`
and its public contracts. Prefer supported composition into the existing owner.
Where a contract gap exists, propose the smallest extension and document why it
is necessary. Keep financial eligibility and selected mutations in Finance.

Acceptance:

- Reusable acquisition/commit/drain/settlement/rollback behavior has one owner.
- Cancel, scope replacement, and shutdown preserve their existing precedence.
- Interruption during acquisition retains handles for cleanup; late completion
  cannot restart or acknowledge canceled work incorrectly.
- Rejection, rollback failure, and unknown settlement remain distinguishable;
  uncertain writes are not blindly retried.
- Model the final actor tree before implementation and verify native transaction
  behavior as well as parent/child protocol behavior.

### R05 — Make overview filter commands explicit

Implemented in the overnight review tree; see [combined implementation and qualification](overnight-review.md).

**Evidence**: `apps/finance/src/lib/components/reports/ExpenseOverview.svelte`
copies filter props into local state in one effect, then publishes that state in
another. `routes/+page.svelte` persists and forwards those publications.
`components/filters/TransactionListFilters.svelte` already provides a controlled
input-callback pattern. Date-preset calculations are repeated.

Choose one filter owner, initialize scoped preferences explicitly, and publish
user changes through callbacks or the owning workflow. Share the date-preset
calculation. Do not replace required initialization with an assumption that a
render effect will run in the desired order.

Acceptance:

- Stored preferences initialize the intended workspace once without an
  intermediate write of default values.
- User edits and presets send one intended update and preserve pagination rules.
- Workspace/session changes cannot apply stale preferences to another scope.
- Remounting, initialization, and incoming observations do not create redundant
  persistence/worker command cycles. Date-only behavior remains unchanged.

### R06 — Reuse DUI file-input native integration

Implemented in the overnight review tree; see [combined implementation and qualification](overnight-review.md).

**Evidence**: `packages/ui/src/lib/Components/Inputs/AvatarFilePicker.svelte` and
`InputImage.svelte` repeat `DataTransfer` synchronization and canceled-reset
handling. `InputImage.svelte` and `AvatarImageTile.svelte` repeat object-URL
acquisition/disposal.

Use small component-owned helpers or attachments for genuinely common native
behavior. Preserve single/multiple-file distinctions and component presentation;
avoid a general-purpose input framework.

Acceptance:

- File replacement and clearing synchronize native files and public values.
- Reset follows the correct associated form and respects canceled resets.
- Object URLs are revoked on replacement/unmount after their usage ends.
- Disabled behavior, focus, preview failures, and change/input callbacks retain
  their existing observable contracts.

### R07 — Consolidate exact money formatting

Implemented in the overnight review tree; see [combined implementation and qualification](overnight-review.md).

**Evidence**: `apps/finance/src/lib/domain/money.ts`, `formatMoney` and
`formatSignedMoney`, repeat precision lookup, whole/fraction decomposition,
localized digit formatting, currency substitution, and part assembly.

Keep both public contracts and delegate to one exact bigint-capable formatter.
Keep parsing and validation separate from presentation. Consider formatter reuse
only with complete locale/currency/options keys and demonstrated benefit.

Acceptance:

- Nonnegative safe-integer inputs preserve existing validation.
- Signed totals, including negative subunit amounts, remain exact.
- Large bigint totals, zero-/two-/three-decimal currencies, localized digits,
  grouping, sign placement, and existing currency overrides retain behavior.
- Locale changes remain reactive and no financial amount is rounded through an
  unsafe floating-point conversion.

### R08 — Define Clipper shared exports for the extension

Implemented in the overnight review tree; see [combined implementation and qualification](overnight-review.md).

**Evidence**: `apps/clipper/apps/extension/src/SignIn.svelte`, `protocol.ts`,
`account-worker.ts`, and other production modules import private `web/src` files.

Create a Clipper-owned supported export boundary for shared domain contracts,
schemas, localization integration, and runtime entry points actually needed by
both applications. Use a shared package or another explicit supported export
structure chosen during design. Keep generic lifecycle primitives in Local First.

Acceptance:

- Production extension code has no private relative import into `web/src`.
- Shared domain types and validators have one implementation.
- Web-only SvelteKit environment or server dependencies do not leak into the
  extension bundle; generated Jazz bindings retain coherent SDK identities.
- Extension explicit sign-in and capture continuation work, while web startup
  remains usable without signup. Verify both builds and shared packed exports.

### R09 — Prefer native structured storage over JSON text

**Investigation decision**: see [R09 inventory](investigation.md#r09--structured-field-inventory-and-disposition).
Do not migrate parent arrays in isolation: R03/R12 remove their active consumers.
Native numeric and JSON array element support was exercised successfully, but
the supported generator rejects in-place type conversions. Defer a standalone
numeric-progress migration: the current native merge and named transform are
appropriate and removing the tiny codec does not justify a separate cutover.
Prefer a nullable validated JSON resume location, with its native conflict
behavior and additive migration/backfill recorded. Existing validated JSON
columns and third-party auth serialization are retained.

**Evidence**: Clipper's `backend/jazz/schema.ts` stores operation `parents` as
strings. `backend/jazz/organization.ts`, `reader.ts`, and `notes.ts` stringify
arrays; `capture/causal.ts` parses and validates them again.

After R03 removes obsolete paths, inventory remaining encoded structured fields.
For each, compare `s.array(s.uuid())` and validated `s.json(...)` against current
bounds, ordering, uniqueness, nullability, permissions, and merge behavior.
Select native storage only when it preserves the required representation and
semantics. A native array does not itself implement the causal-head algorithm.

Acceptance:

- Record a native-adoption or justified-retention decision for each field.
- Adopted fields remove redundant stringify/parse adapters and use inferred or
  generated types at the database boundary.
- Existing records, backups, old-client coexistence requirements, and offline
  queued writes have an explicit compatibility/migration plan.
- Bounds and authorization remain enforced at their required boundaries; do not
  assume moving to an array preserves every custom validation automatically.

### R10 — Share field definitions and use generated database types

Implemented in the overnight review tree; see [canonical contract/enforcement map](canonical-contracts.md).

**Evidence**: Finance's `schema/accounts.ts`, `schema/categories.ts`,
`schema/transactions.ts`, and `schema/identity.ts` overlap with Zod definitions
under `validation/`. Some reuse enum constants; others repeat literal lists.
Clipper has persisted shapes plus expanded document/article DTO schemas.

Inventory each overlapping declaration as stored row, insert/update, command,
form, transport projection, or backup format. Consume generated Jazz row/insert
types where they represent the actual database contract. Define enum values and
scalar validators once and compose Zod schemas with `pick`, `omit`, `extend`, and
`shape` references where appropriate.

Acceptance:

- Shared enums and scalar constraints have one canonical definition.
- Database-only contracts use generated types rather than handwritten mirrors.
- Forms still validate textual input and domain conversions; worker, HTTP, and
  backup boundaries retain runtime validation.
- Expanded relations and discriminated DTOs remain explicit where they differ
  from stored rows. Do not assume Jazz generates equivalent Zod form validators.
- Regenerate committed Jazz artifacts and verify freshness after schema changes.

### R11 — Map and consistently enforce invariants

Implemented in the overnight review tree; see [canonical contract/enforcement map](canonical-contracts.md).

**Evidence**: Finance account names use a named transform backed by a canonical
Zod validator in `jazz.computed.ts`. Category names use plain `s.string()` while
their form schema trims and requires nonempty text. Currency/date/amount fields
also span validators, transforms, domain rules, and permissions.

For each applicable invariant, record its canonical predicate, required callers,
and enforcement layers. Reuse the predicate through supported transforms when
every application write should apply the same conversion/validation. Reuse the
existing account-transform pattern rather than a parallel validator registry.
Determine whether existing data requires normalization before tightening writes.

Acceptance:

- UI, worker, import, and alternate supported write paths apply the intended
  application invariant consistently.
- Transform failure cannot result in a success acknowledgement or partial commit.
- Security/integrity requirements needing server enforcement remain in supported
  policies or authoritative server operations. Client transforms alone are not
  sufficient enforcement against arbitrary clients.
- Related-row eligibility and financial rules remain explicit; schema
  relationships do not prove reference existence, access, or domain validity.

### R12 — Qualify native replacements for causal operation systems

The reader-preference batch is implemented and qualified with scoped R10/R11 contracts;
see [native preference implementation and qualification](native-preferences.md).
The organization batch is also implemented and qualified; see
[native organization and query-composition qualification](native-organization.md).
The [native tag implementation and qualification](native-tags.md) is complete.
The [native JSON resume implementation and qualification](native-resume.md) is
also complete. These finish the selected R12 model replacements; existing native
maximum progress and text merging remain in place.

**Investigation decision**: see [replacement scope](investigation.md#r12--replace-custom-mechanisms-where-their-policy-is-incidental).
Replace custom preference and organization histories with native typed fields,
and tag assignment history with native vocabulary/membership rows. Preserve
independent edits, removal, persistent vocabulary, recoverable drafts, and
monotonic reading progress. Adopt native same-field conflicts instead of keeping
UUID ordering and earliest-operation spelling rules without product benefit.
Use independent reading status and Trash fields to avoid coupled restore state.
Native progress/text merge stays; the surrounding domain workflows still own
admission, persistence, errors, and drains.

**Evidence**: Clipper retains reader-setting, tag, and organization operation
tables, causal parents, custom head selection, and materialized projection.
The current schema also uses native text merging and grow-only arrays elsewhere.

For each active system, write down concurrent-edit, conflict, undo/restore,
offline, and history requirements. Compare those requirements with native
column merge strategies and Jazz history using the exact installed SDK. Native
resolution need not reproduce the old causal rule when that difference has no
useful product purpose; document the change and its consequences. Do not assume
an append-only/grow-only structure supports removal/reset semantics.

Acceptance:

- Each system has an evidence-backed replace/retain/defer decision.
- Adopted replacements delete superseded active algorithms and protocols.
- Qualification covers concurrent offline edits, reconnect order, multiple
  devices, restart, undo/restore, denied writes, and old-client compatibility.
- Retained custom logic has a concrete product requirement and a narrow owner.
- Any native limitation records the SDK version and minimal reproduction before
  proposing new infrastructure or a dependency patch.

### R13 — Align native indexes with measured queries

**Investigation decision**: see [query inventory and measurements](investigation.md#r13--queryindex-scope-and-result).
The [final workload benchmark](index-workloads.md) is complete with production
indexes retained: it records native read gains, storage/write costs, full-policy
checks and the remaining qualification required for any future index addition.
No production index addition was justified by the initial and replayed 5,000-row
native samples. The apps do not declare explicit indexes, but that does not
establish absence of default/relationship indexes. The focused benchmark now covers
actual Finance bounded-history/import and final Clipper query workloads;
reduce legacy histories and full projection work before indexing them.

**Evidence**: The reviewed Finance and Clipper schema definitions contain no
explicit `indexOnly` or `compositeIndex` declarations. This observation does not
prove missing indexes or a query performance defect.

Inventory actual query predicates, ordering, pagination, and dataset sizes.
Inspect beta.1's default and relationship indexing behavior, then measure candidate
composite indexes. Use native query/index facilities before introducing custom
caches or application scans for the same responsibility.

Acceptance:

- Record representative query workloads and before/after measurements.
- Add only justified indexes, with required migrations and generated artifacts.
- Queries preserve local-first behavior, access filtering, ordering, and page
  boundaries across live updates.
- Do not claim indexed queries remove work from a projection that still loads
  and scans all rows; coordinate with R02.

### R14 — Consolidate transfer mutation execution branches

Implementation is complete in the overnight review tree; final browser/shared
consumer qualification is tracked in [the combined review](overnight-review.md).

Follow [A2 in the actor review](actor-duplication.md#a2--r14--four-transfer-mutation-execution-branches).
Create one Finance-owned typed invocation boundary for the repeated create/link/
unlink/delete execution scaffolding. Keep admission, queue policy, scope drains,
and financial operations with their existing owners. Prefer the existing Local
First operation-custody primitive where its contract fits.

Acceptance: retain exact request/result correlation, all four typed domain
outcomes, queued and current cancellation, stale-scope rejection, child failures,
and unresolved-drain handling without duplicate result delivery.

### R15 — Share nested transaction-editor operation lifetimes

Implementation is complete in the overnight review tree; final browser/shared
consumer qualification is tracked in [the combined review](overnight-review.md).

Follow [A3 in the actor review](actor-duplication.md#a3--r15--nested-transfer-lifecycles-inside-transaction-editing).
Extract the repeated active/replacing/closing execution lifecycle for link,
unlink, and deletion. Return typed operation results and interruption intent;
parents retain eligibility, confirmation, feedback selection, and navigation.
Coordinate with R14 without duplicating native financial ownership.

Acceptance: shutdown supersedes replacement, old A results cannot affect a new
A activation after A → B → A, failed children cannot strand a drain, and detached
operations do not publish obsolete feedback or lose their settlement evidence.

### R16 — Share issued-transfer-write identification and settlement

Implementation is complete in the overnight review tree; final browser/shared
consumer qualification is tracked in [the combined review](overnight-review.md).

Follow [A4 in the actor review](actor-duplication.md#a4--r16--issued-write-identification-tracking-and-local-settlement).
Extract the repeated identify/track/local-wait sequence around exact issued
transfer write handles. Keep phase selection, interruption between destructive
stages, final mutation, and recovery mapping in the parent domain chart.

Acceptance: identification/tracking failures do not discard issued custody or
skip required settlement observation. Preserve the earlier successful phase when
a later phase fails; never repeat an issued write to retry receipt handling or
claim remote acceptance from local persistence. Reassess full marker-clear actor
extraction after this smaller boundary is established rather than mandating both.

### R17 — Adopt the shared account-store owner in Clipper

Implemented on 2026-11-24; see [implementation and qualification](implementation.md).

Follow [the account-store alignment decision](cross-app-alignment.md#priority-1--r17--converge-account-store-ownership)
and the existing Finance spec 013 worker-foundation/backlog ownership. Reuse
DLF's IndexedDB implementation already consumed by Finance; do not extract the
legacy Clipper Window-storage/lock pipeline into another shared implementation.

Acceptance: app/deployment/origin namespaces remain correct; web and extension
retain their identity and sign-in contracts; SDK session closure precedes store
closure; native IDB completion/abort/restart behavior is qualified. The
[implementation decision](implementation.md#cutover-policy) follows Finance's
existing no-migration policy: retain legacy data untouched, require recovery or
sign-in once for legacy accounts, and add no import/fallback/dual writes. Remove
obsolete RPC/lock/custody consumers only after tracing all references.

### R18 — Share native worker-host lifetime and request plumbing

Implemented in the overnight review tree; see [combined implementation and qualification](overnight-review.md).

Follow [the host alignment decision](cross-app-alignment.md#priority-2--r18--align-native-worker-host-lifetimes).
After R17, inventory the remaining duplicated Worker, MessagePort, listener,
request correlation, fault, and close ownership. Prefer existing DLF contracts
and share only proven common lifetime behavior, with app-specific typed bindings.

Acceptance: both apps consume the same extracted implementation; app-specific
domain commands/resources remain local; partial acquisition, detach, crash,
late close, scope replacement, private replies, and disposal failure preserve
their actual outcomes. Posted effects with unknown results are never blindly
replayed. A timeout/stop does not acknowledge native closure. No universal app
command schema, SDK facade, or additional session/workspace supervisor is added.

## Implementation sequence

The initial inventory's priority numbers are not an instruction to implement
small fixes before the larger changes that replace their code. The current
execution order starts with R17, then the native-model cleanup scoped by the
investigation, before later actor consolidation and independent polish.

1. Recheck baseline and consumer references; record actor/resource designs and
   preserve the current working tree and user environments.
2. Adopt the existing shared AccountStore in Clipper (R17, completed).
3. Retire the unused note-revision runtime (R03, completed); keep live drafts and stored
   history. This is the first native-model cleanup prerequisite.
4. Complete R10's contract inventory and R11's enforcement map for each affected
   model, then implement the R12/R09 preference, organization, tag and resume-location
   batches in [the investigation's order](investigation.md#resulting-implementation-scope).
   Preferences, organization, native tag vocabulary/membership and native JSON
   resume location are completed. R02 projection measurement and optimization is
   also completed. The focused R13 query/index benchmark is complete with current
   indexes retained. R04's first Check/independent-transaction batch is implemented
   and qualified, and [bank mapping adoption](bank-mapping-ownership.md) is complete.
   Coordinate effective-state backfill and old-client cutover before adopting new
   authorities. Do not independently migrate parent arrays selected for retirement.
5. Measure and implement R02 against the resulting subscriptions/projections
   ([completed and qualified](library-projections.md)). R13 against the final query
   shapes is [complete with justified index retention](index-workloads.md).
6. R04's first Check/independent-transaction and bank mapping batches are qualified
   ([ownership record](transaction-ownership.md)). Next, implement R16 issued-write
   ownership before transfer adoption, then R14/R15 execution/editor lifetimes;
   keep partial multi-write recovery app-owned.
7. Inventory R18 after R17's storage RPC removal and R04's ownership convergence;
   extract only responsibilities with real consumers in both apps.
8. Complete independent R01/R05–R08 in focused batches, coordinating public
   exports with the existing workspace extraction. Avoid rewriting code a prior
   batch has selected for replacement.

An investigation may finish with justified retention or deferral. Mark that
decision explicitly; do not present an unimplemented migration as completed.

## Verification and delivery

Plan verification against each requirement's acceptance criteria. Follow the
repository's implementation-review gate before adding or running implementation
tests. Use independent behavioral oracles, real actor trees and native adapters;
source scans and type checks alone do not qualify race, storage, or access behavior.

- DUI: native events, focus, canceled resets, file selection, URL lifetime, and
  accessible interactions; no assertions tied solely to CSS implementation.
- Finance: scoped filter initialization, exact formatting, transaction rejection,
  cancellation, unknown settlement, rollback, and resource drain.
- Clipper: native note edits/drafts, concurrent behavior, projection workload,
  shared extension imports, explicit sign-in, and web/extension builds.
- Persistence changes: backward compatibility, backup/restore, full browser
  restart offline, retained edits through a second restart, and reconciliation.
- Shared packages: appropriate package/consumer checks, library packaging,
  supported exports, and workspace-link checks after installation.
- Use isolated environments and disposable identities; preserve existing user
  servers, generated files, credentials, browser storage, and application data.

Maintain a completion record by requirement ID with changed owners, removed code,
verification evidence, unresolved compatibility decisions, and remaining risks.
Documentation-only completion does not imply implementation completion. Commit,
merge, release, and production changes retain their existing authorization gates.

## Library references

- [Svelte event-handler composition](https://svelte.dev/docs/svelte/v5-migration-guide#Event-changes-Multiple-event-handlers)
- [Svelte effects and alternatives](https://svelte.dev/docs/svelte/$effect#When-not-to-use-%24effect)
- [Jazz schema definitions, generated bindings, and indexes](https://jazz.tools/docs/schemas/defining-tables)
- [Jazz column types, JSON, transforms, and native text merging](https://jazz.tools/docs/schemas/column-types)
- XState: read the installed beta.1 `docs/index.md`, `docs/agents.md`, and
  `docs/api-stability.json`, then the relevant actor, transaction, effects, and
  cancellation guides. Installed version contracts take precedence over examples
  for another release; requalify online Jazz examples against beta.1 too.
