# Native JSON resume location

Status: implemented and qualified on 2026-11-25 after native-tag commit `e8c86e75`.
The user continued the authorized implementation-and-test sequence. No deployment,
data disposal, dependencies or SDK changes are included.

## Representation and behavior

Add nullable `libraryDocuments.resumeLocation` using native
`s.json(encodedResumePositionSchema.nullable()).optional().default(null)`. Retain the old
`resumePosition` grow-only string array unchanged. Normal writes set one complete
anchor JSON value and the existing native grow-only reading progress in the same
transaction. New documents initialize the legacy array empty and write only the
native location. There is no dual-write protocol.

Keep version, code-point offset, quote/context bounds and `interactedAt` as a Date
in public DTOs; native JSON stores its validated ISO string. The complete anchor
is atomic. Jazz chooses concurrent resume winners; application timestamps and
JSON-key sorting no longer decide current state. Reading progress still merges
to the maximum and resume can move backward. A remote observation must not scroll
an already attached reader. Failed reanchoring cannot overwrite a good saved
position until actual user interaction, as before.

Updated clients are required for edits after cutover. Finite initialization copies
the effective locally known legacy position into a still-null successor. Preserve
observed native values, including an earlier interaction time. Empty/partial
history does not persist an invented position. Later bindings may import later
known history for a still-null row. Once populated, old-client historical writes
remain stored and cannot override the observed native value during import.
Concurrent import/native writes use native conflicts; no global absence claim or
remote preflight is introduced.

Native null means no stored anchor/import yet; no clear-location product command
is added. Both the JSON schema and SQL column explicitly allow null, as required
by the installed beta.1 validator. The additive migration is
`20261125T123622-native-resume-location-dc62ea661245-42ac237edf5b.ts`.

This is a finite local import. Historical-only documents that become known after
initialization may remain native-null until a later binding imports their known
legacy evidence. There is no continuous legacy subscription or authority-wide
backfill, and an explicit new native interaction is authoritative over later
legacy evidence. This retains the partial-replica/cutover boundary used by the
other native batches without inventing persistent defaults.

## Ownership and states before effects

Extend the reader's existing initialization domain into one reader-data import,
within the existing DLF transaction owner: read library -> optional legacy
preferences -> read native document locations -> optionally read legacy arrays
for locally missing locations -> select patches -> PREPARED -> await STAGE ->
stage preference/location patches -> receipt. DLF owns acquisition, commit,
local settlement, rollback and uncertain custody. Native/current document facts
and legacy evidence are separate reads; already populated locations do not
decode old arrays.

The existing reader data region owns initialization, receipt observation and
shutdown drain before native document observation starts. Viewports already wait
for reader data readiness, so old anchors are imported before attachment. Keep
one initialization owner; collection/direct document readers expose the current
native location through the same DTO conversion and do not sort legacy history.
An initial native-null observation before reader initialization is not evidence
of an absent legacy position and cannot admit viewport writes.

The normal reader command/domain charts retain parent checks, write queue,
debounce, local/global distinction, scope admission/commit checks, drain and
rejection handling. No actor is manually started in an I/O leaf. Native JSON
observation replaces the live growing-array parser. The parser and old winner
rule remain only in the finite migration module.

## Contracts and qualification

| Contract | Enforcement |
| --- | --- |
| Anchor version, offset, quote/context bounds | Canonical `resumePositionSchema` and its encoded JSON schema |
| ISO storage and Date DTO | Shared `encodeResumePosition`/`decodeResumePosition` boundary |
| Complete-anchor conflict resolution | Native JSON column; no app timestamp/key winner in live code |
| Monotonic furthest progress | Existing native grow-only column and maximum transform |
| Same-library parent and owner access | Existing reader-domain eligibility and native document policies |
| Historical effective selection | `reader/legacy-position.ts`, finite initialization only |
| Existing native selections survive import | Select only observed null successors in the owned transaction |
| Reader readiness and no stale subscription | Existing reader data region, extended initialization and scope check |
| Shutdown/local settlement/global acceptance | Existing owned-operation and DLF transaction/receipt protocols |

`reader-preferences.ts` becomes `reader-initialization.ts`; its successful no-op
reason is renamed to the internal `READER_IMPORT_NOT_NEEDED`. The reader's
private initialization states/children now describe all reader data. Collection
queries explicitly select current columns, preserving the shared capture-metadata
graph and excluding the retired resume array. No additional live query is added.

Canonical position schemas own bounds and date encoding; native JSON schema owns
stored shape validation. Existing native owner/document policies own access.
No schema transform or application conflict resolver replaces native JSON merge.
The installed `jazz-tools@2.0.0-beta.1` declarations are authoritative; current
[column documentation](https://jazz.tools/docs/schemas/column-types) confirms JSON
is an atomic replacement but includes newer transform syntax not adopted here.

All final qualification passed on the isolated review worktree with Node
24.22.2 and pnpm 10.28.0. Refreshed `origin/main` remains included at `455b1ca4`.

| Command | Final result |
| --- | --- |
| `pnpm verify` | Vendor/format/lint, web/extension/service-worker types, Svelte zero errors/warnings, 1,023 unit tests, 34 component tests and production build |
| `pnpm test:e2e` | All 71 cases across 11 suites; no exclusion or retry campaign |
| `pnpm test:offline` | Both production builds and all 12 browser cases |
| `pnpm test:extension` | All 12 packaged cases on the first full run |
| `pnpm test:worker` | 32 browser cases and 6 native handover cases |
| `pnpm test:fake-data` | Both browser cases |

Native tests prove sequential backward resume with an older interaction time,
unchanged legacy arrays, maximum progress, Date DTO consistency, JSON bounds and
private-library access. Import cases cover empty history without invented
defaults, the effective old timestamp-selected position, preserved native edits,
later-known documents, malformed legacy refusal before staging, and bypassing
malformed arrays for already populated native rows. Native observers and direct
record readers continue to work with those malformed retained arrays.

The immutable full old-schema fixture from `a5bcd96a` is unchanged. The cold
upgrade test writes two local-only legacy observations to a persistent client,
closes its disk, reopens current with no authority/query warm-up, and imports the
effective anchor. It then makes a backward native edit, reopens the old schema
and writes a later legacy observation, and reopens current again. Native location,
maximum progress and all three legacy observations survive; the old write cannot
overwrite the observed native selection during import.

The two persistent replicas close/reopen offline before reconnecting. Real
remote-tier reads prove maximum progress and convergence to either complete
written anchor, with no timestamp-winner assumption or mixture of anchor fields.
The existing preference, organization and concurrent native-tag checks in that
campaign also pass, and both legacy position arrays remain empty for new writes.

Shutdown tests exercise the actual reader-initialization chart and shared DLF
transaction bridge during document reads, legacy reads and real local settlement.
Held read observations are explicit test seams; the selected transaction/commit
and local wait remain native. Reads drain without committing, while an issued
commit persists once and is never rolled back/replayed. Reader-owner tests also
retain initialization through shutdown, keep readiness independent of authority
acceptance, report later rejection, and refuse stale completion before opening
subscriptions.

Browser reader cases verify backward navigation with retained furthest progress,
anchor restoration across typography/navigation/reload, and remote position
arrival without scrolling the already open reader. Existing failed-anchor and
no-interaction preservation tests pass in the full unit campaign. The production
offline suite verifies exact saved paragraphs and native JSON Date decoding,
full browser restarts with both servers stopped, retained edits and reconciliation
to an independent restored profile. Partial/unanswered startup, later permission
rejection, tags, annotations and extension teardown also pass.

Final logs: `/private/tmp/clipper-resume-{final-verify,e2e,offline,extension,worker,fake-data}.log`.
Focused native results are in `clipper-resume-targeted.log` (47 passed) and
`clipper-resume-lifetime-final.log` (38 passed), under the same temporary directory.
All owned fixture listeners were drained and `git diff --check` passed. No push,
merge, production publication, deployment, data reset or SDK patch occurred.

The selected native-model replacements are complete. R02 projection measurement
and optimization is next, with R13 index benchmarking against these final query
shapes. A standalone numeric-progress migration remains deferred.
