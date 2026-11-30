# Combined review continuation

The owner explicitly authorized completing all remaining review items, including
implementation and tests, without intermediate reviews while away overnight.
This supersedes the local per-batch review gate for this continuation only.
Keep designs and qualification recorded per item and present the combined work
for review afterward. Existing bank changes remain preserved. No further commit,
push, deployment, third-party dependency, catalog change or destructive data
cutover is selected by this authorization.

## Execution order and completion ledger

- Completed before this continuation: R02, R03, scoped R09/R12, R13 and R17;
  the first R04 transaction consumers and the bank mapping batch are preserved.
- Implemented here: remaining R04, R14–R16 transfer ownership; R18 shared native
  application host; R08 supported Clipper exports; R01/R06 native UI resources;
  R07 exact money internals; R05 explicit scoped filter ownership; remaining
  R10/R11 canonical contracts, transforms, restore preflight and authority bounds.
- Retained with evidence: staged unlink/delete recovery, general currency versus
  account currency, explicit runtime DTO/backup validators, native progress codec,
  current indexes and plain-string stored fields requiring separate migrations.
- Combined qualification is complete. All scoped requirements have an implemented
  or justified retained disposition. Changes remain uncommitted for owner review.
  The final qualification below supersedes the historical per-batch counts.

## Final qualification — 2026-11-26

| Area                            | Final result                                                                                                                                                                                                                                                      |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DUI                             | Format/lint, zero type diagnostics, package/publint, 131 unit/model cases, 35 native browser cases, 195 Storybook cases passed; 13 existing platform-specific skips.                                                                                              |
| Local First                     | Full `pnpm verify`: format/lint/types, 1,405 unit/model cases, package/publint, packed/public consumers, 60 native IndexedDB cases and Storybook build passed.                                                                                                    |
| Finance static/native           | Format, Svelte/TypeScript/service-worker/browser-test types, generated Jazz freshness and scenario selection passed; 1,932 unit/native and 69 Worker-binding cases passed.                                                                                        |
| Finance application browsers    | 271 unique scenarios qualified: the broad run passed 268/271; the corrected avatar and two explicit legacy-name expectations then passed in a 10-case affected campaign. Product implementation was unchanged between those runs. No failed scenario is excluded. |
| Finance presentation/production | Nine presentation cases, the canonical same-origin production build, 19 PWA/cold-start/emitted-worker cases and seven stalled/offline startup cases passed.                                                                                                       |
| Clipper static/native           | Full `pnpm verify`: vendor/format/lint, web/extension/service-worker types, all 22 packed exports/private-path refusal, 1,031 unit/native, 34 component cases and production build passed.                                                                        |
| Clipper runtime                 | All 71 web cases across fresh per-spec backends, 32 Worker browser cases, six native handovers, 12 packaged-extension cases, two fake-data cases and 12 two-build production offline cases passed.                                                                |
| Workspace                       | Injected peer identities, guidance discovery in all six contexts, 23 CI/guidance tooling cases and diff whitespace checks passed.                                                                                                                                 |

Finance's 271-scenario qualification combines the broad campaign with the
explicitly corrected affected campaign; it is not represented as a second single
all-green broad run. Archive source fixtures/bytes, all other financial equality
assertions and avatar behavior assertions remain unchanged. Root tooling and
browser checks use disposable data/profiles; protected user listeners on
5173/5186/5188 retain their original PIDs. There is no production publication,
deployment, third-party dependency change or destructive data cutover.

The machine-readable [qualification record](evidence/overnight-qualification.json)
records commands, counts, baseline revision and the uncommitted source fingerprint.
The only lockfile change is the first-party extension-to-web workspace link.

A known intermittent annotation remove/re-add failure was observed in the first
Clipper campaign. It was previously reproduced on unchanged main. Fresh targeted
and full annotation traces passed, then all 71 cases passed uninstrumented. Its
cause remains unconfirmed; no annotation assertion was weakened and no recovery /
retry layer was added to hide it. Keep that baseline limitation visible during
combined review; passing this campaign is not a claim that the intermittent bug
was fixed. No temporary diagnostics remain in application or test source.

The material intentional behavior changes in this batch are consistent canonical
name/byte validation on supported writes, trimmed target names on explicit
restores (source archives remain exact), authoritative minor-unit bounds, and
precise local-versus-tracking failure facts. New runtime infrastructure is limited
to the shared native host and the already-designed ownership capabilities.

## Scoped dispositions for combined review

| Item | Final implementation or retained decision                                                                                              |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------- |
| R01  | Dialog composes caller handlers and preserves native/fallback cancellation.                                                            |
| R02  | Prior worker/library projection work retained; measurement limits documented.                                                          |
| R03  | Native text is the active note-content owner; historical rows remain untouched.                                                        |
| R04  | Check, independent transaction, bank mapping and transfer create/link share DLF transaction ownership.                                 |
| R05  | Worker owns overview filters; explicit scoped initialization and user patches replace effect feedback loops.                           |
| R06  | Component-owned file/reset and Blob URL helpers share native cleanup.                                                                  |
| R07  | One exact bigint formatter serves both public money contracts.                                                                         |
| R08  | Extension consumes 22 explicit packed-tested Clipper exports.                                                                          |
| R09  | Selected fields use native enums/arrays/validated JSON; progress codec and migration-sensitive stored types retain documented reasons. |
| R10  | Canonical scalar/enum composition and generated database types; runtime DTO/form/backup validation remains explicit.                   |
| R11  | Named write transforms, restore preflight and authoritative financial amount bounds have separate proven responsibilities.             |
| R12  | Prior native preference, organization, tag and resume replacements remain the single active value owners.                              |
| R13  | Measured workloads retain current indexes; speculative additions remain deferred.                                                      |
| R14  | One typed transfer execution child; queue/scope/domain policy remains in its owner.                                                    |
| R15  | One editor attachment child shares active/replacing/closing intent and actual result drain.                                            |
| R16  | One observer identifies/tracks/waits the original issued write and retains uncertainty.                                                |
| R17  | Both apps use the shared IndexedDB account-store owner with their own identity namespaces.                                             |
| R18  | Both apps use the shared native application Worker host; domain protocols remain app-owned.                                            |

Review the financial ownership/custody changes together with their failure and
scope tests, then the common host with both app bindings. Review canonical write
behavior alongside [the enforcement map](canonical-contracts.md) and restore
compatibility evidence. UI helpers and controlled filter changes are independent
of the selected native data-model migrations. No new application supervisor,
validation registry, automatic write replay or broad schema conversion is added.

Each implementation batch records actor/resource ownership before effects,
updates affected assertions before running, and qualifies native/browser behavior
where relevant. Use the isolated review checkout and pinned Node/pnpm/SDK versions.
Preserve protected user listeners and data, and run app generation/builds before
its browser server. Broaden coverage for actual shared changes rather than repeat
unaffected campaigns after every private edit.

## R16 design, recorded before implementation

One Finance issued-write child takes an already-issued native handle, operation /
transfer identity and optional existing tracking callback. It never issues a
mutation, commit, rollback or replay. Its states own identification, then tracking, then local settlement. A failed
ID or tracking callback routes through the same required native wait. Consumer
tracing establishes tracking-before-wait ordering; that order is retained rather
than starting a parallel wait before the tracking callback. Final output reports tracking evidence and
local durability independently, including both errors if both fail. Metadata
failure with confirmed local durability is not unresolved native persistence.

Create/link/unlink/delete invoke this same child. Parent charts retain admission,
write selection/issue, pre-issue cancellation, interruption priority, marker-clear
versus final-delete phase and recovery/navigation. After a metadata failure they
stop before selecting another destructive phase, while preserving the actual
settlement evidence. Existing tracking callbacks move from fallible queued
synchronous actions to an invoked leaf with an error transition.

Finance's existing database-lifetime native custody store gains an issued-write
variant rather than another registry. A narrow native custodian retains the exact
handle and issued identification/wait promises on stop/error or uncertain output.
Only a fully tracked, locally durable result clears this custody. It does not
pretend actor stopping cancels a native write, and performs no automatic recovery.
Keep source/typed outputs compatible with the later shared transaction owner;
that owner must invoke this observer rather than hide a manually started actor
inside a promise leaf.

Coverage: all metadata/native-wait combinations and ordering, no repeat write,
interruption after issue, forced-stop custody, callback throw, late completion,
phase-one success followed by phase-two failure, existing native policy and
scope-drain tests. Parent test observations follow native calls, not removed
private state paths. Preserve existing successful results and exact local/global
meaning; document additive failure settlement facts for already durable writes.

R16 targeted status: 73 observer/parent/form/scope-drain cases pass, including the
existing track-before-wait assertions. Three native cases pass (two new actual
Jazz handle observers and existing full-policy transfer deletion). Tracking failure
with known local durability is now a precise unavailable/local result; form
mapping preserves that evidence. Full runtime qualification will follow the
combined transfer adoption so it verifies the final owner tree.

## Remaining R04 transfer composition design

A public DLF contract gap remains: persistLocal is a promise leaf and cannot own
Finance's identify/report/wait actor without manually starting an actor in that
leaf. Add an optional write-observer spawner to the existing domain controller.
The controller owns its observer beside the domain child, passes the exact issued
handle and admitted attempt, and resolves the existing native persistence request
from the observer's local settlement. The native transaction owner retains its
existing commit/rollback/uncertainty policy and custody; no second chart is copied.

The controller's private settle request uses the already admitted attempt/port.
Its optional observer output separates local settlement from a metadata error.
Return metadata error as additive domain observation evidence, without claiming
native persistence failed when it succeeded. Default STAGE-only domain consumers
and native single-leaf persistence remain unchanged. An observer crash rejects
the pending native persistence request; its owned custodian retains native work.

Create/link use the existing DLF owner plus their own preparation/staging domain
children and the R16 write observer. Their existing pre-commit result/refusal and
interruption mapping stay Finance-owned. Unlink/delete keep their explicit
partial multi-write recovery; each issued phase still uses the R16 observer.
The contract must use supported types/spawn/invoke APIs, not SDK/XState patches,
mutable domain fields on transaction handles or a promise bridge starting actors.

Preserve Finance transfer cleanup behavior explicitly: a narrow immutable
`cleanupAfterIssue: 'retain'` capability selects custody instead of rollback after
commit issue or a failed local receipt. Existing workspace/bank cleanup remains
the default; pre-issue transfer refusal and cancellation still roll back. The
shared chart owns this decision and retains the exact native receipts.

## R14 design, recorded before implementation

One Finance execution child takes one admitted typed transfer request and returns
one correlated response. Four typed financial invocations remain explicit;
common interruption forwards SHUTDOWN to the active child and awaits its actual
completion. It adds no native-resource owner or retry mechanism. The queue owner
retains workspace/generation admission, queued cancellation, scoped drain
classification, finite outcome aggregation and recipient delivery. It invokes
one execution child and shares admission/cancel handlers across operations.
Qualification retains typed correlation, queue order, scope replacement and
unresolved drain semantics; native calls replace removed private branch paths.

## R15 design, recorded before implementation

An editor attachment child owns the already shared request actor for the full
link/unlink/delete lifetime. Its active/replacing/closing states record intent;
replacement sends shutdown once and waits for the exact correlated response,
while shutdown supersedes replacement. Completed output includes selected intent
and the original typed financial result, including uncertainty/partial facts.
Request actor failure becomes a finite unresolved result with that intent so a
parent drain cannot strand. Parent eligibility, confirmation, feedback and
navigation remain in the editor. No new financial mutation/custody owner is added.
Each activation has the request actor's unique session identity; the editor's
scope generation still rejects stale observations across A → B → A. A replacement
always suppresses the retiring activation's feedback, even after returning to A.

## Transfer ownership implementation and interim qualification

R04 create/link now use DLF's sole transaction lifecycle, Finance-owned domain
preparation/staging children, and the R16 observer. Related native reads all issue
and drain before preparation failure permits rollback. Typed parent-owned spawn
is used for per-database bound transaction logic: the pinned runtime accepts a
dynamic invoke factory, but its published invoke declarations do not type that
factory. No runtime/declaration patch or assertion is used. The adapter explicitly
stops its retained child on exit and forwards graceful interruption before exit.

R14 has one `executing` invocation in the queue owner. The execution child retains
four explicitly typed financial invocations and wraps each result once. Scope,
queue cancellation, native admission and finite drain aggregation remain in the
original owner. Existing DLF owned-operation is not inserted: the financial
children already own exact native resources, and the queue owner already waits
for actual terminal execution. Another custody owner would duplicate responsibility.

R15's shared attachment child owns active/replacing/closing intent around the
existing request actor. Final-state outputs carry intent and original settlement.
Request failure is a finite unresolved completion with the same intent. The
editor retains financial interpretation and presentation; there is no additional
native financial actor. Thirteen added cases cover all three operations and all
three intents, request failure during replacement, and distinct old/new A IDs.
The secondary full marker-clear extraction is retained in parent charts: unlink
and deletion select different final destructive writes and recovery payloads.
They share every issued-write observation without an additional coordination actor.

| Qualification of current transfer tree                     | Result                                    |
| ---------------------------------------------------------- | ----------------------------------------- |
| DLF format, lint, Svelte/TypeScript                        | Passed, zero diagnostics                  |
| DLF complete unit/model suite                              | 1,384 passed                              |
| DLF packaged/packed consumers, including optional observer | Passed                                    |
| DLF IndexedDB browser/account-store suite                  | 60 passed                                 |
| DLF Storybook build                                        | Passed                                    |
| Shared packages rebuilt / injected copies synced           | Passed                                    |
| Finance transfer/observer/native selection                 | 89 passed                                 |
| Finance editor/attachment/scope-drain selection            | 43 passed                                 |
| Finance Svelte, TypeScript and service-worker checks       | Passed, zero diagnostics                  |
| Finance complete unit/native suite                         | 1,897 passed                              |
| Finance complete browser campaign                          | Interim campaign; see final qualification |
| Clipper shared-contract/runtime regression campaign        | See final host/shared qualification       |

The earlier provisional native-observer run alone did not type-check actual
row-returning Jazz `WriteResult.wait`: the common narrow contract now accepts
`Promise<unknown>`, preserving native row values without claiming a void SDK API.
The final complete Finance checks and suite above cover this corrected contract.
Native unknown commit/local receipt results remain unresolved; tracking failure
with known local persistence retains that precise evidence. No result implies
remote acceptance from a local receipt.

## R18 investigation and design before effects

Both Window clients construct one application Worker, two broker channels, bind
message/error/connectivity listeners, post initialization, retain transport after
fault, and release on actual app closure. DLF already owns broker control and
finite channel/request/host-close protocols; those are retained rather than
replaced with invented request acknowledgements for streaming app views.

Add one typed native application-host actor in DLF. It owns Worker/channel/native
cleanup acquisition, selected initialization/post/close calls, attached versus
faulted/draining delivery, original control receipt admission and native release.
Apps bind construction, initialization payload, message classification/handling,
close command and finite failure mapping. App command/view unions, scope revisions,
private request ports, pending financial/annotation work and session closure remain
local. Finance starts this root at its actual Window boundary; Clipper invokes it
under its existing client owner, replacing the old resource callback.

The native custodian registers each acquired handle immediately; partial binding
failure attempts every acquired cleanup, including channels and Worker. An issued
initialization or posted command is never replayed. Fault/drain/detach refuses new
data sends and suppresses feature delivery while keeping close control live.
Only a decoded genuine app close (including existing acknowledged navigation)
permits release. Neither a deadline nor forced stop is closure proof. Exact native
handles and pending transferred ports hand off to the containing client's custody
on forced stop or failed disposal; this is per-host custody, not a global registry.
Cleanup attempts all registered disposers and reports failure separately from
session closure; it cannot claim closed if native release fails. Unaccepted ports
are closed and malformed port envelopes cannot acknowledge closure.

Coverage must include partial acquisition, initialization/post failure, native
fault, delivery failure, refused sends after detach, late close, independent broker
control preservation, all cleanup failures, forced-stop custody, old/new host scope
isolation, and packed consumer/native browser proof in both apps. Existing app
close timeouts remain failure observations, never permission to terminate.

The first complete transfer browser invocation finished with 269/270 passing. The
attachment-policy assertion expected an immediate local-first read to hide file
metadata after the app awaited only local link deletion. Its unchanged isolated
case passes against the same prebuilt source. The native removal leaf confirms
local durability, while its authority-dependent file visibility can converge
later. This is recorded as a local/authority timing investigation for the R11
qualification map; no production policy or assertion has been weakened. That interim run did not cover the final host or the presentation suite. Both
are covered by the final qualification above. The first R18 library run preceded
control/post-evidence additions and is historical evidence, not the final pass.

R18 implementation: Finance starts the shared native host at its Window boundary;
Clipper invokes the identical host under its existing pending-command/render
owner. Their superseded native construction/listener/release callbacks are removed.
Native cleanup is registered at acquisition, and post receipts distinguish posted,
unknown and refused. Private Finance recovery queries close their unclaimed reply
ports on refused/unknown posts. Finance decodes its canonical reply schema once
and passes normalized data to handlers. Domain/session close protocols, broker
control, finite private request channels, pending requests and scope admission
remain local/existing DLF responsibilities. Acknowledged navigation/reload control
survives data faults. Acquisition failure with confirmed partial release is
`unavailable`, so its caller can close without waiting for a nonexistent session.

Initial focused checks: 17 DLF host cases, six Finance binding cases, seven Clipper
binding cases and all 34 Clipper component cases pass. Both existing app type
checks passed before the final acquisition adapter cases; the final checks and runtime campaigns above cover that refinement. Existing fake Worker fixtures now emit actual
MessageEvents with native `ports`, preserving meaningful transport assertions.
A shared asset resolver is used by Finance unit tests so they load the same
supported broker URL binding as its application and worker proof builds.

## R08 design before implementation

Use the existing private `@delightful-clipper/web` workspace package as the Clipper
owner of explicit supported source exports. Its shared domain/runtime modules
already contain the canonical implementations; moving or copying the entire
schema/worker graph would add migration/SDK-identity risk without a second owner.
Declare a narrow explicit subpath map (no wildcard), including the application
composition, domain validators/types, localization, native account/store binding,
readiness/library workflows and worker entry capabilities actually used by the
extension. Keep implementation-relative imports inside the producing package.

The extension adds an ordinary first-party workspace link and consumes those
exports. No third-party dependency, SDK version, catalog text or account/capture
behavior changes. Packed files are restricted to source modules, excluding test /
server fixtures and generated deploy output. Remove the obsolete extension web-env
alias if the supported graph builds without it. Do not expose SvelteKit-only
components, server handlers, app routes or private test helpers as shared APIs.
Qualification checks production extension imports, rejects unexported source
paths, resolves every packed public entry, builds a packed browser consumer and
both apps, and preserves actual extension sign-in/capture continuation, native
worker/account lifetime, offline readiness and coherent generated Jazz bindings.

R08's actual extension adapter posts a private bootstrap before returning its
Worker. This exposed a necessary R18 acquisition contract gap after the first
qualification: the shared open leaf now supplies immediate Worker/cleanup
registration. Extension factory bindings use it before fallible private-port
bootstrap. Private port disposers are registered immediately; the adapter's
post-close callback runs only after genuine domain closure and successful native
release, never during failed pre-initialization acquisition. Both control receipts
and physical release retain their previous ordering. The new native regression
throws before the factory returns and proves the exact primary Worker and private
ports are released. Final DLF/consumer qualification must cover this refinement.
The new Clipper dependency uses the unchanged qualified third-party peer graph;
only its first-party `link:../web` importer is added to the lockfile.

Native Finance host campaign exposed a fixture-only integration gap: its plugin
silently searched for `const worker = createWorker()`, removed by the host
extraction. The Window fixture and fault injection were never installed. The
campaign was interrupted after inspecting both artifacts. Instrument the current
native construction boundary, return that exact Worker, and make a missing
boundary a build error. Product transports and assertions remain intact.

R11 correction for the earlier attachment race: the policy fixture now reads
`remote`, and the expected `null` is a bounded web-first poll. The app acknowledges
local unlink durability before authority synchronization; a local-first cached
read is not server authorization proof. The test waits for actual authoritative
denial and still reattaches the same file and independently verifies bytes
remotely. No production policy or expected denial is weakened.

## R01/R06 native UI design before implementation

Dialog preserves caller click/touch callbacks instead of overwriting them. Caller
callbacks run before fallback dismissal; `preventDefault()` cancels that fallback.
Native light-dismiss remains browser-owned and is guarded through `oncancel`,
not a custom click interception layer. The fallback checks pointer coordinates
against the actual dialog rectangle (padding/gaps are inside), then uses native
`requestClose()` or a cancelable cancel event before close on older implementations.
Existing controlled open, before-toggle/close/toggle synchronization and focus
restoration remain owned by the same component. Qualification covers native and
forced-fallback paths, caller ordering/counts, prevented dismissal, content/padding,
close cancellation, reopening and focus.

For file controls, two internal component-owned rune helpers share native file
list synchronization/reset subscription and Blob URL ownership. Single-value versus
multiple-file public contracts remain in the components. Reset is observed on the
input's DOM root and matches the input's current associated form at dispatch and
post-dispatch delivery, so reassociation works without a second stored form owner.
Cancellation is checked after all reset listeners, and cleanup prevents a retired
subscription from publishing. Object URLs are allocated in an effect and revoked
on replacement/unmount; externally provided preview URLs remain caller-owned.
Keep disabled, focus, input/change/cancel and preview-error behavior unchanged.
No global event bus, general input framework or new actor is needed for these
bounded native resources. Avatar picker uses an existing premade add icon through
DUI Icon instead of retaining a handwritten path in the changed component.

Native references: [HTML dialog behavior](https://html.spec.whatwg.org/dev/interactive-elements.html),
[Chrome native dialog guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-components/dialog)
and [Svelte effect cleanup](https://svelte.dev/docs/svelte/$effect). Native light-dismiss
is pointer-based; cancel handlers are the shared platform interception point.

## R07 exact formatting design before implementation

Keep the nonnegative safe-integer public entry guard and bigint signed public
entry. Both delegate to one private formatter taking exact bigint minor units.
It uses Intl only for whole bigint currency parts and bounded fractional digits;
a negative subunit uses negative zero solely to retain locale sign placement.
No amount is rounded through Number and no formatter cache is introduced.
Parsing/input conversion remains independent. Qualification includes maximum safe
number amounts, arbitrarily large signed totals, zero/two/three minor digits,
localized digits/signs/grouping, TZS substitution and invalid numeric inputs.

R06 native qualification caught a real capture/microtask ordering issue: a
microtask checkpoint could precede the form's later cancel handler during a
trusted reset. Reset delivery now uses a component-owned zero-delay task after
all dispatch listeners/default action, canceled and released on teardown. The
existing trusted canceled-reset test caught this; assertions remain unchanged.
R07's 42 exact money cases pass, including new maximum-safe/bigint/localized-sign
boundaries. R01's 14 native/fallback Dialog cases pass.

## R05 filter ownership design before implementation

The Worker owns accepted overview filters, admission and page reset. Its scoped
initialize event applies only when no filters exist, preserving a requested page;
edit events merge typed patches against the current accepted value and reset the
page only for real changes. Initialization never saves defaults. Public view data
exposes the accepted filters; presentation is controlled and sends only user
patches. No prop-copy/publish effects remain.

The route's narrow Window adapter reads tab preferences once per ready session /
workspace activation and initializes only an unset Worker value. Remounts and
incoming observations do not reinitialize. User callbacks carry their mounted
activation; local client admission precedes native post and preference persistence,
and Worker admission repeats correlation at consumption. Preference writes merge
only explicitly changed stored fields against the latest stored preference, so
rapid independent edits do not overwrite one another before a view round trip.
Search stays transient. A shared local-calendar date-range helper supplies both
preset detection and commands without UTC or fixed-millisecond arithmetic.

## Remaining R10/R11 design

The completed pre-implementation inventory and enforcement/compatibility plan is
in [canonical-contracts.md](canonical-contracts.md). Generated Finance DB rows
already own persistence types; expanded Clipper projections and untrusted runtime
boundaries remain explicit. This batch centralizes actual scalar/enum duplication,
uses native named write transforms, preflights restore inputs, and adds supported
server amount bounds rather than claiming client transforms are authority rules.

## Final campaign investigations

Clipper's first broad browser campaign passed the 22 account cases, then one
remove/re-add annotation case reported a failed save. This exact source line,
message and authority-restart aftermath were already reproduced on unchanged
main in [the R17 baseline validation record](validation.md#pre-existing-annotation-failure);
it is a pre-existing intermittent issue, not a newly established host regression. Subsequent cases stalled
while seeding after Playwright restarted their worker/authority behind an already
running web backend. Repeating specs with independent authorities behind one
persistent backend is not a valid isolation strategy; the normal per-spec runner
is retained. A fresh targeted trace passed unchanged; a fresh complete four-case
annotation run also passed with temporary sanitized boolean-read diagnostics.
Those diagnostics were removed. The initial annotation failure has no confirmed
cause and is not claimed fixed by instrumentation or longer waits. The uninstrumented per-spec campaign subsequently passed all four annotation
cases and all remaining per-spec cases. The pre-existing intermittent limitation
remains recorded above; passing runs do not establish a repaired root cause.

Finance's broad campaign exposed a fixture setting a profile name to an empty
string to model an unnamed author. Canonical profile writes now correctly reject
that value; the public form maps an empty name to nullable absence. Change only
the fixture's nameless value to null and retain every fallback-name, broken-image,
Blob URL, crop and removal assertion. This is fixture/input drift under R11,
not a reason to relax the native transform.

The first full Finance campaign passed 268/271 cases. Its two additional failures
were exact legacy tag-label comparisons: new native transforms intentionally
normalize `  exact tag  ` to `exact tag` on explicit target restore writes. The
compatibility plan now states that behavior explicitly. Both real archive
fixtures and source-history bytes remain untouched; target expectations name the
one canonical label literally and preserve all other field/relationship/byte
comparisons. No raw-write bypass or relaxed validator is introduced. All three corrected cases, presentation and production offline/startup coverage
subsequently passed as recorded above.
