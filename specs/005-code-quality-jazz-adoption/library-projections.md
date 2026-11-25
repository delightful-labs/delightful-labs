# R02 library projection work

Status: implemented, measured and fully qualified after resume commit
`59a26703`.
The user authorized continuing implementation and tests. No SDK/dependency,
schema, index, UI-copy or replacement transport protocol is selected.

## Ownership and intended data flow

Keep the collection's subscription/coalescing/failure/stop states and the
library/reader/host owners. Add only immutable derived projection facts to their
existing context. Native observations still arrive as scoped typed events;
calculations remain pure, and publication stays in the owning chart's queued
effect. No new actor, timer, session owner or persistence engine is needed.

Separate library metadata/order/filter membership from progress. On a changed
collection observation, reuse unchanged row projections and derive a metadata
index with stable positions, readability and tag bindings. A progress-only row
change retains membership/filter inputs and the tag map. Reader progress remains
owned by the reader; selectors decorate only the requested window of current
rows, resolving progress by document ID. Filter/search ordering and full totals
remain independent of the render limit. Old published rows/indexes stay immutable.

The worker selects its requested window before decoration, reuses metadata/tag
facts for binding reports and uses indexed row lookup. Keep existing `VIEW`,
reader revision and scope/generation protocols. The extension's capture-only
feedback should use a narrow selector while preserving its current messages.
Account replacement and shutdown invalidate views immediately; no cache may
override that admission or make a late observation current.

## Supported SDK boundary

The installed beta.1 `Db.subscribe` exposes complete result arrays. Its
`subscribeDelta` method is private, and `DbSubscriptionSource` is explicitly
package-internal. Do not call it, cast around it, patch the SDK or build an SDK
delta facade. Full native snapshot admission/validation can still require an
O(N) scan. This task removes repeated filtering, row projection/copying and tag
index construction around those observations and around live progress updates;
it does not promise constant-time native materialization.

## Measurement and acceptance

Run the same reproducible worker/library/reader actor harness before and after
implementation for 100 and 10,000 documents. Separate live reader updates from
persisted collection observations. Measure actual filter/excerpt calls, changed
published row identities, tag-binding map versions, projection time, `VIEW`
message count and JSON byte-size proxy. Exclude fixture preparation/startup from
update timings; report cold setup separately. Preserve actors and native port
cleanup. Synthetic measurements are not a browser-wide latency guarantee.

Qualify filters, AND tags, ranked search, totals/pagination, current readable
state/progress, independent reader/list observations, stale scope, old snapshot
immutability and unchanged membership/tag-map reuse. Run the affected native,
worker, browser, offline and packaged extension suites after implementation.
R13 index benchmarking remains a separate step against the final query shapes;
no index addition is inferred from this projection benchmark.

## Implemented boundary

The collection retains per-document immutable base/decorated rows and a tag
assignment index. Metadata changes rebuild the affected row/excerpt; progress
changes replace only the affected row; resume-only changes can reuse the complete
published row array. Membership or creation-time changes re-sort. First empty
readiness is still published. Failed/stopped collections release subscriptions
and clear their retained projection facts.

The library derives an immutable metadata/position index during its existing ROWS
transition. Progress-only observations retain that index and its readability/tag
maps. Filter/search membership is cached independently of progress. Selectors
resolve current rows through positions and decorate only the requested window;
totals and ranked search order refer to the full matching membership. The default
unbounded selector remains compatible. The worker applies its limit before row
projection; individual capture/reader/tag lookups use the same index. Reader
position projection is cached by immutable document observation, independently
of preference/focus changes. The extension reads its existing full capture status
through the narrow capture selector. The superseded one-shot tag projector had
no remaining production caller and is removed; its tests now use the actual
collection projection.

Existing actors, scope/generation checks, subscriptions, coalescing and cleanup
remain the owners. Worker views now gate their reader/context projection on the
same current-library boundary as rows and binding facts. No delta RPC, observer,
state machine or SDK abstraction is added. The view includes the full matching
`total` alongside bounded rows.

## Measured result

The [raw reports](library-projection-measurements.json) preserve both runs. The
baseline was measured at `59a26703` before source edits, with the same harness,
cases and update definitions (the harness later moved from web/tooling into
web/tests/benchmarks so root tooling's ES2023 compilation does not pull in the
application). Node 24.22.2, pnpm 10.28.0 and the pinned SDKs were used in this
isolated worktree. No other campaign ran during the final timing sample.

| Documents / update source | Steps | Median update ms, before → after | Filter calls, before → after | Excerpt calls, before → after | Changed published rows, before → after | Tag-map versions, before → after |
| ------------------------- | ----- | -------------------------------- | ---------------------------- | ----------------------------- | -------------------------------------- | -------------------------------- |
| 100 / reader              | 20    | 0.375 → 0.281                    | 2,000 → 0                    | 0 → 0                         | 0 → 0                                  | 20 → 0                           |
| 100 / collection          | 5     | 1.217 → 0.448                    | 500 → 0                      | 500 → 0                       | 500 → 5                                | 10 → 0                           |
| 10,000 / reader           | 20    | 14.993 → 7.613                   | 200,000 → 0                  | 0 → 0                         | 0 → 0                                  | 20 → 0                           |
| 10,000 / collection       | 5     | 86.721 → 3.260                   | 50,000 → 0                   | 50,000 → 0                    | 50,000 → 5                             | 10 → 0                           |

The 10,000-document cumulative host projection time fell from 121.685 to
20.254 ms for reader observations, and 47.144 to 0.555 ms for collection
observations. Cold setup was 130.052 → 115.088 ms and 122.803 → 124.127 ms,
respectively; there is no cold-start improvement claim or numeric timing gate.

| Documents / source  | VIEW count, before → after | JSON byte proxy, before → after |
| ------------------- | -------------------------- | ------------------------------- |
| 100 / reader        | 20 → 20                    | 638,300 → 638,540               |
| 100 / collection    | 10 → 10                    | 319,028 → 319,148               |
| 10,000 / reader     | 20 → 20                    | 638,340 → 638,620               |
| 10,000 / collection | 10 → 10                    | 319,048 → 319,188               |

Message counts are unchanged; the additive view `total` slightly increases the
payload proxy. The worker already transported at most 50 list rows initially.
This improvement removes work before that cap, not traffic. JSON size is a proxy,
not native structured-clone wire bytes. Timings include actual host/library/
reader/collection actors and projection callbacks, but exclude fixture data
preparation, SDK decoding, disk, browser rendering and network work. Each update
alternates a document inside/outside the initial visible window. Reader inputs
are complete synthetic native document snapshots, so their reconciliation work
is included. One small/large comparison and the first after run show the same
structural result; they do not establish a browser latency guarantee.

Public Jazz snapshot delivery, DTO admission/validation, collection map/reference
array reconstruction, metadata comparison and reader progress reconciliation can
still scan/copy collections. No claim of constant-time full native observation
is made. Actual metadata/tag/filter/search changes still rebuild their necessary
facts. The existing search-row comparison already excludes progress, preserving
ranked results without reindexing; its per-observation comparison is retained. R13 query/index qualification remains separate.

Reproduce from `apps/clipper`:

```sh
CLIPPER_PROJECTION_REPORT=/private/tmp/clipper-projection.json pnpm exec vitest run --config apps/web/vitest.projection.config.ts
```

The ordinary test suite asserts behavior/reference reuse without timing budgets.
The separate benchmark reports counters and timing without platform-dependent
latency assertions. For a baseline replay, copy this harness/config into an
isolated checkout of `59a26703` and use its own frozen dependencies/generated
files; do not change a running user checkout.

## Qualification

The user explicitly authorized implementation through completion, including tests.
All checks use Node 24.22.2/pnpm 10.28.0 in the isolated review worktree;
`origin/main` at `455b1ca4` remains included. The original user checkout and its
servers/storage are preserved.

| Command               | Result                                                                                                                                         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm verify`         | Vendor/format/lint, web/extension/service-worker types, Svelte zero errors/warnings, 1,028 unit cases, 34 component cases and production build |
| Projection harness    | All four small/large cases passed; before/after reports retained                                                                               |
| `pnpm test:e2e`       | All 71 cases across all 11 backend scopes                                                                                                      |
| `pnpm test:offline`   | Both production builds and all 12 cases                                                                                                        |
| `pnpm test:extension` | All 12 packaged extension cases                                                                                                                |
| `pnpm test:worker`    | All 32 browser cases plus all 6 native handover cases                                                                                          |
| `pnpm test:fake-data` | Both cases                                                                                                                                     |

Focused tests assert bounded rendering with full totals, MORE pagination,
ranked search plus status/Favorites/AND-tag/Trash filters, unchanged ranked IDs
through progress observations, current readability and tags after reorder,
progress freshness with independent observations in either order, initial empty
readiness, unchanged excerpts/row/tag-map identities, immutable earlier views,
expired scope suppression and cleared indexes after shutdown. Existing native
suites cover account replacement/generation rejection, failed observers,
permission rejection, resource cleanup, two persistent replicas, full offline
browser restarts and reconciliation. These are measured/qualified scenarios,
not an exhaustive proof of all schedules.

Final logs are `/private/tmp/clipper-projection-{final-verify,e2e,offline,extension,worker,fake-data}.log`.
The focused follow-up logs are `clipper-projection-{search,tags}-final.log` in the
same temporary directory. No test exclusions or blind retry campaign were used.
All owned fixture listeners drained; protected user listeners remain.
`git diff --check` passed. No push, merge, deployment, production publication,
stored-data deletion or SDK patch occurred. R13's focused native query/index benchmark is next, followed by
R04 shared transaction ownership with Finance/Local First.
