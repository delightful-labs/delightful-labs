# Monorepo duplication cleanup

R01–R18 are complete or have an explicit retention decision below. Use native
Svelte, XState and Jazz capabilities and remove superseded implementations.
The owner requires discussion before uncertain designs or substantial new code.
Shared engineering practice belongs in [repo guidance](../../AGENTS.md), with
app-specific money, access, provider and capture behavior kept in the apps.

## Owner decisions and compatibility

- Clipper has no production data. Its data may be reset; no old-client support,
  backfill, legacy selection import or dual-write path is required. Finance financial
  rows, identity and access remain protected; the approved native-byte cleanup
  does not retain legacy attachment layouts.
- Reading position is one current scalar plus its matching validated native JSON
  resume anchor, saved together. Backward movement is allowed. Remove maximums,
  measurement histories, winner selection and decimal-string codecs; use native
  Jazz conflict resolution. See the [business model](../../apps/clipper/specs/001-jazz-clipper/data-model.md#single-saved-reading-position-owner-decision-2026-11-30).
- Native fields/memberships replace Clipper preference, organization, status,
  favorite, Trash and tag histories. Existing reader/library owners retain
  admission, observation, local settlement and shutdown.
- Finance retains issued writes with unknown outcomes. A deadline, failed wait or
  detachment is neither rollback nor permission to replay. Multi-write unlink and
  deletion retain their staged recovery behavior.
- On December 1 the owner approved ordinary name rules for new restore targets:
  trim padding and reject all-whitespace labels. Preserve existing rows, source
  archives and archived source-history bytes. The released fixture's
  `  exact tag  ` becomes `exact tag` only in the target.

## Review dispositions

| ID  | Resolved concern                                                       |
| --- | ---------------------------------------------------------------------- |
| R01 | Compose native Dialog behavior with caller handlers.                   |
| R02 | Reuse unchanged Clipper article projections.                           |
| R03 | Remove obsolete revision storage; keep live note/draft behavior.       |
| R04 | Reuse transaction owners; retain domain-specific bank retention.       |
| R05 | Give overview filters one Worker owner.                                |
| R06 | Share component-owned file/reset and Blob URL resources.               |
| R07 | Use the existing exact bigint money formatter.                         |
| R08 | Use 21 explicit public extension imports with packed verification.     |
| R09 | Store Clipper state directly in native Jazz fields.                    |
| R10 | Compose runtime contracts; use generated row types.                    |
| R11 | Enforce canonical writes and authority amount bounds.                  |
| R12 | Remove incidental causal state, histories and obsolete migrations.     |
| R13 | Retain justified indexes; require evidence before additions.           |
| R14 | Share typed transfer dispatch and cancellation.                        |
| R15 | Share editor link/unlink/delete attachment lifetimes.                  |
| R16 | Remove unused tracking; retain receipt/recovery ownership.             |
| R17 | Use the shared IndexedDB AccountStore in both apps.                    |
| R18 | Share native Worker/channel/listener release; retain app close policy. |

R04 consumers are Check, independent transactions, bank mapping, transfer
create/link, sample data and profile-link repair. Retention keeps its domain
owner and uses native confirmation timeout. R15 returns the actual result plus
current/replaced/closed intent; the editor keeps eligibility, feedback and
navigation. R18 uses the existing DLF broker export; commands, admission,
deadlines and close decisions stay with the existing app owners.

Runtime parsers at Worker/HTTP, textual form and released archive boundaries remain
necessary; Jazz-generated TypeScript does not validate untrusted runtime data.
Named transforms validate application writes, not arbitrary-client authorization.
All 29 Finance stored declarations retain their column types, optionality, enum
order and relations, and the migration chain is unchanged. No universal schema
adapter, second SDK/session owner, new dependency or SDK patch was added.

## Qualification

### Machine-owned localization boundary

The shared [localization guide](../../.agents/guidance/localization.md#ownership-and-translation)
owns translation placement for both apps and the libraries. Existing state
metadata selects feedback; machine-side selectors resolve consumer localization
bindings before publishing worker views. Translated view data is transient and
does not enter durable operation status, financial rows or persisted snapshots.
Presentation receives strings and accessibility/severity data, with no translation
callbacks or message-key resolution.

Scoped forms retain their current states, events, readiness, validation, submission
and drain ownership. Their selectors publish selected feedback and retry labels.
Recovery states select feedback and reveal/retry labels while retaining the
existing sensitive-data lifetime. Sharing keeps its generic operation owner and
consumer-private catalogs. Classification and Clipper tag management prepare named
row-action labels before passing rows to DUI's shared TagManager. These changes
reuse existing copy and do not authorize new wording or localization dependencies.

Finance sharing and invitation entry, classification, scoped-form feedback,
profile labels, authentication feedback, bank setup/logs and transfer feedback/
controls now publish translated text before rendering. Classification completion
values carry semantic actions instead of catalog keys. The bank setup states own
instructions and the next-action label, removing Svelte's state-to-copy branch.
Clipper's library/search/filter/capture/import/tag-management and extension sign-in
controls use the same ready-text boundary. Settings-only extension headings are
prepared at bootstrap, without introducing a workflow for static copy.

The worker form schema strips internal feedback descriptors and recovery
capabilities. Its explicit generic Zod output contract preserves strict packed
consumer declaration checking. Form bindings remain consumer-private; neither app
exports a message registry to Svelte. Translated rows use the current visible
catalog: deleted categories are excluded, including their names in tag details.

This qualifies the named workflows and shared consumers, not a repository-wide
claim that every older static label is converted. Existing Finance transaction/
account/workspace fields and Clipper reader/annotation/application-shell labels
still contain direct translation calls. They remain migration work under the
same monorepo rule; they are not app-specific exceptions.

Local qualification for this conversion:

| Area | Verified coverage |
| --- | --- |
| Local First | 1,499 unit/model cases; source/library checks; strict packaging and all packed consumers, including native workers. |
| Finance | 1,995 unit/native cases; application/service-worker/browser-test types; nine component browser cases and the complete two-session sharing flow. |
| Clipper | 1,014 unit/native and 40 component cases; web/extension checks; all 12 packaged-extension browser cases. |
| UI | 131 unit cases, seven TagManager browser cases and source checks. |
| Other consumers | Website source checks and 152 tests; EPUB source and packed-consumer types. |
| Cross-project | All 26 tooling tests, guidance discovery in six contexts, workspace links, touched-file formatting and whitespace checks. |

The first final browser campaign exposed an obsolete direct-mount classification
fixture still supplying label callbacks. The fixture now supplies the typed ready
row/text contract; all nine cases pass without weakening assertions. Clipper's
first campaign served an older optimized recovery component despite current source
and packed output. Removing only the isolated checkout's Vite cache restored the
matching implementation; the fresh packaged-extension campaign passes. No Vite
configuration or timeout was changed. Hosted CI and production acceptance remain
separate from these local results.

### Earlier cleanup qualification

Results are local and apply to their recorded batches; hosted CI and production
acceptance are separate. Latest main `455b1ca4` is included. R10/R11 is commit
`b1889600`; combined R15/R18 is `d5783db9`.

| Area                 | Verified coverage                                                                                                                                                                                          |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local First, R15/R18 | Full verification and packed consumers; 1,378 unit/model and 60 native IndexedDB cases.                                                                                                                    |
| Finance, R15/R18     | App/service-worker/test types, 1,935 unit/native, 69 Worker cases, 12 transfer/editor browser cases and four permission/cold/rejection cases; production builds.                                           |
| Clipper, R15/R18     | Types/lint, all 21 packed exports, 1,000 unit/native, 34 component, 31 Worker, six handover, 71 web, 12 packaged-extension and 12 production-offline cases; web/extension builds.                          |
| Finance, R10/R11     | 64 affected browser cases; both released alpha.59 backup versions also pass explicit byte-for-byte source-payload comparison. Native cases cover legacy auth/reads, rollback and raw-client amount denial. |
| Earlier shared UI    | 131 unit, 34 application browser, 19 image/file Storybook cases; Dialog native/fallback/caller-event coverage and affected consumers.                                                                      |
| Cross-project        | Consumer types, formatting, generated-schema freshness, injected identities, packed exports, six-context guidance and whitespace checks in their affected batches.                                         |

The first R15/R18 Finance browser campaign exposed a stale test-only Worker
construction injection and was stopped. Its replacement fails at build time if
that boundary drifts; the rebuilt campaign passes without changing timeouts or
assertions. R15/R18 changes runtime by +266/−268 (net −2).

The earlier R08 extension campaign passed 11/12 and timed out on the first toolbar
bar in the successive-tabs case. A diagnostic passed and a fresh full campaign
passed 12/12; the cause remains unexplained. The R15/R18 full extension campaign
also passes. Do not describe this as an implemented native intermittency fix.

The file/reset adapter retains a measured pinned-Svelte bind:files reset
limitation. Finance's attachment fixture waits for authority-visible link removal;
optimistic local absence is insufficient for a remote permission assertion.

Detailed per-batch designs, line counts, investigations and qualification remain
in the [pre-cleanup Git record](https://github.com/delightful-labs/delightful-labs/blob/d5783db9/specs/005-code-quality-jazz-adoption/spec.md).
The rejected broad implementation remains at `868994ec`; it is provenance, not
permission to restore its frameworks or speculative compatibility code.

## Documentation and test maintenance

Active engineering guidance and localization profiles live in `.agents/guidance/`.
The [record index](technical-records.md) locates retained technical records under
their owning specs; app business requirements and package public contracts remain
with their owners. Executable probes/evidence stay beside their owning tests.
Feature selectors are unchanged. Dated SDK experiments remain historical evidence,
not instructions to rebuild superseded layers. A 929-line copied migration backlog
was removed from the session resource record; its distinct evidence and full Git
provenance remain. All 444 Markdown files pass the local link/anchor audit, repairing
61 pre-existing failures without duplicating obsolete source files.

The subsequent file-placement cleanup follows the user's explicit direction to
remove every repository `docs/` directory. It relocates 163 records and evidence
files into agent guidance or owning specs, including the historical test-app
record previously beside its fixture. Finance's superseded bootstrap scratchpad
is removed; its formal MVP spec and plan remain authoritative. Links, live
guidance-disposition targets, reproduction fixture paths and the Spec Kit task
template follow the new locations. Historical source inventories and immutable
Git links retain their original provenance. No feature selector changes.

The guidance check now rejects `docs/` paths for any file type and misplaced
Markdown, checks local links across all Markdown records (including wrapped
labels), and always runs in CI for Markdown-only changes. Root agent guidance
requires updating existing records and prohibits standalone scratch/progress
reports. READMEs and existing agent/GitHub/Storybook tooling retain their roles.

Native Finance tests share one disposable tenancy/ledger fixture and accepted
admin seed. Lifecycle coverage retains distinct interruption traces and
operation-error variants; all three editor operations remain covered in browsers.
The first cleanup removed two redundant payload-by-interruption variants.

The next cleanup replaces 23 hand-written Promise helpers and two inline resolver
blocks with native `Promise.withResolvers()` across 24 test files. All 1,339 existing
assertions and scenario names are unchanged; no production source or dependency
changes. Fresh checks pass: Finance app/test types and 1,933 unit/native cases;
Local First types/lint and 1,378 unit/model cases; Clipper types/lint, 1,000 unit/native
and 34 component cases. Six-context guidance and all 23 repository tooling cases
pass after relocation. No browser/runtime behavior was changed in this maintenance
pass; prior native/browser qualification remains recorded above.

Jazz beta.7 adoption is tracked in the [SDK upgrade spec](../005-jazz-beta-upgrade/spec.md#beta7-adoption--december-1).
The [native attachment cleanup](../005-jazz-beta-upgrade/spec.md#native-attachment-bytes-implementation)
removes manual part storage across upload, replacement, previews and backup/restore.
The owner selected table removal with native generated history; no permanent legacy
reader or actual database reset is included.

## Follow-up status and coverage audit

The [December 2 spec audit](spec-audit.md) inventories every feature area, records
confirmed status/ownership drift and identifies genuine remaining product and
qualification work. Shared native fixture setup preserves per-suite authorities
and domain assertions; similar tests at different runtime boundaries are retained.
