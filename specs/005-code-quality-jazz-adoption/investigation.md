# Investigation decisions: native Jazz adoption and work scope

**Date**: 2026-11-24  
**Baseline**: `455b1ca4dec38b6413d191e8596117538ce958b4`  
**Scope**: R09, R12, R13; related clarification of R03  
**Result**: Research complete for scope selection; production changes pending

## Direction supplied during the investigation

The owner clarified that behavior may change where there is no good reason to
retain custom behavior. Consequently, exact equivalence with an old algorithm is
not a prerequisite for recommending native adoption. Preserve product outcomes
and document changed conflict rules; do not preserve UUID tie-breaking, custom
operation history, or canonical spelling selection merely because they exist.

These are implementation recommendations under that direction, not claims that
new migrations, offline concurrency, or production upgrades have been qualified.

## Evidence and boundaries

Reviewed the current Clipper schema, native adapters, causal projections,
collection/reader owners, permission policies, fake-data writers, existing test
sources, and product decisions. Reviewed Finance's worker bindings and bank-sync
queries. Existing tests were read, not executed or presented as new passes.

The installed Jazz package is beta.1 with the repository's existing qualified
patch (`f245fda82f4862682c3db056fe2ade3161f4096abda078024362f9372c28a0af`).
Read its `dist/dsl.d.ts`, `schema-dsl/table.d.ts`, schema serializer, and generated
binding contracts. Public online examples are supplementary: the current column
documentation still includes callback-transform syntax, while installed beta.1
uses named transforms plus `jazz.computed.ts`. Use the installed contract.

The disposable [native probe](native-probe.mjs) used Node 24.22.2 and the public
generator, backend API, and native memory store. It adds no dependencies, opens
no listener, and reads/writes no user database. Its scratch bindings change only
module resolution to the installed public entry. Evidence is recorded in
[initial results](evidence/native-probe-results.json), a
[replay](evidence/native-probe-replay.json).
Separate [migration authoring probes](evidence/migration-authoring-results.json)
generated a baseline schema and then requested each exact column-type conversion.
All three were refused by the supported generator, before any native data change.

The probe verifies representation support and supplies a small query timing
sample. It does not exercise multiple offline clients, browser storage,
migrations, production policies, query plans, or published history. Those remain
implementation acceptance work, not evidence gaps to conceal with new wrappers.

## Decision summary

| Responsibility | Decision | Product reason and accepted change |
| --- | --- | --- |
| Reader preferences | Replace custom operations with native typed fields | Preserve independent preference edits; adopt native same-field conflict resolution instead of UUID ordering |
| Status/favorite/Trash | Replace causal overlay with native fields | Preserve independence and restoration; remove duplicate current-value authorities |
| Tags | Replace assignment history with native tag and membership rows | Preserve independent keys, removal, Unicode equivalence, and persistent vocabulary; adopt native conflicts per membership/name |
| Reading progress | Retain current native grow-only merge and named transform | Furthest observed progress is meaningful; defer numeric element migration because removing a tiny codec does not justify a separate cutover |
| Resume location | Replace grow-only observation log with nullable validated JSON and native conflict resolution | Last location may move backward; no demonstrated requirement for application timestamps to override native conflicts |
| Legacy note revisions | Remove active runtime under R03 | Notes already use native text merge; keep live draft/recovery contracts |
| Causal parent arrays | Avoid a standalone migration | Their active consumers disappear with the selected replacements |
| Index changes | Retain defaults after the R13 benchmark | Native Finance gains are measured; storage/write cost and missing browser qualification defer additions. See [the final record](index-workloads.md) |

## R09 — Structured field inventory and disposition

Paths below are relative to `apps/clipper/apps/web/src/lib` unless stated otherwise.

| Field/representation | Current owner | Planned disposition |
| --- | --- | --- |
| `noteRevisions.parents`, JSON string | `backend/jazz/notes.ts`, `notes/schema.ts` | Remove obsolete active writer/projection in R03; retain historical schema until its disposition is decided |
| `organizationOperations.parents`, JSON string | `backend/jazz/organization.ts`, `capture/organization.ts` | Remove active history path with native organization adoption |
| `tagOperations.parents`, JSON string | `backend/jazz/organization.ts`, `capture/tags.ts` | Replace with native membership storage; no parent array needed |
| `readerOperations.parents` and `value`, JSON strings | `backend/jazz/reader.ts`, `reader/schema.ts` | Replace with five typed preference columns, not a new JSON command envelope |
| `libraryDocuments.readingProgress`, grow-only string array containing JSON numbers | `backend/jazz/jazz.computed.ts` | Retain current native merge and transform; native numeric elements are supported but require a successor-column migration |
| `libraryDocuments.resumePosition`, grow-only string array containing JSON objects | `reader/schema.ts` | Nullable `s.json(encodedResumePositionSchema)`-style stored value; preserve date conversion at the view boundary |
| Publication lifecycle, native anchor range, capture source | `backend/jazz/schema.ts` | Retain existing validated JSON; already native |
| Auth `sessionData`/`stateData` strings | `packages/local-first/src/lib/backend/jazz/auth-schema.ts` | Outside this migration: third-party adapter representation, not established duplication |
| HTTP JSON bodies, cache namespace serialization, backup comparisons | Native adapters/backup code | Retain; these do not store redundant structured Jazz columns |

The native probe round-tripped `s.array(s.uuid())`. It also generated and wrote
`s.array(s.float()).merge('g-set')` and
`s.array(s.json(objectSchema)).merge('g-set')` successfully. Therefore string
encoding is not required for these array element types in this installed SDK.
If causal histories remain temporarily, a UUID-array migration is technically a
candidate, but doing it immediately would create migration work for code selected
for removal. Finish the authority replacements first.

Reading progress still needs a maximum projection: Jazz unions the observations;
it does not produce an application scalar maximum automatically. This is a small
domain transform with a clear purpose, not a second conflict-resolution system.
Native numeric arrays can remove the JSON parser and string conversion, but the
existing codec is tiny and the supported migration is not. **Defer that conversion**
unless an independently justified cutover makes it inexpensive. Retaining this
named transform is already proper native SDK usage, not a schema-adoption defect.

For resume position, native JSON avoids accumulating and sorting every past
interaction. The currently implemented application timestamp/key winner changes
to Jazz's native winner. An offline interaction delivered later can therefore
resolve differently. Retain anchors, usable restart position, and the rule that
remote position updates do not scroll an already attached reader. Reanchor
failure must still avoid overwriting good evidence before user interaction.

The generator explicitly refused all three attempted type conversions: string
to UUID array, grow-only string array to grow-only float array, and grow-only
string array to JSON. Its diagnostic states that type conversion is unsupported;
add a successor column, copy data from the backend, and only drop the old column
in a later release after accounting for older writers. This is a confirmed
authoring limitation, not merely missing test coverage. Fresh-schema success does
not establish upgrade support. Use additive successor fields/tables and an
explicit effective-state backfill/cutover for selected changes. Preserve old data
and queued writes unless a new scoped disposal decision says otherwise.

## R12 — Replace custom mechanisms where their policy is incidental

### Reader preferences: replace

`reader/schema.ts:projectReaderState` selects causal heads independently for
theme, font, size, spacing, and width; equal concurrent heads use UUID order.
`backend/jazz/reader.ts` reads observed parents and inserts a preference operation.
`machines/reader/experience.ts` subscribes to and retains the full operation list.

Use separate native preference columns on the owning library row, with shared
enum/range validators and existing defaults. Update only the changed field.
This preserves independent font/theme edits and removes history acquisition,
parent encoding, head selection, and the associated observation payload. Keep
the reader's write queue, scope admission, settlement, and shutdown ownership;
native columns do not replace these workflows.

There is no identified product reason for UUID-based same-setting precedence.
Adopt native resolution for concurrent writes to the same setting. Do not add
timestamps or a generic settings framework to reproduce the old winner.

### Organization: replace, with one current-value authority

`backend/jazz/organization.ts` currently updates `libraryDocuments` and inserts an
immutable organization operation in the same transaction. The collection then
overlays custom causal winners in `capture/organization.ts:projectOrganization`.
Other native readers use `documentRecord` directly. Thus the implementation
maintains two representations, with different possible conflict resolution.
This is a source-level consistency risk; no divergent live-client case was run.

The product requires independent reading status, favorite, and Trash. Prefer
native columns for `readingStatus` (inbox/later/archive), `favorite`, and `trashed`.
Trash/restore changes only `trashed`; it must not erase status/favorite/tags.
This avoids the current coupled `status='trashed'`/`previousStatus` representation
as well as the causal overlay. Keep an app projection into the public DTO if it
needs a discriminated trashed shape; all consumers derive from the same values.

Adopt native same-field conflicts. No user benefit was found for selecting a
favorite or status by random operation UUID. Preserve named guards, parent/access
checks, local receipts, and issued-write drain; remove only obsolete history work.

Scope includes native schema/policies, mutation/domain charts, collection
subscription readiness, direct reader queries/projections, fake data, extension
consumers, and migration of the *effective* old values. Copying only raw native
columns could lose the currently displayed causal winner and is insufficient.

### Tags: replace history, retain real domain rules

Tags need add/remove, independence across normalized keys, stable Unicode full
folding, and vocabulary surviving removal. A single ordinary array of all tags
would make concurrent edits to different tags compete. A grow-only array cannot
remove a tag: the probe wrote `['a']`, then `['b']`, then `[]` and read `['a','b']`.
Counters and text merging do not implement the required membership operation.

Use native tag vocabulary rows and per-document/tag membership rows, with native
resolution for one membership's assigned value. A membership row is one normalized
association, not a new row for every action. Vocabulary rows outlive unassignment
and Trash. A small stable association identity policy is needed for concurrent
first assignment; do not rely on an unqualified uniqueness constraint or a
non-atomic query-then-insert. Prefer an existing supported identity facility;
otherwise specify one bounded deterministic UUID derivation, scoped to the
library and key/document, rather than another operation-history framework.

Keep current Unicode normalization, folding version, bounds, and AND filters.
Adopt native same-membership conflicts and native vocabulary-name conflicts;
the old earliest-operation-UUID spelling rule has no demonstrated user benefit.
Keep one shared spelling for a normalized key, but do not build a rename product
flow or erase vocabulary when the final assignment disappears.

Scope includes migration of effective assignments AND historical vocabulary,
native owner/same-library relations and policies, tag form diffs, search input
invalidation, fake data, web/extension integration, and full offline restart.
This is a schema-and-consumer change, not a one-file substitution with `g-set`.

### Progress and notes: retain supported native primitives

Keep current native grow-only progress and its small transform: progress must
not regress just because an older device reconnects. Keep native mergeable note
text with `editedFrom`; it already replaces the custom note conflict model.
Keep device-local recoverable drafts, which native accepted history cannot
replace when text has not been successfully written. Native history may serve
inspection; no selected product requirement needs the custom operation tables as
an audit product. Do not enable `history('latest')` or destroy retained history.

### Changed behavior and qualification still required

Historical docs/tests explicitly specify causal dominance and UUID ties. Amend
those expectations to the new native contracts rather than preserving the old
algorithm in expected values. Document native conflict semantics using beta.1
evidence; the label `lww` alone does not establish timestamp/arrival ordering.

Before shipping, qualify concurrent offline same-field and independent-field
edits, concurrent first tag assignment, opposite membership edits, Trash plus
status edits, old-client queued writes, denied writes, and late observations.
The user permits considering changed behavior; this report does not claim every
native race has been proved safe by a single-client memory probe.

## R13 — Query/index scope and result

The later [full-policy persistent workload benchmark](index-workloads.md) completes
this investigation against the final models. It records meaningful native Finance
read gains alongside storage/write costs and retains current production indexes.
The following inventory and initial probe remain historical evidence.

Finance's app file contains 29 tables; Clipper's contains 22, including shared
auth tables. Neither declares explicit `indexes` in its generated app file.
Installed `schema-dsl/table.d.ts` documents single-column indexing by default;
the schema serializer omits explicit index declarations when unspecified.
Do not describe the apps as having no indexes. Actual engine plans were not
inspected, and authoring metadata alone does not prove which index a query uses.

| Actual query family | Source | Decision |
| --- | --- | --- |
| All workspace transactions, sorted by booked date, with included tags | Finance `runtime/worker/binding.ts:observeTransactions` | Candidate `(organizationId, bookedOn)` benchmark; full materialization/projection remains even with an index |
| Recent provider transactions, 500 IDs | Finance `machines/bank-sync/import-account.ts` | Candidate `(organizationId, accountId, source, bookedOn)`; verify trailing ID order and real distribution |
| Bounded sync-attempt history | Finance `machines/bank-sync/worker-history.ts` | Candidate `(organizationId, connectionId, startedAt)`; verify ID tie order |
| Completed sync-attempt retention | Finance `machines/bank-sync/log-retention.ts` | Separate candidate involving connection and finishedAt; do not assume the history index serves this predicate/order |
| Membership and grants by workspace/user | Finance `runtime/worker/binding.ts` | Measure before adding a composite index; relationship/default indexes may suffice |
| All captured documents and all operation histories by library | Clipper `backend/jazz/articles.ts`, `organization.ts`, `reader.ts` | Reduce/remodel history and projection work first; an index cannot eliminate required full result delivery |
| Annotation lists by library/document/highlight | Clipper `backend/jazz/annotations.ts` | Candidate `(libraryId, documentId, highlightId)` for direct-note shape; measure actual cardinality and native policy cost |
| Tag assignments by library/key | Clipper `backend/jazz/organization.ts` | Do not optimize the legacy table selected for replacement |

Keep deterministic `id` ties in query behavior. The pinned composite-index type
accepts declared stored columns and `$createdAt`/`$updatedAt`, not an explicit
synthetic `id` column; do not copy the complete order list into a declaration
without checking that it is supported and useful.

The probe's 5,000 rows/table, 100 scopes, 50 matching rows/scope, and a sorted
20-row page produced these warm-query timings (60 reads per variant):

| Sample | Default p50 / p95 | Explicit scope+composite p50 / p95 |
| --- | --- | --- |
| Initial | 2.505 / 3.803 ms | 3.008 / 3.130 ms |
| Replay | 2.504 / 3.794 ms | 3.006 / 3.089 ms |

This establishes no clear overall latency improvement. The explicit variant
changes both single-column selection and the composite index, runs second in
the same process, and measures an administrative in-memory query without app
permissions, subscriptions, includes, browser persistence, or network cost.
First-query measurements include startup/compilation work and are not cold-disk
benchmarks. No production index is selected from this sample.

**Initial decision**: defer index/schema changes. Keep a focused workload benchmark task
for Finance's bounded history/import queries and Clipper's final annotation/tag
queries after remodel. Include equality/range/order combinations, multi-user
permissions, live inserts/deletes/page-boundary changes, persistent storage,
write/index cost, and actual query-plan evidence where the supported SDK exposes
it. Do not invent a private inspection or cache layer to complete this task.

## Resulting implementation scope

1. **R03 cleanup**: remove legacy note runtime and split live draft contracts;
   leave stored history in place unless its removal is separately selected.
2. **Preference replacement**: native typed library fields, seed effective old
   preferences, remove active reader operation history and parent/value codecs.
3. **Organization replacement**: one native authority; independent reading status,
   favorite, and Trash; migrate effective projected state and update all readers.
4. **Tag replacement**: native vocabulary/membership schema, small association
   identity policy, same-library authorization, effective-state/vocabulary import,
   search and extension adoption; remove active tag history and causal projection.
5. **Position simplification**: native JSON resume location, new conflict contract,
   additive replacement and backfill; defer standalone numeric progress migration.
6. **Migration/compatibility qualification**: additive successor fields/tables
   for type changes; define old-client behavior and cutover before
   backfill, retaining local-only edits and legacy data until accounted for.
7. **Index benchmark only**: no blanket index additions or index-pruning changes.

Steps 2–5 should be reviewed as focused batches, but schema cutover and migration
must be coordinated: old history writers cannot silently remain authoritative
after a new reader switches to native fields. No dual-write compatibility system
is selected by default. Prefer the narrowest supported upgrade boundary that
meets actual old-client requirements.

When steps 1–4 are adopted, active causal parent arrays disappear, so R09 should
not independently migrate them first. Existing operation data can remain as
historical compatibility without an active subscription or writer. This avoids
both a preservation framework and an unapproved data reset.

## Sources and remaining decisions

- [Installed-schema counterpart: column types](https://jazz.tools/docs/schemas/column-types)
- [Schema definitions, generated files, and indexes](https://jazz.tools/docs/schemas/defining-tables)
- Clipper `specs/001-jazz-clipper/library-organization.md`: original UUID-based
  policy; `search-tags-trash.md`: independent tags/Trash and persistent vocabulary.
- Clipper `specs/001-jazz-clipper/reader-experience.md`: preferences, progress,
  interaction-time position selection, and shutdown requirements.
- Clipper `specs/001-jazz-clipper/annotation-model-review.md`: selected native note
  text, live draft recovery, and the *scoped* historical test-data disposal decision.
  That earlier decision is not a new blanket data-reset authorization.

The remaining design decisions are concrete: effective-state backfill and
old-client cutover for the actual populated schema, given unsupported in-place
type conversions; stable native tag-association identity; and measured index
selection. They belong to the relevant implementation batch. No dependency patch
or new third-party dependency is proposed.
