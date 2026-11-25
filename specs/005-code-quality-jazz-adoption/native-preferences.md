# R10/R11/R12 reader-preference replacement

The subsequent [native resume batch](native-resume.md) extends this same finite
initialization owner into `backend/jazz/reader-initialization.ts`, importing
preferences and missing resume locations in one owned transaction. The
preference conflict, partial-history and preservation contracts below remain.

Status: native implementation and scoped qualification complete.
Baseline: R03 commit `a5bcd96a`. The user authorized the local R03 commit and the
next implementation batch including tests on 2026-11-24.

## Canonical contracts and enforcement map

`reader/preferences.ts` owns the enums, numeric bounds, full preferences schema
and existing defaults. `reader/schema.ts` consumes and re-exports that contract
for current callers. The native schema, commands and permission bounds consume
these canonical definitions. Native import and policy tests replace the obsolete
causal projection case.

| Setting | Input/view contract | Target native column | Default | Native authority validation |
| --- | --- | --- | --- | --- |
| Theme | system / light / dark | Library enum | system | Enum type + library owner |
| Font | serif / sans | Library enum | serif | Enum type + library owner |
| Size | integer 16–32 | Library integer | 20 | Integer type + lower/upper permission bounds |
| Spacing | finite number 1.3–2 | Library float | 1.6 | Lower/upper permission bounds |
| Width | integer 40–100 | Library integer | 65 | Integer type + lower/upper permission bounds |

Commands compose their discriminated values from these canonical validators.
The native schema can consume the enum options; native permission bounds consume
the same named limits. Schema generation and actual native policy tests must
verify enforcement. Never rely solely on UI validation or substitute unvalidated
JSON for the typed fields.

## Current actor and data inventory

Previously, `readerExperienceMachine` retained/subscribed to the entire
`ReaderOperation[]` history and passed it to every write. `reader.ts` calculated
causal parents and inserted immutable operations, while `projectReaderState`
repeated per-field causal-head selection. Current readers instead observe the
five native library fields and update one field per preference change. Legacy
causal selection is confined to the finite import boundary.

The reader's queue, coalescing, scope admission, viewport ownership, local/global
receipt handling and shutdown drain are still required and stay with their
existing owners. Document progress and resume-position storage are separate
subsequent work; this batch does not change them.

## Native migration evidence and cutover default

The installed beta.1 migration API supports declarative row lenses and literal
added-column defaults. It has no operation that aggregates `readerOperations`
into the winning library fields. This agrees with the public
[migration documentation](https://jazz.tools/docs/schemas/migrations), though the
installed CLI uses `m.defineMigration` and rejects removed `--fromHash` flags.
Use installed APIs, not older online authoring examples.

A default-only additive migration would lose the effective old settings. A
backend-only aggregate would miss unsynchronized local-only edits and cannot
be an online prerequisite for ordinary reading. Retain the old rows; do not
pretend an empty partial replica proves that no earlier preferences exist.

An optional clarification about old-client editing was offered. The existing
specification already selects no dual-write compatibility by default; that
default is used below. This is a local implementation for review, not a deployed
schema/permission change or permission to modify real user data.

The initialization actor design must cover partial replicas, local-only old
edits, concurrent import versus native updates, idempotent restart, permission
refusal and shutdown during native transaction acquisition/settlement. Reuse
DLF's transaction owner and receipt custody, rather than creating a second
transaction or retry implementation. New native edits update exactly one field;
same-field conflicts use native Jazz resolution, not UUID or application-time
precedence.


## Selected implementation and actor/resource design

The existing specification selects no dual-write support by default. Use that
recorded default after the optional clarification opportunity: five nullable
native library fields (`readerTheme`, `readerFont`, `readerSize`, `readerSpacing`,
`readerWidth`). Null means no native value has been selected yet; the view shows
the existing default without writing it. Legacy rows remain stored. Old versions'
log writes are not translated into native edits; updated clients are required
for native preference changes. No deployed schema or real data is changed.

An initialization child belongs to the reader data region, before subscriptions
become ready. Identify → invoke the existing DLF owned-operation/transaction
machinery → drain on shutdown → observe native preferences and documents. Its
finite domain child reads the library, skipping history when native fields are
populated. Otherwise read local legacy history once, calculate a patch only for
missing fields with observed legacy heads, then stage that patch or return an
explicit no-op. Never persist defaults inferred from empty/partial history.
Later bindings may import newly available history for still-null fields.
Existing native values are not replaced by observed legacy values. Concurrent
unseen imports/edits to the same field use native Jazz conflict semantics;
there is no global-ordering claim or custom precedence mechanism.

Normal preference writes update one native field without acquiring history.
The existing reader writer retains its queue and receipts. Initialization's local
receipt is watched by the same sync owner; remote acceptance does not gate local
readiness. DLF retains transaction custody on interrupted/unresolved work. The
reader close join waits for initialization rather than stopping it prematurely.
Failure uses existing feedback and does not replay an uncertain import.


## Native upgrade and concurrency evidence

The immutable `tests/preferences-legacy` bindings come directly from `a5bcd96a`,
including its actual schema history and permissions. The migration test opens a
persistent old-schema *client replica*, writes a local-only preference, closes
it, and initializes the new model without warming its queries or contacting an
authority. Native text/other schema features use the unchanged transform module.
It also reopens the old schema, issues a legacy log/root update, then reopens the
new schema and verifies native edits and legacy rows remain intact.

An initial backend-admin experiment was unsuitable as a cold client-replica
oracle: a fresh backend consumer has no cached query scope until fetching it.
It was replaced with the persistent client replica, not hidden with query warm-up.

Two persistent replicas now exercise independent theme/size edits and concurrent
width edits while offline, close/reopen both databases, reconnect and verify
actual authority convergence. Socket reconnection is not a write-acceptance
receipt; the independent oracle waits for the converged server state. Old log
rows are absent for all new preference edits.


## Qualification results

| Check | Result |
| --- | --- |
| Full Clipper `pnpm verify` | Passed: vendor/format/lint, type/Svelte/service-worker checks, 1,003 unit tests, 34 component tests and production build |
| Cold old-schema persistent replica migration | Passed within unit suite, without query warm-up or authority |
| Two offline replicas / same- and independent-field conflicts | Passed within unit suite, with both disks reopened before reconciliation |
| Reader initialization shutdown/read/persistence and receipt rejection | Passed within unit suite |
| Complete worker browser suite | 32 passed |
| Native handover suite | 6 passed |
| Web end-to-end suites | 70 passed across 11 suites; one known baseline failure excluded as documented below |
| Packaged extension suite | 12 passed |
| Two production builds / offline browser restarts | Both builds passed; 12 browser tests passed |

The known annotation remove/re-add failure is excluded from this web campaign
by exact test-name pattern. It was already reproduced on unchanged main; see
[validation.md](validation.md). No other case is excluded or its assertion weakened.
The new preference work makes no claim to fix that unrelated issue.

Subsequent qualification in the [organization batch](native-organization.md)
passes all four unchanged annotation cases after consolidating its native
captured-document query. The exclusion above records this preference batch's
earlier result, rather than an outstanding exclusion for the current branch.

Organization, tag memberships and resume-position representation remain the
next separate batches. Numeric progress retains its existing native merge and
transform; this preference batch adds no replacement progress protocol.


## Cold development-server reload found during qualification

The first account browser case completed restoration/offline use but failed its
existing assertion against Vite full reloads. A deliberately emptied dependency
cache with `DEBUG=vite:deps*` identified late discovery of
`delightful-local-first/worker/host-close`. Subsequent fixture-authority failures
were fallout from that first failure, not independent preference write failures.

That already-used lazy public entry is now in the existing `optimizeDeps.include`
list. The unchanged first account case passes from an empty cache, with no late
dependency discovery. The web campaign is rerun against a fresh disposable
backend per suite. No reload assertion or sync assertion was relaxed.
