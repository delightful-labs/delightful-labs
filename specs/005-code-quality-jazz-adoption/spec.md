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
owns this rule for every app and package. Machines select and translate text that
changes with workflow state or outcome, including progress/failure feedback and
changing actions such as Save / Saving / Retry. Their selectors publish ready
text. Svelte renders those messages without reconstructing them from status keys.

Static labels may translate directly in Svelte. Field labels, headings, navigation,
ordinary actions and record-name/count interpolation need no application-wide copy
dictionary, copy-prop chain, worker schema or load/composition wrapper. Reusable UI
controls still accept caller labels when those are their natural public API.
Private catalogs remain private; no new strings, locale singleton or translation
framework is introduced.

The owner's December 14 clarification supersedes both the broad conversion at
`d05ce45b` and the extra presentation composition at `21bf33f1`. Removing fixed
labels from machines did not justify routing them all through separate helpers.
The blanket Svelte catalog-import audit and its rejection tests are removed;
shared guidance and normal type, native and browser tests remain in CI.

Finance's common control-label schema, lookup guard, view composer and copy-prop
chains are removed. Feature controls, image/cropper labels, navigation and page
headings call their own catalog at rendering sites. Existing machine-selected
form feedback, account/archive outcomes, setup panels, startup results and update
actions retain their owners. Classification's worker report retains form outcomes;
authorized category/tag records already accompany it. Svelte binds the shared
TagManager's named-action functions without a second row/translation catalog.
The existing Finance profile components bind their own static copy to shared views;
sharing compositions receive their natural caller labels.

Clipper's library, reader, annotation, account and extension controls use the same
boundary. Fixed library/account view wrappers, shell label context and static load
results are removed. The worker still selects changing article actions and workflow
feedback. Scope withdrawal continues to clear feature data and user-owned names.

Recovery's machine returns selected feedback and Show / Retry; its reusable view
owns static labels with optional consumer overrides. The extra
`recovery/presentation` export/composer and its Vite prebundle entry are removed.
DUI's tag-input machine retains idle → clearing → announced and cancellation of
superseded announcements. Its ordinary static label props are separate from the
machine; no custom feedback-view wrapper is required. Both apps use this same API.

Retained backup/restore controls still wait for the worker's existing route
acknowledgment before accepting commands. The strengthened native view-delivery
barrier tests and strict session/selection/lease guards remain intact.

Qualification at `c43577f4`, before the December 15 review:

| Area | Verified coverage |
| --- | --- |
| Finance | Source/service-worker and browser-test types; all 1,995 unit/native tests, 272 application/authentication/permission/workspace browser cases, nine component cases and the complete two-session sharing flow. |
| Clipper | Web/extension types, lint and full formatting; all 1,014 unit/native tests, 40 component cases, 77 web cases from an empty optimizer cache and 12 packaged-extension cases. |
| Local First | Full source check, strict package and packed consumers including native workers; all 1,499 unit/model tests and 63 Storybook browser cases, including live wording overrides. |
| DUI | Source check, package, lint and full formatting; all 134 unit/model tests and 21 TagInput/TagManager browser cases including mobile WebKit. |
| Monorepo | Shared guidance/link discovery in six contexts and all 26 retained tooling tests, including the CI selection and generated-message checks. |

Catalogs, lockfile, SDK pins, timeouts, retries and worker counts are unchanged.
The old static-label assertions follow their new component/public contract; native
workflow, authorization, offline, focus, announcements and navigation assertions
remain. Finance's whole-tree formatter has unchanged baseline failures; changed
files pass without reformatting unrelated README/research/generated metadata.
Hosted CI is separate from these local results. Earlier results below apply to
their recorded commits, not these changes.

The follow-up CI run exposed a separate native account-founding integration bug.
Finance passed its endpoint-based storage namespace as Jazz's explicit legacy
`scope`. In Jazz `2.0.0-beta.9`, an explicit scope preserves accounts founded under
a legacy app ID and skips backend app-ID discovery. The worker now receives that
legacy scope only when it is configured for the external endpoint. Endpoint-based
sessions omit the native scope so Jazz owns discovery; the existing account-store
namespace and selection key remain unchanged. No storage reset, retry layer or
additional session owner is introduced. The flag/refresh browser test now observes
the native founding request as well as retained identity and seeded records; the
new discovery assertion failed before the fix and passed afterward.

Follow-up local qualification passes source/service-worker and browser-test types,
all 1,995 unit/native tests, the exact 56-case CI workspace project, the separate
74-case workspace-focused suite, all four seed/debug combinations, seven native
cold-start/offline cases and the complete real-auth two-session sharing flow.
The legacy endpoint cases retain their configured app scope. Changed-file
formatting, whitespace and six-context guidance discovery also pass. Hosted CI
must qualify the follow-up commit separately.

The December 15 review compared all 145 Svelte files changed at `c43577f4` with
the PR base and followed their matching machine selectors, worker contracts,
catalog bindings and tests. It found incomplete removals from the earlier
conversion: form Close/Cancel/Retry fields and a label-based rendering gate;
startup/workspace retry and select labels; worker copies of transaction totals,
page/row descriptions, category/tag actions, image labels and reading percentages;
fixed-label prop chains; and unused route subscriptions. Those are removed.
`FormModal.svelte` is identical to the PR base. App-owned static controls translate
locally, named-record interpolation uses existing data, and the existing shared
TagManager label functions resolve the current row name. Its current-row deletion
and access guards remain intact. State-selected messages and changing actions
retain their machine owners. Import/format-only component changes are restored to
the base to keep the review focused. No catalogs, data permissions, SDK ownership,
storage keys, timeouts or retry limits change in this correction.

Completed local coverage for this review includes all source/service-worker and
test types; Finance's 1,994 unit/native cases; Clipper's 1,014 unit/native, 40
component, 77 cold-cache web and 12 packaged-extension cases; Local First's 1,499
unit/model and 63 browser cases plus packed consumers; and DUI's 134 unit/model
and seven TagManager browser cases. All ten standalone Finance component cases
pass, including a new check that fixed sample controls remain visible and disabled
before runtime feedback exists. The obsolete worker-label projection test is
removed; native rename, archive/restore, deletion and access-withdrawal checks
remain. Shared-library packaging, formatting/lint, links, six-context guidance
discovery and all 26 monorepo tooling cases pass.

The first full Finance browser run passed 269 cases and failed three final backup
cases. Its first failure was a native metadata-read failure before the intended
fixture commit fault; all three cases then passed unchanged against a fresh
disposable backend. Full-sequence replay and hosted qualification are tracked on
[PR #65](https://github.com/delightful-labs/delightful-labs/pull/65); isolated success
is not evidence that the first whole-run failure was fixed. Backup assertions,
native release/route barriers, worker counts and timing remain unchanged.

Historical qualification for the earlier conversion follows; it is not evidence
for subsequent changes.

Local qualification for the first conversion at `cc302a6a`:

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

Local qualification for the remaining-label conversion (2026-12-14):

| Area | Verified coverage |
| --- | --- |
| Finance | Application/service-worker/browser-test types; 1,995 unit/native cases; 69 native worker-binding cases across Chromium, Firefox and WebKit; 142 owner cases rerun after final cleanup. The 272-case application campaign passed 271 cases; the corrected category fixture and its full six-case suite then passed. All nine component, 19 production update/offline/provider-worker cases and the complete two-session sharing flow passed. |
| Clipper | Web/extension checks, lint and formatting; 1,014 unit/native and 40 component cases; all 77 web, 12 packaged-extension and 13 production-offline browser cases. |
| Local First | Library/source checks; 1,499 unit/model cases; strict package build and all packed-consumer checks, including native workers. |
| UI | Source checks and 134 unit cases, including 100 generated announcement sequences bounded to 30 commands; all 21 TagInput/TagManager browser cases, including mobile WebKit. |
| Other consumers | Website source checks and 152 tests; all shared library builds, including EPUB. |
| Cross-project | All 28 tooling tests, guidance discovery in six contexts, workspace links, touched-file formatting and whitespace checks. Runtime catalog-import audit passes for all three rendering source trees. |

Native browser coverage caught missing transfer-label forwarding and sample
controls disappearing while startup or scope replacement was pending. Both now
receive complete owner-prepared views. Category fixtures assert the existing
Expense default and report only the invalid name; tag validation retains the
approved name-field wording. The tag stories bind machine logic in native Svelte
snippets because Storybook args must remain serializable. The final browser runs
qualify focus, drafts, announcements, update retry, offline restarts and sharing
without changing timeouts or the application's persistence/authorization policy.
Catalogs, lockfile and SDK pins are unchanged. Hosted CI and production acceptance
remain separate from this local qualification.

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
