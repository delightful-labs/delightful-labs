# R13 native query/index qualification

Status: focused benchmark complete after R02 commit `780e7ece`. **Retain current
production indexes.** Index additions are deferred, with the measured Finance
candidates recorded below; R04 shared transaction ownership is next. The user
explicitly authorized continuing implementation and tests.

## Decision

Finance's import/history composites produce repeatable native read gains, but
the combined candidate set also makes the large synthetic SQLite store about
84% larger and seeding about 20–22% slower. The ordinary local-first bounded
reads save roughly 1.2–1.4 ms here. No user-visible latency defect or browser
replica improvement has been established. Keep these as evidence-backed
candidates if actual import/history latency requires them; do not present the
result as “indexes do not help.” Before a production addition, isolate each
candidate's cost and qualify the actual browser replica and additive migration.
No numeric application performance budget is invented by this investigation.

Clipper's broad native tag query does not improve with a library/key composite;
it returns the whole vocabulary and memberships and still materializes that
result. Notes/highlights show small native improvements, with increased storage
and bootstrap cost for the combined Clipper candidate set. Keep the current
indexes for these workloads. Do not add an index to the retired operation
histories, prune default indexes, introduce custom caches, or replace the SDK's
subscription protocol on this evidence.

This completes the selected R13 investigation with justified retention and
explicitly deferred index additions. It does not claim that the candidates have
passed a production migration or all browser/offline qualification.

## Exact workload and control

The [harness](index-workloads/run.mjs) uses public beta.1 schema/table builders,
CLI generation, `createJazz`/`sqlite`, `createAccountFor`, `forReqUser`, ordinary
queries/subscriptions and durability receipts. Scratch variants are generated
from the real Finance/Clipper TypeScript schema and permission source, without
editing production sources/generated files. Table columns, relations,
transforms and compiled permission expressions are checked against the current
production artifacts. All identities/data are synthetic. The fixtures do not
contact a provider, existing authority, user server or production database.

`DefinedTable.compositeIndex()` contributes an explicit serialized `indexes`
list. The candidate variant therefore explicitly retains every stored
single-column index before adding composites; it does not combine addition with
index pruning. This preserves the documented default index intent, not a claim
about which physical access path the optimizer actually chooses. The native
API does not expose a public per-query planner method here. The SDK emitted no
slow-query plan reports in these backend contexts. Its internal
`explainReadClauses` concerns permission clauses and is not used as a query
planner. No SDK internals, declaration overrides or patches are used.

| App/table                     | Added composite candidates                  | Actual query                                                                                                   |
| ----------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Finance transactions          | organizationId, accountId, source, bookedOn | Same predicates; bookedOn DESC, id DESC; select id; limit 500                                                  |
| Finance simplefinSyncAttempts | organizationId, connectionId, startedAt     | Scope predicates; startedAt DESC, id DESC; limits 21 and 41 (20/40 plus sentinel)                              |
| Finance simplefinSyncAttempts | organizationId, connectionId, finishedAt    | Scope plus outcome != unfinished and finishedAt non-null; finishedAt DESC, id DESC; unbounded retention result |
| Clipper notes                 | libraryId, documentId, highlightId          | Same scope plus highlightId null; limit 20                                                                     |
| Clipper highlights            | libraryId, documentId                       | Same scope; limit 100; include notes                                                                           |
| Clipper tags                  | libraryId, key                              | Library predicate only; include memberships; no key predicate/order in the observer                            |

The source contracts are Finance `machines/bank-sync/{import-account,
worker-history,history-page,log-retention}.ts`, and Clipper
`backend/jazz/{annotations,organization}.ts`. A composite on a retired tag
history table or a speculative documentTags predicate is not part of the test.
Native membership includes retain their existing relationship/default indexes.

Each main table has 1,000 or 10,000 rows. Four scopes have a 50/25/15/10% split;
Finance has two accounts/connections per organization and mixed manual/provider
transactions and completed/unfinished attempts. Clipper has twenty documents per
library, both direct/highlight notes and one membership per vocabulary row.
Finance totals roughly 2N principal rows; Clipper roughly 4N, plus supporting
parents. Dates deliberately tie. Explicit Finance order is checked against
independent expected IDs. Clipper's unordered limited queries are checked for
cardinality, uniqueness, valid membership and complete parent/child joins;
no stable implicit product order is invented.

The two passes use fresh stores: default/composite first, composite/default on
replay. Each of the seven workload shapes gets thirty timed local-first reads
and thirty authority-confirmed reads per applicable dataset/variant/pass. First
queries and startup are separate. Fixture construction/CLI/bundling and assertion
work are outside query timers. Store bytes are measured after closing the native
store, including its on-disk artifacts. Every handle/subscription closes before
scratch removal. Earlier exploratory stores were also removed.

## Results

The [raw report](evidence/index-workloads.json) records all sixteen cases, both
sizes, individual first/warm/reopen times, p50/p95/max, write timings, source and
harness hashes. Node 24.22.2/pnpm 10.28.0 and installed Jazz 2.0.0-beta.1 were used
on macOS arm64 in the isolated worktree. Protected user servers remained running;
no other test campaign ran concurrently with this benchmark.

The following ranges are the two run medians at 10,000 rows per main table, not
confidence intervals or end-to-end browser timings:

| Workload                            | Returned rows | Local-first p50, default → composite (ms) | Authority-confirmed p50, default → composite (ms) |
| ----------------------------------- | ------------- | ----------------------------------------- | ------------------------------------------------- |
| finance / import-500                | 500           | 1.887–1.940 → 0.585                       | 7.647–7.674 → 4.946–4.984                         |
| finance / history-21                | 21            | 1.451–1.483 → 0.216–0.217                 | 3.253–3.259 → 2.700–2.719                         |
| finance / history-41                | 41            | 1.539–1.599 → 0.317–0.326                 | 4.629–4.701 → 2.846–2.891                         |
| finance / retention                 | 2000          | 9.710–9.840 → 8.676–8.841                 | 18.954–20.422 → 17.660–17.842                     |
| clipper / direct-notes-20           | 20            | 0.308–0.326 → 0.156–0.216                 | 3.485–3.490 → 3.020–3.044                         |
| clipper / highlights-100-with-notes | 100           | 1.341–1.734 → 1.126–1.164                 | 3.885–4.284 → 3.066–3.167                         |
| clipper / tags-with-memberships     | 5000          | 31.857–32.175 → 32.748–33.149             | 60.173–61.845 → 62.352–63.435                     |

| Dataset                         | Store MiB, default → composite | Seed to acceptance ms, default → composite |
| ------------------------------- | ------------------------------ | ------------------------------------------ |
| finance / 1,000 per main table  | 2.055 → 2.813                  | 261–271 → 314–318                          |
| clipper / 1,000 per main table  | 2.172 → 2.492–2.508            | 317–327 → 356–365                          |
| finance / 10,000 per main table | 8.024 → 14.735–14.742          | 3002–3019 → 3616–3679                      |
| clipper / 10,000 per main table | 10.785–10.832 → 13.551–13.574  | 5198–5295 → 5677–5753                      |

The write samples distinguish local receipt from authority acceptance. Five
batches per affected table each update twenty transaction dates, finish twenty
attempts, edit twenty note texts, insert twenty highlights, or insert twenty tags
and their twenty memberships. These use backend fixture authority to measure
storage/index work, not application command admission or a new product flow.
Costs below are acceptance times; the raw report also retains local times.

| Write batch, large dataset | Acceptance p50 ms, default → composite |
| -------------------------- | -------------------------------------- |
| finance / transactions     | 2.630–2.705 → 3.046–3.249              |
| finance / attempts         | 2.084–2.162 → 2.204–2.487              |
| clipper / notes            | 2.051–2.052 → 2.053–2.142              |
| clipper / highlights       | 1.745–1.810 → 1.813–1.834              |
| clipper / tags             | 3.286–3.359 → 3.349–3.364              |

Costs belong to each app's complete candidate set and cannot be attributed to a
single composite from this experiment. Administrative seeding is not application
startup or provider import throughput. Small-data differences are noisy; the
raw report retains them rather than implying the large result applies everywhere.

## Correctness, persistence and limits

All sixteen cases pass. There are 3,360 timed reads across 56 workload/dataset/
variant/pass combinations, plus untimed first, permission, reopen and live checks.
Owner results are checked on every timed read. Different owners and unrelated
users see no scoped rows on authority-confirmed reads. Finance's selected-account
viewer sees precisely the granted ledger's transactions and no admin-only history.
All joined children have the expected IDs, parent pointers and library scope.

A live Finance history subscription admits a new first row and evicts its old
sentinel, restores the page when the new row moves outside it, then deletes an
original first-page row and pulls in the next boundary row. Clipper's real
subscription observes vocabulary insertion, membership assignment, unassignment
and backend-only fixture deletion. Production tag deletion remains forbidden.
All subscriptions are released before close; ordinary SDK errors fail the run.

Each store closes and reopens on its own SQLite path. Initial local-first reads
are intentionally recorded before confirmation; a fresh backend client cache can
return empty/partial data despite a populated authority. For example, the large
history-41 case first sees 21 cached rows after history-21, then authority
confirmation returns 41. Both variants exhibit this. The harness then confirms
exact persisted results and subsequent local-first visibility. It never treats
local emptiness as authoritative absence or changes application readiness.

These are persistent native SQLite authority and backend-client measurements.
They do not qualify cold browser/IndexedDB replicas, WASM performance, network
cost, offline client edits/reconciliation, online index migration, old clients,
query plans, or user-visible response time. There is no production change needing
cutover or a new application browser campaign. The prior R02 application
qualification remains recorded separately. Further production-index work needs
those specific measurements, not another custom SDK adapter.

## Reproduction and validation

From the repository root with the pinned dependencies already installed:

```sh
node specs/005-code-quality-jazz-adoption/index-workloads/run.mjs /private/tmp/index-workloads.json
```

Defaults reproduce both sizes, both apps and both order passes. For a quick
semantic check, use `INDEX_SIZES=100 INDEX_PASSES=1 INDEX_SAMPLES=2` before the
same command. The bounds are checked; this is not a latency-budget test.
Scratch artifacts are generated under the OS temporary directory, with bundled
bindings under the corresponding app's node_modules cache. No dependency is
installed or symlinked; only existing approved CLI/bundler capabilities are used.

Validation: four-case small smoke run; all sixteen final cases; Node syntax
checks; Oxfmt and Oxlint on all three scripts; `git diff --check`. The final
campaign log is `/private/tmp/index-workloads-qualified.log`, and the smoke log
is `/private/tmp/index-smoke-qualified.log`. No application, production schema,
permission, SDK/dependency, catalog, build configuration or deployment changed.
No push, merge, publication, user-data reset or messages to others occurred.
