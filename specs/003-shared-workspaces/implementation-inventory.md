# Shared workspace implementation inventory

## Foundation alignment implementation (2026-12-18)

The implementation starts from main `0603b350` (PR #73). The user authorized the
full alignment, tests and commits, with minimal added code, reuse and colocated
coverage. The December 13 review below is the historical finding baseline.

| Requirement | Shared owner and production adoption |
| --- | --- |
| FP-01 / FP-03 | `worker/realm-close` owns custody admission, acquisition/session deadlines, session/store/broker order and exact native close receipts. Both application Workers invoke it after their domain drains. `worker/window-client` owns command/view admission, pending requests, detach, overdue close and release after CLOSED in both Windows. |
| FP-02 | Both apps use `recovery/coordination`, including validation before drain, held-write release, identity mutation and shutdown settlement. Navigation is optional. Clipper removes its restoration flow and Worker phrase actor; both Windows use the shared recovery interaction and private `recovery/worker-port` transport. Extension confirmation observes the same coordinator. |
| FP-04 | `backend/jazz/account-store/binding` resolves configuration and existing registry keys. `worker/application-protocol`, `worker/scope` and `recovery/worker-port` own common OPEN/CLOSE/reload, bounded session/selection/lease/attachment correlation and private phrase requests. Clipper removes UUID-only command correlation and its ID-minting actor. Native host close schemas have one owner. |
| FP-05 | `backend/jazz/transaction` owns native open/commit/rollback/local receipt/rejection and custody leaves. `transactions/workflow` accepts an operation-only identity. Both apps remove fabricated workspace/membership IDs from ordinary operations; real creation identities remain intact. |
| FP-06 | `feedback` owns the ready-to-render message/variant and state metadata contract. Financial outcomes narrow the common variant schema where needed. The existing shared localization ownership rule remains authoritative; app copy/catalogs remain private and unchanged. The root exact-version catalog owns the common runtime/tool family. |
| FP-07 / FP-08 | Native Jazz retains credential, storage and settlement authority. Existing shared XState owners coordinate lifetimes; no session facade, retry manager, schema migration, namespace reset or production Clipper sharing is added. Both production consumers replace the extracted orchestration together. |
| FP-09 | `backend/jazz/worker-build` owns SDK/WASM resolution, one Worker module graph and one installed SSR SDK/provider/native-engine graph. Both apps use the existing shared hosted client. `testing/jazz-server` owns disposable native core/backend lifetimes; both use the existing shared transport proxy. The common browser fixtures own cold offline write/read/reconnect sequencing and unanswered-connection evidence. |
| FP-10 | Lifecycle tests and the generated close model live beside shared owners. `fixtures/foundation` runs one contract against real Finance/Clipper production compositions, reusing colocated app fixtures. App tests retain domain and native wiring assertions. Redundant custody/configuration tests and replaced private owners are removed. |

Retained app roots own actual features: Finance financial forms, routes, provider
navigation and financial access rules; Clipper capture, reader/Window surface
leases, content staging and extension connection confirmation. These supply domain
drains and native effects to the shared owners. They do not implement another
session, recovery, transaction or native-close lifecycle. Selection visibility and
Clipper's canonical private root remain product policies. Existing stored account
selection keys and deployment environments are preserved. SDK session configuration
passes `scope` only for a real legacy account namespace; derived endpoint scope
is storage/transport correlation and must not disable native founding discovery.
Clipper's session generation follows the actual native binding, even when its
recovery capability object remains stable across A → B → A.

The localization boundary is explicitly retained from
[shared guidance](../../.agents/guidance/localization.md#ownership-and-translation):
machines select/translate workflow messages; static labels can translate in
Svelte. Finance and Local First keep Paraglide and Clipper keeps its existing typed
i18next catalog. Compiler 3 uses supported file-module output for Finance's Worker
bundle. This is an integration setting, not a catalog or wording migration.

The common production-composition suite covers invalid recovery without drain,
held writes before recovery/close, A → B → A, duplicate close, retained native
custody, overdue closure retaining the original native owner through its late
receipt, and failed store release. Colocated shared suites cover unknown/rejected
settlement, late native acquisition, exact broker receipts, detach, failure and
overdue owners. The common browser sequence closes the entire browser twice,
writes/reads offline and then requires authoritative acceptance after the
fixture's supported five-second Jazz session lifetime has expired. Native broker
proof expiry/signature/audience/identity cases remain separate qualification.
Independent-replica tests supplement the production Worker cases.

### Alignment qualification (2026-12-18)

Commits `fcc3b782` and `d20db67d` implement FP-01 through FP-10 from main
`0603b350`. A final CI correction aligns Local First's pinned browser container
with the same Playwright 1.64.0 image/digest already used by the other jobs.
The common production-adapter suite is a selected, fail-closed CI job for either
app or Local First; its 14 cases typecheck and pass against both actual host
compositions. It controls native effects through existing colocated fixtures,
and does not replace the separate real-browser/native evidence below.

| Qualification | Result |
| --- | --- |
| Local First unit/model suites | 1,576 tests, 85 files pass; library types and lint pass. |
| Local First native fixtures | 20 capture/export, 60 IndexedDB account-store, 10 private-creation and 72 browser restore cases pass; 7 existing optional restore measurements remain skipped. |
| Local First presentation/browser bindings | Storybook builds and all 63 browser scenarios pass. |
| Finance unit/native-backup suites | 1,998 unit tests and 34 native backup tests pass; application/test types pass. |
| Clipper unit/component suites | 1,002 unit tests and 40 component tests pass; web/extension types and lint pass. |
| Common production adapters | 14 tests pass, including held writes, invalid recovery, stale A → B → A commands, retained custody, overdue native close and failed store release. |
| Finance native browser bindings | 69 cases pass. |
| Finance startup and attachments | 7 startup and 10 attachment scenarios pass, including complete offline browser restarts, expired native sessions, unanswered connections, later authority rejection and authoritative attachment bytes. |
| Clipper production Worker and handover | 31 Worker scenarios and 6 handover cases pass, including native proof expiry, signature/audience/identity refusal and retained resource cleanup. |
| Clipper workspace startup | 5 scenarios pass, including actual production-Worker demand through an opened connection with sent work and withheld replies, plus independent partial replicas and later permission rejection. |
| Clipper extension and offline shell | 12 extension and 13 production offline scenarios pass; retained annotations and EPUB edits survive two complete offline browser restarts and authoritative reconciliation. |
| EPUB integration | 4 convergence and 42 native storage tests pass; 15 package scenarios pass in each of Chromium, Firefox and WebKit. |
| Other catalog consumers | UI 134, website 152 and Tags 6 tests pass; types pass. UI build and both Storybook builds pass, with 34 UI browser and 213 Storybook browser cases passing; 13 existing device-inapplicable cases skip. EPUB package verification passes. |
| Public package/build boundaries | Frozen installation, library packaging/publint, packed consumer execution/types, native Worker packed-close fixture and physical injected peer links pass. |
| Production app builds | Finance and Clipper Vercel-adapter builds complete locally with build-only preview configuration. No hosted build/deployment or production cutover is claimed. |
| Monorepo integration | 26 tooling tests, physical dependency links and guidance/link/discovery checks in all six contexts pass. |

The cold browser contract uses supported five-second native sessions on disposable
authorities, waits past expiry and requires a fresh authoritative read after
reconnect. It does not move the real authority's clock or substitute a transport
double for native identity/credential behavior. The unanswered fixtures separately
assert both connection establishment and sent application work. Extension
confirmation is followed by an actual authority row check before web assertions.

Code economy is measured against `0603b350`: across the two implementation commits,
the tracked diff removes 421 net lines. Production `src` changes add 256 net lines
(excluding tests, colocated test-support and the native test-server helper).
This is consolidation plus newly shared lifecycle/correlation behavior, not a
claim that runtime source shrank. Shared tests replace redundant app custody,
configuration and close suites; app fixtures are extracted rather than copied.
No third-party dependency, product copy, stored namespace or data migration is
introduced.

Local First and Clipper full formatting checks pass. Finance's touched files
pass; its full formatter also reports four tracked files byte-identical to main
(`README.md`, the pre-auth generated schema/permissions and Toshl backup helper)
and three ignored Inlang metadata/readme files generated by the compiler. The
four tracked failures reproduce when formatting main's bytes. They are outside
the alignment diff and are not rewritten as part of qualification.

### PR #74 CI follow-up (2026-12-19)

The first hosted run passed Foundation, Clipper and EPUB qualification. Finance
passed every job except one of 59 workspace browser cases: returning to settings
could expose the previous form while the Worker acknowledged the new route.
The deletion-panel visibility exception bypassed the existing navigation gate,
so an early name edit carried a stale revision and was correctly rejected.
Require the existing navigation acknowledgement for that exception too. The
existing navigation scenario now holds actual Worker views until it verifies
the stale form is hidden, then releases them and checks editing and the original
database session. This reproduces the failure before the fix without adding a
parallel test or changing command admission, timeouts or retry counts.
The strengthened scenario fails against the previous build and passes with the
gate correction. All 11 navigation/settings browser scenarios pass, along with
Finance application and E2E types, touched-file formatting and shared guidance.

## Foundation parity review (2026-12-13)

Reviewed the production Finance web, Clipper web and Clipper extension entry points
at `5e83fcc90ab8e2a66e1fac9b032950bd4210c934` on the in-flight
[sharing PR #65](https://github.com/delightful-labs/delightful-labs/pull/65),
with fetched `origin/main` at `1f40069d39e7e085b4908ecd355617722a0f8a15`.
This is a source/contract review;
no runtime implementation was changed and no new runtime qualification is claimed.
The older inventories below retain their own baselines and completion history.

**Conclusion:** the native primitives are substantially shared, but application
composition and transport contracts still implement separate foundations. Sharing
an SDK or a transaction factory does not establish identical lifecycle behavior.
Neither app should become the copied template for the other: consolidate the
best-qualified behavior into Local First and adopt it in both consumers together.

### Historical first custody increment (2026-12-18, `fcc3b782`)

The first increment moved realm-lifetime retention and close admission into
Local First's `transactions/detached`. Finance domain writes, bootstrap and additional creation
use that same retention; Clipper replaces its local Set and close check with the
shared exports. Finance checks admission after domain drain and before session
release, refusing session/store/broker closure when native custody remains.
Settled promises alone do not clear custody or prove cleanup; no replay, rollback
or automatic release is added. That increment initially kept the Finance database argument; the full alignment
above removes it and centralizes close admission in `worker/realm-close`.

Tests live beside the shared owner. Clipper's existing host test and a Finance
host regression qualify app wiring without duplicating the transaction lifecycle
suite. Finance fixtures use fresh shared retention instances to model separate
Worker realms; production exposes no reset API. This is a bounded F1 increment,
not completion of host/client, recovery or common production-adapter qualification.

Qualification: 289 affected shared, Finance and Clipper tests pass, including
native persistence and both host close bindings. Library builds, packed consumer
checks, Local First/Finance/Clipper web and extension types, workspace links,
guidance and whitespace checks pass. The final runtime source delta is +2 lines
(excluding manifests, tests, fixtures and records). No browser restart, deployment
or complete cross-app parity qualification is claimed by this increment.

### Recovery convergence design adopted (2026-12-18)

Clipper invokes the existing Local First session recovery coordinator in a
region whose lifetime includes validation, library drain and native restoration.
The owning library chart supplies its actual release receipt; invalid phrases do
not withdraw its lease. The coordinator alone selects validation, drain permission,
mutation and settlement. Navigation is an optional host continuation. Shutdown
keeps both the domain and restoration owners until their real completion. Existing
Finance coordination and extension existing-account admission remain in scope of
the same contract. No new session manager, retry loop or product copy is introduced.

### Runtime and tooling version selection (2026-12-18)

The root pnpm catalog selects the newest versions already used in this workspace:
Svelte 5.57.3, Kit 3.1.1, Vite 8.3.7, TypeScript 6.0.3, Vitest 4.1.11,
Playwright 1.64.0 and Zod 4.6.7. Jazz 2.0.0-beta.11 and the existing pinned XState
family remain common. Paraglide uses the existing library compiler 3.1.0 in both
Finance and Local First; catalogs, keys, wording, locale strategies and formatter
commands remain the same. Shared tools use the already installed exact Oxfmt,
Oxlint and Node types versions in the catalog. SDK/auth internal dependencies keep
their own native resolution. Shared checker, compiler, Storybook, icon and build
tool declarations also use the exact catalog family already present in the
workspace. pnpm injection remains explicit so app/library UI and SDK peers resolve
to the same physical modules. This implements the user's direction to eliminate
non-feature drift without adding a new third-party dependency.

### Already aligned at the review baseline

| Responsibility | Common implementation used by both apps |
| --- | --- |
| Native session acquisition and binding | `createJazzSessionRuntime`, `createSessionRuntimeMachine`, `createSessionRuntimeConnection` |
| Native account selection storage | `createIndexedDbAccountStore`; app configuration/binding wrappers still differ |
| Workspace initialization and startup | `createWorkspaceInitialization`, `createWorkspaceStartupOwner` |
| Selection/access/resource lifetime | `createWorkspaceResourceOwner` and `createBoundObservationLogic` |
| Transaction lifetime and native custody receipts | `createDomainTransaction` / its shared transaction implementation; app receipt retention and adapters still differ |
| Ordered sign-out | `createOrderedSignOutMachine` |
| Browser SDK broker and native worker resources | `openBrowserWorkerHost`, `brokerHostClient` and shared channel/control implementation |
| Sharing authority | Same invitation/administration/transaction owners and reply projection; Finance production and the native Clipper fixture, not production Clipper sharing |

Finance and Clipper web currently resolve the same Jazz `2.0.0-beta.9`, XState
`6.0.0-beta.1`, Svelte `5.57.2`, SvelteKit `3.0.1` and Vite `8.3.4` in this
checkout. Shared package development versions and injected consumer peer contexts
must be distinguished; a different library-development version alone is not
proof of two incompatible runtimes in an app.

### Findings and consequences

**F1 — High priority: retained-write custody and clean-close evidence differ.**
Clipper retains detached transaction receipts in a realm-level Set and explicitly
checks `hasDetachedTransactions()` before its host enters session closure.
Finance retains them in a database-keyed WeakMap in its persistence adapter;
additional creation and bootstrap maintain separate WeakMaps. There is no common
queryable retained-transaction condition consumed by the Finance close path.
Finance does have domain/query drain guards; this finding does not claim those
are absent or demonstrate data loss. The unresolved issue is that clean closure
is established from different evidence in each app, and not every retained receipt
is represented by the same observable owner.

Evidence: [Finance retention](../../apps/finance/src/lib/machines/persistence/domain-transaction.ts),
[Finance additional creation](../../apps/finance/src/lib/machines/workspaces/workspace-additional-creation-transaction.ts),
[Finance bootstrap](../../apps/finance/src/lib/machines/workspaces/workspace-bootstrap-transaction.ts),
[Clipper retention](../../apps/clipper/apps/web/src/lib/backend/jazz/transaction.ts),
[Clipper close gate](../../apps/clipper/apps/web/src/lib/runtime/worker/host-machine.ts).

Required convergence: one session/realm-owned custody contract with the actual
native acquisition/pending/commit receipts and one clean-close rule. Reuse the
existing Local First custody implementation. Domain drains remain app-owned;
receipt retention, uncertainty and closure admission do not become app policy.
Prove behavior with held effects, rejected writes, unknown settlement and abrupt
stop before making a broader safety claim.

**F2 — High priority: identity restoration has different composition and ordering.**
Finance hosts `sessionRecoveryMachine`, which composes restoration, validation,
drain permission, mutation settlement and optional navigation. Clipper invokes
`restorationMachine` directly inside `application-readiness.ts` and implements
its surrounding drain/refresh handling separately. In an active Clipper library,
`RESTORE` sends the library `SHUTDOWN` before the restoration child is entered;
phrase validation happens later in that child. Finance requests domain drain only
on the validated coordinator's `RECOVERY_DRAIN_REQUESTED` report. An invalid phrase
therefore causes an unnecessary library drain/rebuild in Clipper.

Evidence: [Finance coordinator host](../../apps/finance/src/lib/runtime/worker/application.worker.ts),
[Finance drain admission](../../apps/finance/src/lib/machines/runtime/worker-application.ts),
[shared recovery coordinator](../../packages/local-first/src/lib/machines/identity/session-recovery.ts),
[Clipper restoration](../../apps/clipper/apps/web/src/lib/machines/runtime/application-readiness.ts).

Required convergence: one recovery coordination contract and validation-before-
drain ordering. Route navigation and extension continuation are optional app/host
hooks, not reasons to implement another restoration lifecycle. Phrase reveal is
also placed differently: Finance uses the shared Svelte binding and a private
worker read port; Clipper owns the phrase machine in its worker and sends its
view to Window. Both use the same phrase primitive, but need one agreed ownership
and secret-delivery contract.

**F3 — High priority: application host and Window client lifetimes remain separate.**
Finance's `worker-application.ts` owns session adaptation, domain replacement,
restoration registration, sign-out, session/store/broker close and navigation.
Clipper splits these responsibilities across `workerHostMachine` and
`createApplicationReadinessMachine`. Their close statecharts separately compose
the same session-close primitive and store/broker operations. Clipper additionally
models acquisition/session/application overdue stages through `REALM_CLOSE_POLICY`.
On Window, Clipper has an attached/draining/failed/closed client machine; Finance
uses a writable view, failure flags and imperative message dispatch/release.
These are lifecycle implementation differences, not finance or clipping features.

Evidence: [Finance application owner](../../apps/finance/src/lib/machines/runtime/worker-application.ts),
[Finance Window client](../../apps/finance/src/lib/runtime/worker/client.ts),
[Clipper host](../../apps/clipper/apps/web/src/lib/runtime/worker/host-machine.ts),
[Clipper readiness](../../apps/clipper/apps/web/src/lib/machines/runtime/application-readiness.ts),
[Clipper Window client](../../apps/clipper/apps/web/src/lib/runtime/worker/client.ts),
[Clipper close policy](../../apps/clipper/apps/web/src/lib/runtime/worker/close-policy.ts).

Required convergence: one small worker-host composition and one Window-client
lifetime, built over the existing native broker/session/channel owners. Apps
supply domain construction/drain receipts, command payload validation, bounded
view projection and Window-only feature effects. Share close failure/overdue
semantics. Do not move financial workflows or the reader into a generic host,
or introduce a second native session/broker manager.

**F4 — Medium priority: scope and configuration contracts differ beyond their values.**
Finance transports a session revision, selection revision/workspace ID and
optional lease activation. Clipper uses an identity scope, a library scope and
host binding generation. Both reject stale reports, but the correlation contracts
and admission code are different. Their host vocabulary also differs (`OPEN` vs
`INITIALIZE`, `CLOSE` vs `SHUTDOWN`, `RELOAD_PAGE` vs `RELOAD`). Finance accepts an
explicit SDK application scope for account-store binding. Clipper derives the
SDK scope from the endpoint; its initialization message still transports an
`appId` that `serveApplicationWorker` does not use when constructing account input.
The native IndexedDB store itself is already shared.

Evidence: [Finance scope](../../apps/finance/src/lib/contracts/worker-scope.ts),
[Finance open protocol](../../apps/finance/src/lib/contracts/worker-application.ts),
[Clipper protocol](../../apps/clipper/apps/web/src/lib/runtime/worker/protocol.ts),
[Clipper host binding](../../apps/clipper/apps/web/src/lib/runtime/worker/host-observation.ts),
[Clipper initialization](../../apps/clipper/apps/web/src/lib/runtime/worker/serve-application.ts),
[Finance account binding](../../apps/finance/src/lib/runtime/worker/account-store.ts),
[Clipper account binding](../../apps/clipper/apps/web/src/lib/runtime/worker/account-store.ts).

Required convergence: use canonical session, workspace-lease, attachment and
operation identities in shared envelopes; domain messages remain app-specific.
Use one canonical native configuration-to-store binding function with app-supplied
namespace/environment/scope values. Preserve both apps' existing storage keys and
restored identities; do not equate structural convergence with shared account data
or silently change a registry/namespace.

**F5 — Medium priority: persistence adapters still carry compatibility scaffolding.**
The inner transaction lifetime is shared, but Finance wraps it with a separate
validation/interruption/result machine. Clipper binds native transactions inside
a resource wrapper with its own current-scope checks and receipt projection, then
uses `createOwnedOperation` in its domain owners. Ordinary operations still supply
workspace-creation-shaped identities: Finance fills `membershipId` with operation
ID; Clipper save paths fill both `workspaceId` and `membershipId` with operation ID.
The shared transaction contract already supports a real generic operation identity;
sharing authorities use it, but ordinary persistence has not adopted it.

Evidence: [Finance persistence](../../apps/finance/src/lib/machines/persistence/domain-transaction.ts),
[Clipper native adapter](../../apps/clipper/apps/web/src/lib/backend/jazz/transaction.ts),
[Clipper domain bridge](../../apps/clipper/apps/web/src/lib/machines/storage/domain-transaction.ts),
[Clipper save identity](../../apps/clipper/apps/web/src/lib/machines/storage/save.ts).

Required convergence: one native Jazz transaction capability/receipt contract and
the existing generic operation identity, adopted in both apps. Validation,
financial invariants, multi-stage transfer recovery and content staging remain
app/domain children. Remove fabricated membership/workspace identities without
inventing a universal record schema or changing native transaction boundaries.

**F6 — Medium priority: feedback/localization is a foundational divergence.**
At the review baseline, Finance and Local First used Paraglide, typed feedback
descriptors and presentation translation. Clipper used i18next and ready-to-render
messages selected inside workers/machine metadata. That retained boundary was not
an application feature and prevented one uniform foundation/view contract.
Generic forms should share only genuinely common behavior: Clipper's
single tag-delta dispatcher does not need Finance's full financial form workflow.

Evidence: [Finance feedback owner](../../apps/finance/src/lib/machines/forms/localization.ts),
[Clipper feedback contract](../../apps/clipper/apps/web/src/lib/contracts/feedback.ts),
[Clipper localization](../../apps/clipper/apps/web/src/lib/localization/index.ts),
[current localization boundary](../../.agents/guidance/localization.md).

Current status: PR #65 applies the shared translation boundary to Finance,
Clipper and Local First. Machines select and translate state-dependent messages;
static labels may translate directly in Svelte. Fixed-label dictionaries, copy-prop
chains, worker transport fields and the blanket Svelte import restriction are
removed. Reusable UI controls retain ordinary caller-label props. The shared
guidance owns this rule for every app and package. See the
[implementation and qualification](../005-code-quality-jazz-adoption/spec.md#machine-owned-localization-boundary).

Required convergence: retain that common ownership boundary while consolidating
shared feedback/view contracts. Generic forms still share only common behavior;
product nouns, domain messages and private catalogs remain app-specific. Runtime
extraction does not authorize new copy, catalog or dependency changes.

**F7 — Lower priority: tooling declarations drift despite aligned core runtime.**
Finance resolves Zod `4.1.11` and Vitest `4.1.11`; Clipper resolves Zod `4.6.7` and
Vitest `4.1.8`. Finance uses ranges for several tools that Clipper pins exactly.
Local First develops against additional distinct compatible tool versions. These
are not demonstrated runtime bugs, but require separate qualification and make
future shared API/type changes harder to assess. Select one approved version
family and one pinning convention instead of upgrading each app independently.

Evidence: the Finance, Clipper web/extension/root and Local First manifests and
resolved local package versions. No dependency upgrade is part of this review.

### Beta.11 integration follow-up (2026-12-18)

The findings in this subsection describe the integration baseline. The alignment
implementation above records their replacements and qualification.

The account-sharing integration exposes additional work under F2/F3/F4/F7 and
FP-09. These are remaining normalization tasks, not new product differences or
completed extractions. The current PR fixes its affected integration/tests; the
larger host/build/qualification convergence remains a follow-up.

- **Restoration and resource completion:** Clipper's reader lease and native
  account restoration settle independently. Its delayed-cleanup test must observe
  both before reloading. Finance composes recovery through the shared coordinator;
  Clipper retains its separate surrounding host/readiness composition described
  in F2/F3. The common suite must exercise this ordering in both real adapters,
  including invalid input, held cleanup and restoration failure.
- **Server/build binding:** both apps now use Local First's
  `backend/jazz/hosted-client` for beta.11's native explicit backend clients and
  native `sessionFor` request verification. Build configuration still differs:
  Clipper externalizes `jazz-tools`; Finance bundles other Jazz entries and Zod
  while externalizing `jazz-tools/backend` and `jazz-tools/vercel`. Bundling the
  provider separately from the installed backend produced two native-engine
  registries and broke Finance's Vercel build. Consolidate a supported shared
  server/build binding, preserving dependency-specific Zod resolution until F7's
  version decision is implemented. There must be one installed native engine;
  simply copying either app's externalization list is not the acceptance target.
- **Authority/transport qualification:** both apps already import the same
  `scripts/testing/silent-jazz-proxy.ts`, but their surrounding harnesses differ.
  Clipper's startup suite owns an independently restartable core behind its web
  backend and opens Window-native replicas through `workspace-startup/replica.ts`;
  Finance has its Worker fixture, disposable backend and production startup/PWA
  harnesses. Share authority/proxy lifetime and completion assertions, then run
  the same contract against production Worker bindings in both apps. Keep
  independent-replica qualification as supplemental evidence, not a substitute.
- **Cold reopen and credential renewal:** include persistent browser restart,
  offline local writes and subsequent authoritative reads in that common suite.
  Native Jazz owns post-quantum key publication, proof renewal and lazy connection
  establishment. Do not normalize by weakening native authentication, adding an
  app retry loop, or requiring background traffic before any work is requested.

Evidence: [Finance build](../../apps/finance/vite.config.ts),
[Clipper build](../../apps/clipper/apps/web/vite.config.ts),
[Clipper delayed reader cleanup](../../apps/clipper/apps/web/tests/worker/resource-recovery.spec.ts),
[Clipper startup fixture](../../apps/clipper/apps/web/tests/workspace-startup.spec.ts),
[Finance cold attachment restart](../../apps/finance/tests/transaction-attachments.e2e.ts),
and the shared [backend binding](../../packages/local-first/src/lib/backend/jazz/hosted-client.ts).
No new foundation implementation, account namespace migration or production
cutover is authorized by this inventory amendment.

### Differences that should remain app-owned

- Finance organizations, account grants, financial invariants, money/check/transfer
  schemas, bank providers, backup/import policy, workspace route resolution and
  optional financial seeding.
- Clipper URLs/content, parser/search/image/EPUB workers, annotations/publication,
  reader DOM leases, and extension popup/offscreen/capture behavior.
- Native schema/permission declarations and domain staging for each model.
- Product policy hooks such as explicit existing-account confirmation for extension
  capture, or signed-in authority for Finance sharing. Both web apps currently
  start through native device identity; Finance is not generally signup-first.
- App namespace/environment values, view fields, copy and domain-specific effects.

Clipper's current default library equals the identity ID. That can remain its
current product policy, but an explicit target must stay an adapter input; it
must not become a shared foundation invariant. Production Clipper sharing is a
feature gap, not a reason to duplicate the shared authority machinery when added.

### Convergence order and review gates

1. Write one observable foundation contract and a common black-box qualification
   suite that runs against both real app adapters. Cover local first use/cold
   restart, invalid recovery without drain, accepted identity replacement through
   held native work, A -> B -> A scope changes, UI detach, unknown receipts,
   rejection/failed release, and session -> store -> broker close ordering.
2. Consolidate retained custody and host/client closure first. Preserve existing
   qualified resource ownership and refuse clean closure without actual receipts.
3. Adopt one identity-recovery composition, including validation-before-drain,
   phrase ownership and optional post-mutation continuation.
4. Standardize shared scope/configuration and transaction adapter contracts; adopt
   them in both apps in the same change while preserving persisted namespaces.
5. Resolve localization ownership and tool-version decisions explicitly, rather
   than preserving them as undocumented application features.

Existing shared/native/browser suites remain required. Current independent tests
exercise many of these cases, but I found no common app-adapter parity suite that
asserts the same observable foundation contract for both production compositions.
A passing suite in each app does not prove that their foundation behavior matches.


Source baseline: fetched `origin/main` at `e7b8f5e7` (2026-11-23).
This updates the 2026-11-14 research against the merged production worker code.
The baseline inventory and design are retained below; later sections record
implementation and scoped qualification. Nothing here authorizes publication or
data changes.

## Current production responsibility map

| Shared implementation | Finance binding | Clipper binding |
| --- | --- | --- |
| `workspace/initialization` | `workspace-initialization.ts`: profile/workspace discovery, stable IDs and native serializable bootstrap capability | `root-bootstrap.ts`: canonical private-root facts and existing root-write receipts |
| `workspace/startup` | `worker-identity-controls.ts`: initializer lifetime and optional financial seed owner | `root-bootstrap.ts`: initializer lifetime without a seed actor |
| `workspace/resource` over the existing `workspace/workflow` selector | `worker-forms.ts` and `worker-workspace-resources.ts`: financial/query resource construction, domain commands and drain receipts | `workspace-library.ts`: existing capture/reader/content library, domain commands and drain receipts |
| `data/observation-workflow` | `worker-query-observation.ts`: native query/access observation acquisition and disposal | `workspace-library.ts`: native ongoing private-root access and disposal |
| `workspace/creation/workflow` | Additional and initial creation: local durability or native authority confirmation, with domain graph staging | Canonical initializer supplies its existing root upsert receipts; no independent generic transaction chart |

Identity/session ownership is already shared through the native session/runtime
APIs. Route resolution, authorization policy and domain resource implementations
remain in their owning apps. The historical “today” inventory below describes the
fetched main baseline, not a second retained production implementation.

## Sharing authority consolidation (2026-12-13)

Invitation and administration now compose one Local First authority-operation
owner and the existing transaction owner. The preparation result explicitly
selects an observation, refusal or write plan; status/already-applied results
release their read transaction without an empty commit. Native transaction I/O
is retained independently of actor reports, including abrupt-stop cleanup.
Both Finance and the native Clipper fixture use the same invitation domain
chart, consumption-marker normalization and correlated reply projection.
Finance supplies its native tables, named snapshot/staging leaves and pure
account-sharing policy; ordinary Jazz permissions remain native.

The [architecture review and qualification](../../packages/local-first/specs/001-local-first-foundation/workspaces/invitations/redemption-owner.md#cross-cutting-architecture-review-2026-12-13)
records responsibility boundaries, removed duplication, public compatibility and
current test evidence. This supersedes the separate invitation transaction
lifecycle described in the earlier continuation below. Production Clipper sharing
remains outside this Finance MVP; its fixture qualifies the reusable structure.

## Changes since the original research

Finance now runs its application through `runtime/worker/application.worker.ts`,
`machines/runtime/worker-application.ts`, `worker-queries.ts` and `worker-forms.ts`.
Both apps use Local First's `backend/jazz/session-runtime` and `session/runtime`.
Clipper's `backend/jazz/account.ts` delegates SDK ownership to that shared native
adapter and supplies `createLibraryBinding`. Do not extract the old account host
or repeat the completed native-session work.

The installed dependency declarations now select Jazz `2.0.0-alpha.67` and XState
`6.0.0-beta.1`. Clipper web config uses `initial: 'device'`. The alpha.60 session
API observations in the original research are historical and must be rechecked
against the selected package before deciding bootstrap admission.

Two original extraction candidates are no longer production integration points:

- `apps/finance/src/lib/machines/workspaces/workspace-startup.ts` has no other
  production source caller found. Production `worker-forms.ts` invokes
  `workspaceInitialization` directly and coordinates seeding separately.
- `apps/finance/src/lib/machines/runtime/workspace-selection-attachment.ts` was
  unused outside its adjacent test at the baseline. Both are now removed after
  qualifying production use of the shared resource owner; moving that older
  wrapper alone would not have converged the running apps.

The old observation/drain files named in the original research are absent from
the current source. Use the production owners below as the baseline.

## Responsibility inventory

Paths in this table are relative to the monorepo root. “Extract” means extend or
compose the existing Local First owner and adopt it in both running apps, not
copy the entire Finance runtime into a library.

| Responsibility | Finance today | Clipper today | Shared destination and retained app bindings |
| --- | --- | --- | --- |
| SDK/session acquisition, identity changes and native binding invalidation | `runtime/worker/application.worker.ts` consumes shared native session/runtime APIs | `backend/jazz/account.ts` and worker host consume the same APIs | Already shared. Keep app config, namespace, capabilities and explicit extension authentication local. |
| Initial workspace discovery and bootstrap transaction | `machines/workspaces/workspace-initialization.ts` configures shared `workspace/initialization`; production invokes it from `machines/runtime/worker-forms.ts` | `machines/runtime/root-bootstrap.ts` reads/ensures its canonical library through `backend/jazz/library-binding.ts` | Extend the existing shared initializer with safe admission; replace Clipper's bootstrap chart. Apps supply reads, stable root/record intent, atomic writes and authorization. |
| Session-bound initialization lifetime, outcome forwarding and optional seed coordination | Production `worker-forms.ts` owns initialization invocation, shutdown and output; `workspace-startup.ts` is an older wrapper over the shared startup machine | `machines/runtime/application-readiness.ts` owns bootstrap, adoption and shutdown | Consolidate reusable production coordination into Local First, reconciling existing `workspace/startup` rather than adding another startup owner. Finance supplies optional seeding/integrity policy; Clipper needs no seed actor. |
| Workspace target input | `machines/workspaces/workspace-navigation.ts` resolves route/profile/transaction destinations; `worker-application.ts` receives route selection | Library target currently inferred from `identityId` | Shared lifecycle accepts an explicit target. Finance keeps URL and financial lookup rules; Clipper supplies its validated initial target. No new Clipper routing framework. |
| Selection, activation identity and scope replacement | `worker-application.ts` owns revisions, `SELECT_CONTEXT`, read binding replacement and stale report admission; shared selection API exists but is not wired into this production owner | `application-readiness.ts` owns account-bound library adoption/custody; no independent workspace selection | Reuse `workspace/workflow` and its lease contract in a shared composition. Extract remaining reusable attachment/replacement decisions from active Finance behavior. Review the older attachment chart as reference, not as proven production behavior. |
| Access observation | `runtime/worker/binding.ts` supplies workspace/membership/grant subscriptions; `worker-queries.ts` owns scoped observations and Finance projects eligibility | `library-binding.ts` checks private root ownership/version, and permissions enforce ownership | Apps supply access facts and policy. Local First owns common admission/invalidation decisions. Keep Finance membership/grants and Clipper private ownership in their schemas/policies. |
| Selected resource lifetime, invalidation and drain coordination | `worker-application.ts` and `worker-forms.ts` coordinate query/form replacement and closing | `application-readiness.ts` coordinates library binding and capture-library shutdown | Share scope correlation, immediate admission withdrawal and replacement/settlement ordering. Apps retain resource construction and native domain drain operations. Do not move article or financial workflows into the foundation. |
| Creation intent, transaction and uncertain settlement | Finance's `machines/workspaces/workspace-creation*.ts` consume shared creation/transaction APIs and supply domain writes | Bootstrap has a root write receipt; article writes have separate domain operation owners | Reuse current Local First creation/transaction custody APIs. Preserve exact admitted receipts. No second generic journal, transaction supervisor or Clipper-only bootstrap settlement owner. |
| Workspace content construction and cache scope | `runtime/worker/binding.ts` constructs workspace-filtered queries | `library-binding.ts` constructs records/library with `identityId` as library ID and an account-level current predicate | Apps construct domain capabilities for the admitted workspace lease. Split identity ID from workspace ID and include activation correlation in admission/results. Audit cache, search, draft, reader and publication paths. |
| Storage authorization and schema | Finance owns organizations, profiles, memberships and account permissions | `backend/jazz/permissions.ts` and generated schema own libraries and same-library child references | Remain app-owned. Audit account-ID assumptions, including highlight checks using `libraryId: session.user`. No common role enum or automatic shared database follows from sharing lifecycle. |
| Web/extension convergence | Finance has one web integration | Extension `account-worker.ts` uses the shared Clipper application worker with extension library/config and explicit connection confirmation | Both Clipper bindings consume the same Local First workspace resolution. Keep trusted extension connection confirmation and request continuation app-owned. |

## Shared ownership design

Compose existing Local First initialization and selection actors under a shared
workspace owner. Evolve `workspace/startup` if it can own this composition without
duplicating `workspace/workflow`; choose the public export during implementation
review. The owner receives session binding observations, explicit target requests,
target-specific access observations and domain resource drain receipts. It emits
bounded initialization provenance and selection reports. Native Db/session
objects remain behind native integration capabilities.

| Stage | Decision and owner | Completion or interruption |
| --- | --- | --- |
| Unbound | Shared owner waits for an admitted native session binding. | A new binding starts initialization/target resolution; shutdown closes without domain work. |
| Resolving | Existing shared initializer owns local evidence, authority discovery, permitted bootstrap and exact transaction settlement. App adapters supply storage leaves. | Provenance informs the initial target; it never substitutes for current access. Replacement withdraws admission and retains outstanding settlement. |
| Selecting | Existing shared selection machine correlates target request and access observation. | A usable local target can activate independently of unresolved optional provenance repair/seed work. Missing authority never proves global absence. |
| Active | Shared selection owner issues the activation lease; app creates domain resources for that lease. | Identity/client/database/access/target changes invalidate admission immediately. Optional seeding stays independent. |
| Draining | Shared lifecycle retains the original activation and awaits the app's exact resource/transaction receipts. | Only settled drain permits replacement or release. Failure/unknown settlement remains explicit; timeout or actor stop cannot acknowledge drain. |
| Unavailable, failed or closed | Shared owner reports the chosen outcome with correlation. | Retry needs admitted evidence and retained intent; late results cannot reactivate an older activation. |

This is a responsibility model, not a mandate to add one new state per table row.
Preserve independently usable local content while provenance is unresolved. Keep
Finance's route/form-specific update behavior outside the shared scope decisions,
including updates that retain resources within one workspace.

## Implementation slices and removal criteria

1. Recheck alpha.67 native identity creation/restoration APIs and existing
   initialization transactions. Select a safe offline bootstrap admission that
   both apps can consume. Device identity kind alone is not fresh-creation
   provenance. Keep missing restored data conservative. Qualify canonical-root
   convergence if that alternative is selected; deterministic IDs alone do not
   establish transaction/conflict safety.
2. Consolidate the reusable initialization lifetime and neutral result reporting
   from Finance's production `worker-forms.ts` with existing shared startup.
   Finance adopts it first; remove the corresponding app-owned coordination.
   Clipper then replaces `root-bootstrap.ts` and bootstrap orchestration through
   the same API. Preserve Finance's independent seed and integrity workflows.
3. Wire the shared selection/lease lifecycle into Finance's production worker,
   extracting reusable scope replacement decisions while preserving routing,
   forms and financial drains. Qualify the actual production path. Remove the
   older unused attachment implementation if the replacement supersedes it;
   do not retain a second selector just for compatibility with old tests.
4. Have Clipper consume that same workspace owner. Change `createLibraryBinding`
   to bind content to workspace ID/activation separately from session identity.
   Replace workspace lifecycle decisions in `application-readiness.ts`, keeping
   account presentation, capture/library operations and extension sign-in local.
   Audit authorization and every direct record construction path before schema
   changes. Retire obsolete root/lease contracts after all consumers migrate.
5. Review remaining app differences against the inventory. Common fixes must
   require one library change; neither app should implement its own equivalent
   initialization/selection/replacement statechart. Move reusable regressions
   with the shared owners and retain domain integration coverage in each app.

For each implementation slice, review the complete affected statechart before
dependent tests, then qualify public/packed exports, both production worker
bundles and native persistence/authorization. Include fresh offline startup,
cold reopen, empty restored replica, concurrent initialization, replacement,
access loss, A → B → A late results, unknown settlement and web/extension
agreement. Existing source and historical test results do not establish these
guarantees for the proposed composition.

## First extraction and qualification

The first implementation slice moves the existing production
`workerWorkspaceSeed` lifecycle from Finance into `createWorkspaceSeedOwner`,
exported through Local First's existing `workspace/startup` subpath. Finance's
export is now a typed binding that supplies `workspaceFakeData` and maps the
neutral workspace ID to its organization input. The production forms owner
continues using the same input, events and terminal result.

This preserves the existing ownership model: wait for `INITIALIZED`, invoke
one seed actor, ignore duplicate initialization, forward `SHUTDOWN` once and
wait for the child's terminal output. Unknown settlement, child errors or
missing terminal output produce `unresolved`. Shutdown before initialization
closes without creating a seed actor. The input mapper is pure; domain decisions
and database operations remain inside Finance's existing seed chart. Clipper
does not acquire an optional seed owner when it has no seed work.

This is a bounded extraction of active startup coordination, not completion of
shared workspace adoption. The older shared startup API was retained for the
first review and retired after the replacement was qualified, as recorded below.
Native initialization admission and shared selection adoption remain open. No
storage policies, data, routes, product strings or credentials change.

The reviewed implementation files are:

- `packages/local-first/src/lib/machines/workspaces/seed-owner.ts`
- `packages/local-first/src/lib/machines/workspaces/startup.ts`
- `apps/finance/src/lib/machines/workspaces/workspace-fake-data.ts`

The user's subsequent “Continue” in response to the explicit implementation
approval/testing request authorized behavioral qualification of this slice.
That approval does not authorize publishing, commits, data changes or new copy.

Qualification now covers no work before initialization, one invocation despite
duplicate initialization, shutdown while waiting/running, late completion during
drain, repeated shutdown, unresolved settlement and child failure. Generated
coverage uses fast-check seed `20261123`, 100 runs and sequences of up to 20
initialization/shutdown commands. This is bounded coverage, not an exhaustive
concurrency proof. Missing child output remains defensively classified as
unresolved; tests use typed actors with valid terminal outputs.

- Local First seed-owner and existing startup suites: 14 tests passed.
- Finance seed-policy/binding and production worker-application suites: 90 tests
  passed, including retained initialization writes and unanswered authority.
- The packed-package consumer checks declarations, public export resolution,
  one seed invocation and retained drain, and builds a self-contained worker
  using the packed `workspace/startup` export.
- Finance and Clipper production builds passed, including their worker bundles.

The native browser seed/refresh regression passed twice, with seeding enabled
and disabled. It used an isolated checkout, its own dependencies and disposable
Finance data on port 5196. This verifies seed policy and reload without
duplication; it does not prove the outstanding fresh-offline/bootstrap or
restored-empty-replica requirements.

Static validation for this review slice: Node 24.22.2, frozen offline dependency
installation in the isolated checkout, library packaging with strict publint,
Local First and Finance type/Svelte checks, workspace dependency identity checks,
and scoped formatting/lint checks passed. Initial localization generation failed
to load its CDN plugins in the network-restricted sandbox; rerunning with network
access resolved the diagnostics. The browser server also required the normal
sandbox escalation to bind its disposable listener; a denied listener was not
counted as an application-test failure.

## Fixed-binding initialization ownership and qualification

Move initialization completion/reporting and drain interpretation from Finance's
production forms owner into a shared `createWorkspaceStartupOwner` exported by
`workspace/startup`. It invokes the existing app-configured initializer; it does
not replace initialization discovery/transactions or create another SDK owner.

The input captures one native binding, initializer input and report recipient.
The typed report retains the binding, original initialization result and neutral
`identityId`/`initialWorkspaceId` provenance. Provenance is not selected access.
The app supplies a pure provenance projection. Resource replacement remains
owned by the session/runtime: close the old startup owner before releasing its
binding or starting its replacement. No mutable request-update protocol is added.

| State | Owned work and output |
| --- | --- |
| Initializing/active | Invoke the existing initializer exactly once. |
| Initializing/closing | Forward shutdown once; keep the invocation alive until its own writes/drain settle. Suppress ordinary initialized reports after shutdown. |
| Settled | Publish the result/provenance once, keep it available until shutdown, and admit no second initialization. Seeding and domain integrity remain independent. |
| Closed | Return a terminal receipt with the retained result/provenance. |
| Unresolved | Return an explicit unresolved receipt for child failure, missing output or unresolved initialization settlement; do not acknowledge safe release. |

Finance consumes the report only for its admitted binding and active lifetime.
It keeps seed/integrity forwarding as thin domain wiring. It waits for the startup
owner's terminal receipt rather than treating a previously reported result as
shutdown completion or inspecting the initializer child's private status.
Pending authority discovery can close without creating a replacement workspace;
issued writes remain owned by the original initialization transaction.

The older combined startup factory was initially retained during review. After
qualification and caller inventory, it was retired rather than transplanting
its Finance-shaped request/seed protocol into Clipper. Bootstrap admission,
selected resource leases and cross-app linking remain separate unresolved work.

The implementation now adds the shared report/provenance/receipt contracts in
`contracts/workspace-startup.ts`, the fixed-binding owner in
`machines/workspaces/startup-owner.ts`, its existing-subpath export in
`machines/workspaces/startup.ts`, and Finance adoption in
`apps/finance/src/lib/machines/runtime/worker-forms.ts`. Finance's forms owner
no longer invokes the initializer directly, examines its private status for
shutdown, or treats an initialization result as a closed-owner receipt.

One intentional settlement change needs behavioral review: an initialization
result already reported as unresolved now also prevents a later startup shutdown
from acknowledging `closed`. Previously Finance checked unresolved settlement
only if initialization completed during shutdown. Local First now owns that
interpretation for both timing cases.

The user approved qualification of this implementation with “continue” in
response to its review/testing request. Coverage includes result/provenance
correlation, single publication, unavailable/failed initialization independent
of local usability, shutdown before/after completion, unresolved results in both
timing cases, child errors, and suppression of late reports.

- Before retiring the older API, the startup-owner, seed-owner and older startup
  suites passed 24 tests.
  Startup generated coverage used seed `20261124`, 100 runs, both completion/
  shutdown orders, both known/unknown settlements and 1–5 duplicate shutdowns.
  This is bounded schedule coverage rather than a concurrency proof.
- Finance's production worker and seed-policy/binding suites passed 91 tests.
- The packed public API fixture passed declaration checks, result/provenance
  delivery, confirmed and unresolved shutdown receipts, and self-contained
  worker bundling through `workspace/startup`.

The tests exposed a host-level failure path: Finance discarded failed forms
snapshots while draining and could wait indefinitely for a closed receipt after
startup reported unresolved settlement. The worker's draining state now handles
a failed report from its admitted forms binding as `drainFailed`, retaining the
native session. Foreign-binding failures remain ignored. Both the retained-write
positive path and the unknown-before-shutdown failure path are covered through
the real Finance worker/form composition with controlled transaction receipts.

The first generated run also exposed an error in the test report sink: it counted
XState's initial event as an initialization result. The corrected sink admits
only `WORKSPACE_INITIALIZATION_RESULT`, preserving the original assertions. The
shrunk fixture is retained at
`packages/local-first/tests/reproductions/startup-owner-report-sink.json`.

Static review checks passed for this slice: shared library package/publint,
Local First and Finance type/Svelte checks (zero errors/warnings), scoped
formatting/lint, documentation links and diff whitespace checks. These results
complement the behavioral qualification above.

### Retired duplicate startup path

The caller inventory found no production user of the older combined
`createWorkspaceStartupMachine`. Its remaining references were the unused
Finance wrapper, their legacy protocol tests and a package-export fixture.
Removed the combined machine, unused wrapper, obsolete request/status contracts,
Finance reexports and tests tied only to that retired protocol. The supported
`workspace/startup` entry now exposes the two qualified production owners.

The replacement coverage stays at the active ownership boundaries: native
session readiness/replacement belongs to the shared session runtime; startup
result/drain correlation belongs to `startup-owner.test.ts` and Finance's actual
worker composition; optional seed lifecycle/policy belongs to `seed-owner.test.ts`,
Finance's binding suite and its seed-enabled/disabled browser regressions.
Historical research references to the retired API remain provenance, not advice
to recreate it. This private workspace package has not been published.

After retirement, the shared startup/seed/native-session suites passed 55 tests.
Finance's worker/seed suites passed 91 tests; packed exports, both production
builds, static checks and formatting/lint passed against this reduced API.
The native seed-enabled and seed-disabled browser
regressions both passed with the production startup owner before the unused
legacy path was removed; no executed browser path used that legacy API.

## Clipper canonical-root initializer adoption design

Clipper's current schema authorizes exactly one private root with
`id === ownerId === session.user` and `bootstrapVersion === '1'`. Retain that
canonical ID instead of creating a second workspace/provenance table or changing
storage policy. Missing replica evidence can ensure only that same root; it
cannot allocate a replacement ID. Native convergence and persistence still need
qualification for the new composition.

Extend the existing Local First initializer with optional canonical-root storage
facts: canonical ID and compatible/missing/incompatible status. Clipper supplies
those facts from its current root read without directory/profile or server facts. The shared
machine rejects mismatched/empty IDs, mixed directory evidence, incompatible
roots and prepared targets outside the canonical identity. Compatible roots
return locally without a write. Missing roots enter the existing prepare/bootstrap
path directly; Finance supplies no canonical facts and retains authority discovery.

Preserve the exact typed successful bootstrap receipt on the shared ready result.
Clipper uses it for its existing independent global-status observation; existing
local roots do not acquire a new-write or remote-acceptance claim. The app adapter
issues one canonical upsert and waits for that write's local receipt as one native
write leaf. It does not implement another read/check/write statechart or actor
supervisor. Shared initialization/startup/resource owners retain lifecycle decisions.

Unknown settlement cannot acknowledge clean shutdown or start a replacement
binding. Retain an issued receipt on failure and preserve it through unclean
application closure; the native host must continue to refuse clean release.
No automatic replay, new workspace controls, membership roles, schema migration
or changes to extension authentication are included in this slice.

Review the shared initializer changes, Clipper's thin bootstrap adapter and its
readiness projection before adding/running their behavioral tests. Required
qualification includes canonical existing/missing/conflicting facts, refusal of
different prepared IDs, Finance's partial-replica/authority behavior, interrupted
write settlement, native concurrent ensure/reopen, web/extension convergence
and existing offline first-use/cold-reopen scenarios.

The implementation now replaces Clipper's root bootstrap statechart with a typed
configuration of `createWorkspaceInitialization`, including one selected native
upsert/local-wait leaf. Clipper's application owner passes the admitted identity
explicitly, projects canonical conflicts into its existing presentation, and
uses the typed persistence receipt for existing sync feedback. It refuses clean
release on unresolved local settlement or unexpected initialization failure.

The shared initializer now retains closing/cancelling states through bootstrap
completion, including a child that cannot cancel an already issued atomic write.
It retains typed persistence on ready/settled interruption outputs. Bootstrap
logic accepts its concrete full event protocol via a defaulted generic parameter,
so Clipper's async leaf needs no cast or duplicate app-level supervisor; existing
Finance actor configuration keeps its current default command contract.

The user's subsequent `Continue` approved qualification of this implementation.
Clipper's bootstrap inputs and assertions now use the shared initializer contract;
the populated-startup browser regression observes the shared initializer's ready
result and verifies that opening existing data does not enter bootstrap.

Review-stage checks passed: Local First package/publint and source types, Finance
type/Svelte checks, Clipper application source-only type/Svelte checks, Clipper's
production build including its application worker, scoped format/lint, document
links and whitespace checks. The source-only Clipper configuration is generated
inside this isolated checkout's ignored `.svelte-kit` directory; it excludes the
pending bootstrap test fixtures and does not replace their qualification.

### Canonical initializer qualification (2026-11-23)

- Shared initialization/extraction/startup/seed suites: 35 tests passed.
- Finance initialization, production worker and seed suites: 104 tests passed.
  Warm initialization provenance, incomplete local replicas, authoritative discovery,
  cancellation, bootstrap conflict and rollback behavior remain covered.
- Clipper bootstrap/readiness/extension sign-in suites: 38 tests passed. Failed
  local receipts retain the exact write and refuse clean native release, including
  shutdown before or after failure. Noncancelable successful writes drain before
  closed/cancelled completion; shutdown retains priority.
- Native Clipper binding suite: 3 tests passed. Four concurrent owners using the
  same native Db converge on one canonical root; a fresh binding reopens without
  an ensure. This is not evidence for independently replicated concurrent tabs.
- Packed public consumers passed types, execution and self-contained worker checks,
  including existing/missing canonical roots through the public initializer export.
- Production offline shell suite: 6 targeted browser cases passed. First use works
  in Chromium, Firefox and WebKit. Abrupt worker termination/full offline restart,
  first-install failure/retry, and edits retained through two full browser restarts
  reconcile to an independent restored profile. App and authority endpoints were
  stopped for the cold offline checks.
- Native authenticated offline suite: existing and expired identities each passed
  two full browser restarts and reconnection/reconciliation (2 cases).
- Extension explicit sign-in and stale-account refusal passed. Account switching
  and capture into the restored web library passed on a diagnostic run. Its first
  run failed opening web account settings before restoration began; that navigation
  failure did not reproduce, so its cause remains unresolved. No timeout or
  assertion was weakened.
- Full Clipper web/extension checks, Local First library checks, Finance checks,
  production offline builds and extension production build passed.
- The populated-startup browser regression passed after its diagnostics were
  adapted to the shared initializer (1 case). Both shared libraries packaged
  successfully with strict publint; workspace peer links passed.

The disposable native test server initially required elevated listener permission;
the authorized rerun passed. No application data, production authority, credentials,
schema policy or dependency versions were changed. `origin/main` was fetched again
and remains `e7b8f5e7` (PR #54), the implementation baseline.

Remaining acceptance work includes independently replicated concurrent startup,
unanswered connections/partial replicas/later permission rejection, and the
neutral startup report/selection/access lease adoption still listed above.
Canonical-root qualification does not claim those remaining lifecycle requirements
are complete, nor does it establish cross-app membership or database linking.

## Clipper shared startup owner adoption

The next focused implementation binds Clipper's existing initializer to
`createWorkspaceStartupOwner`, the exact factory used by Finance's production
worker. The app adds no startup supervisor or persistence workflow. It supplies
the initializer and a pure ready-result-to-provenance projection.

Clipper's startup operation is finite: initialize the admitted native binding,
receive its neutral report, request startup closure, then consume the terminal
receipt before opening content. Finance retains its owner until its worker's
shutdown because its optional seed/integrity consumers use the report during
that lifetime. Both integrations use the same shared initialization/report/drain
implementation; app-owned domain consumers determine their required lifetime.

Ownership and admission states:

- `bootstrapping` invokes the shared owner with the admitted root, native identity,
  recipient and unique adopted-binding object. Only a report for that exact
  adoption requests closure. Reusing an identity/native binding after another
  adoption cannot admit an earlier report.
- `settling` waits for the shared owner's terminal receipt after acknowledging
  the report. Account replacement and shutdown change only the admission
  destination here; they must not send another command to a child that may have
  completed while its terminal notification is queued.
- `replacing` and `stopping` preserve their existing priority and wait for the
  same receipt. Reports arriving after interruption cannot reopen the library.
- Terminal `closed` output retains the exact initializer result and persistence
  receipt. Existing/create/conflict/failure presentation remains Clipper-owned.
  Unresolved output, absent initialization or unexpected owner failure refuses
  clean release and retains an issued write where available.

Changed implementation files are `root-bootstrap.ts` and
`application-readiness.ts`; the shared factory and Finance binding do not change.
No content schema, storage permissions, native connection policy, product copy,
selection/lease API or extension sign-in policy changes belong to this slice.

The user reviewed this implementation and approved qualification with `continue`.
Required
qualification includes ready/create/conflict output, foreign/earlier-adoption
reports, shutdown/replacement before report and between report/terminal receipt,
unresolved settlement and unexpected initializer failure. Existing native
offline/restoration/extension regressions must be rerun for the new composition;
the preceding qualification only covers the earlier direct-initializer binding.

Review-stage checks passed for this binding: full Clipper web/extension type and
Svelte checks (zero errors/warnings), production web/worker build, scoped
format/lint and whitespace checks. No behavior tests for this slice have been
added or run at that review checkpoint. The latest fetch still resolves
`origin/main` to `e7b8f5e7`.

Qualification now includes 47 passing Clipper bootstrap/startup/readiness/extension
sign-in tests and 10 passing shared startup-owner tests (including the existing
100-run generated settlement/shutdown campaign). The new race fixtures inject
interruption after the shared report is acknowledged and before the queued
shutdown completes. They cover shutdown and account replacement, foreign reports,
and A → B → A with the same native account but a different adopted-binding object.
Existing unknown-write and native-session-failure drain cases also pass through
the new shared owner.

The first race fixture used a retired XState inspection event and did not fire.
It now uses the installed v6 actor-topology/transition protocol and correlates
actor references rather than reading an unsupported field. The tests retain
their intended interruption interval and assertions; no production workaround
or timeout increase was introduced. Full Clipper web/extension checks pass with
the corrected fixtures. Native browser qualification follows below.

The new shared startup composition passed all 8 targeted production offline
browser cases: Chromium/Firefox/WebKit first use, abrupt worker termination and
cold offline reopening, first-install retry, retained annotation edits over two
browser-process restarts, and existing/expired authenticated identities over two
offline restarts with reconciliation. The extension production build passed;
all 3 account-switching, explicit sign-in and stale-account browser cases passed
on their first run in this qualification. The earlier direct-initializer slice's
navigation failure did not recur; this does not establish its original cause.
The populated-library restart browser regression also passed (1 case), including
existing-root readiness without another bootstrap, bounded rendering, lazy search
and direct reader access. This slice therefore passed 57 targeted unit/generated
tests and 12 browser cases, plus full Clipper type checks, production builds,
scoped format/lint and whitespace checks.

These checks use disposable profiles/authorities and isolated generated output.
No production data, schema permissions or dependencies changed. Shared selection,
access leases and the independent-replica/connection/permission scenarios remain
open as recorded in the feature specification.

## Selection integration continuation

The qualified initializer/startup implementation was committed as `090e33b5`
after the user's explicit `Commit and continue` instruction. The subsequent
[selection integration design](selection-integration.md) traces Finance's active
`SELECT_CONTEXT`, retained read/form bindings and full domain-drain protocol.
It identifies the prerequisite identity/access/resource split, the existing DLF
selector to reuse, and the shared receipt boundary both apps must consume.
The first small source extraction below prepares that boundary. It does not
introduce an unused selector, silently reinterpret route revisions as leases or
claim that changed observations acknowledge native resource drain.

### Shared observation lifetime

Finance's production `worker-queries.ts` contains the callback lifetime used for
all 15 query subscriptions, including identity, directory and target-access facts.
The new DLF `data/observation-workflow` export extracts its active-callback guard,
subscription ownership and disposal-failure boundary. Finance now supplies typed
value/failure reports and its existing `reportDisposalFailure` callback. Clipper's
library collection consumes the same factory in place of its separate subscription
callback. Native schemas, subscription construction, fact decoding and report
correlation remain app-owned.

The resource model is one invoked callback actor per native subscription. It
admits source values/failures while active, marks callback admission withdrawn
before calling disposal, and releases the returned subscription. Synchronous
subscription-construction errors report failure through the same typed path as
native read failures. Disposal errors use Finance's existing host failure signal;
Clipper initially retained its existing thrown-disposal-error behavior. Qualification
below replaces that insufficient host boundary with Finance's explicit failure
signal. Late source callbacks
after disposal cannot publish into the parent. There is no new selection policy,
session owner, operation supervisor, retry, polling or available-empty fallback.

Source files for this batch are the shared factory/public export and the two
production consumer bindings. The selection integration design and app integration
guide record the boundaries. The identity/access/content-owner split and actual
selection-lease adoption remain subsequent work.

The user's `Make a PR so we can keep track and continue` instruction approved
continuing qualification of the reviewed extraction. Required checks
include synchronous/asynchronous publication, absent subscription, startup/read
failure, late callbacks during/after disposal, exactly-once disposal and disposal
failure propagation, plus actual Finance query and Clipper collection behavior.
Packed export and native browser qualification are required after review;
previous initializer/startup results do not qualify this extraction.

Review-stage checks passed: both shared libraries packaged with strict publint,
DLF library checks, full Finance and Clipper web/extension checks (zero errors and
warnings), both app production builds, workspace peer links, scoped formatting/
lint and whitespace checks. No behavior tests were added or run at that review
checkpoint. The extraction was subsequently committed as `a2d3479e` and pushed
with the qualified startup work into [draft PR #55](https://github.com/delightful-labs/delightful-labs/pull/55).

The shared observer tests pass 6 cases, including a 100-run generated callback/
disposal campaign. The packed consumer passes public types, actual execution,
and self-contained worker bundling through the published export map. Finance's
84 production-worker tests pass, including subscription construction failure,
retired A → B → A callbacks, native read failure and disposal-error refusal.

Clipper qualification exposed a pre-existing host boundary gap: a throw during
collection callback teardown did not surface as a library-root error. The actual
account host must receive failure before consuming the library's completion.
Clipper now supplies that explicit host-failure callback just as Finance does;
the account owner checks it before continuing restoration or replacement and
returns an unclean drain instead. The shared observer factory remains unchanged.
The library's report-before-completion test and all three account-host shutdown/
restore/replacement failure cases pass. No new product copy or native session
supervisor was introduced. Current Clipper library/readiness coverage passes
65 tests. Native browser qualification and final checks follow this change.

Final local qualification passed:

- The complete DLF suite: 1,318 tests. Hosted CI exposed one missed notebook
  initializer expectation; it now checks the exact successful persistence receipt
  added by the shared initializer contract. No assertion was weakened.
- Finance's 84 worker tests and Clipper's 65 collection/readiness tests, plus the
  packed public observer consumer's types/execution/worker bundle.
- Finance's 4 production-worker browser cases: cold reads/saves with an unanswered
  connection, cold offline operation, an established connection that stops
  answering, and actual permission rejection following local success.
- Clipper's 8 production offline cases, 3 extension account-convergence cases,
  populated-startup regression and full 22-case account browser spec. Local
  account tests retain the original assertions and timeouts.
- Both app type/Svelte checks, production builds and scoped formatting/lint.

On the initial pushed head, hosted web CI failed 11 account cases, largely at
the root-sync status assertion. Its focused and full local reproductions passed;
the hosted cause remains unresolved. CI now retains failure traces and uploads
the web test-result artifacts, using the existing pinned artifact action. This
adds diagnostics without changing tests, retries, timeouts or pass criteria.
The PR stays draft while that hosted qualification and the selection/lease work
remain open. Hosted results and local qualification must be distinguished.

### Hosted failure follow-up

On `6ecbf452`, Foundation checks passed; Clipper worker/offline/extension jobs
passed, but the web job still failed. Its retained trace identifies a Vite full
reload in the first account case and several changing dependency hashes. The
new `workspace/initialization`, `workspace/startup` and `data/observation-workflow`
imports were absent from the existing explicit prebundle list. They are now
included. The full 22-case account spec passed from a cleared dependency cache in
this isolated checkout, including its unchanged zero-full-reload assertion.

Finance's workspace, startup, authentication, permission and application-1 browser
jobs passed. The application-2 artifact showed a single transfer-total assertion
with no expenses in the current period. Its fixture is dated October 25, while
the overview defaults to the latest 30 days: the row fell outside that range on
November 24 UTC while still appearing in the local November 23 range. That test
now selects an explicit October period through the existing UI before asserting
the same $1.00 total. The targeted native browser case passed. These are narrow
configuration/fixture corrections. Hosted requalification on `2d128916` passed
all Foundation, Clipper and Finance workflows, including both previously failing
browser jobs. This qualifies that pushed head, separately from the access-owner
extraction below.

## Finance access-observation boundary

The next source extraction follows the three-file batch listed in
`selection-integration.md`. `worker-workspace-access.ts` now owns the existing
profile, directory, target workspace and membership observers. It receives an
admitted native binding/target, retains the existing cached identity/directory
inputs, publishes a correlated facts selector and distinguishes unknown/null
rows from failed reads. It issues no workspace lease or eligibility verdict.

`worker-queries.ts` composes those facts with its remaining financial content
reads. It checks the access facts' binding before consumption and preserves the
existing aggregate read-failure behavior and combined query-view contract. The
Finance event projection over DLF's observation factory is shared by both groups
through `worker-query-observation.ts`; there is no duplicated subscription or
disposal lifecycle. Financial schemas, native query construction and policy stay
in Finance. The original `FinanceWorkerReady` type export is retained.

This is a source ownership boundary, not yet a lifetime cutover. The current
query owner still invokes the access group. The future shared selection host
will place it outside selected content resources so permission loss and unknown
access remain observable while content drains. Forms, startup/seed controllers,
route retention, financial writes and their native drain acknowledgements have
not changed in this batch.

The user approved qualification of the displayed source extraction with
“continue” after the implementation-review handoff. Required
qualification includes cached profile/directory startup, global/no-target reads,
unknown and denied target facts, read/construction failure propagation, disposal
failure, foreign bindings and old callbacks after A → B → A. Existing Finance
worker, workspace, permission, native offline/authority and retained-form tests
must qualify this new composition rather than relying on the earlier flat query
owner's results.

Source-stage verification passed: Finance source checks (zero Svelte errors or
warnings), test-fixture TypeScript checks and the production build. These are
static/build checks only; behavior qualification is recorded separately below.

Qualification after review passed:

- 102 Finance worker tests. The 18 added cases cover cached/global access facts,
  unknown versus absent target evidence, all four subscription construction/read/
  disposal failure sources, foreign bindings and retired A → B → A callbacks,
  parent content withdrawal and nested access-disposal failure during host close.
- 49 production browser cases across `multiple-workspaces.e2e.ts`,
  `permissions.e2e.ts` and `workflow-completion.e2e.ts`, including selection,
  observed membership loss, native authorization, retained forms and offline saves.
- Four production startup cases with disposable native authorities/profiles:
  cold browser restart offline, cold restart with an open unanswered connection,
  an established connection becoming unanswered and real later permission rejection
  after a locally successful save.

No retries, longer timeouts or weakened assertions were required. The shared DLF
implementation is unchanged in this slice. Its previously qualified observation
factory remains the subscription/disposal owner for both app consumers. New-head
hosted checks remain separate from these local results.

## Finance access/content observation lifetimes

The user's instruction to continue through the night, including tests, authorizes
implementation and qualification for the remaining PR work. It supersedes the
per-slice test-review pause for this task; commit/PR tracking authorization remains
in force. This does not authorize merging or production deployment.

The application ready state now invokes access observations outside its nested
financial reading/read-failed states. The financial query owner contains only
its eleven content subscriptions. A pure projection combines their facts with
the access owner's public facts; subscription and disposal behavior still comes
from the existing shared DLF implementation.

Same-workspace route changes restart only financial reads through a private
self-coordination event. Workspace/native replacement establishes a new access
binding as well as a new read binding. Explicit retry, restoration settlement,
cancelled restoration and sign-out continuation also establish fresh access
attachments, including when the SDK returns the same identity binding. Financial
read failure releases financial subscriptions and retains live access observations.
Read/construction/crash failures withdraw affected command admission; teardown
failure still prevents clean native release.

The existing worker suite now has 104 passing cases, adding real ownership checks
for retained access through content changes and live access after financial read
failure. The same-binding failed-restoration test also rejects an old access token
against the reopened observer. The 49 workspace/permission/form browser cases
passed. Four cold/native startup cases also passed: offline restart, cold open
but unanswered connection, an established connection becoming unanswered and
real later authority rejection after local persistence. The final source and
test-fixture type checks passed with zero Svelte errors/warnings; formatting and
whitespace checks passed. Hosted qualification must be checked for the new head.

The session-bound forms owner is unchanged. Financial operation drain/identity
controller separation and actual DLF workspace lease adoption remain required;
this observation-lifetime prerequisite does not claim those are complete.

## Identity controller group extraction

`worker-identity-controls.ts` now owns the existing startup, optional seed,
workspace creation, profile-name/avatar and navigation children. Its public
selector reports only identity facts and its observed lifecycle. It preserves
Finance's profile schemas, creation binding, navigation generations, startup
provenance and each child's exact supported shutdown/result protocol. The shared
DLF startup/seed implementations are unchanged.

`worker-forms.ts` composes this owner with its financial children through the
existing combined public view. It forwards typed identity commands/observations,
consumes initialization facts to update financial integrity, and waits for one
aggregate identity-close receipt alongside the existing financial receipts.
A failed identity group or unresolved startup/seed result cannot acknowledge clean
native close. The child still has the combined forms owner's lifetime in this
extraction; lifting it outside the leased financial group remains the next step.

The 105 worker tests pass, including a new production-parent test holding a
profile save across host close. Native SDK/store closure waits for the issued
save and the identity group's real aggregate receipt. Existing held startup,
unknown settlement, navigation, restoration and financial drain cases also pass.
Final source and test-fixture type checks passed with zero Svelte errors/warnings.
Formatting/whitespace checks passed. Native qualification passed 62 browser cases:
49 workspace/permission/profile-form cases, four cold/offline/unanswered-authority/
later-permission-rejection cases, and nine native worker cases across Chromium,
Firefox and WebKit (initialization/offline marker reuse, navigation drain and held
archive before native close). All retained their existing assertions/timeouts;
no retries were needed. New-head hosted qualification remains separate.

## Financial controller resource group

`worker-financial-controls.ts` now owns the financial domain children and their
existing parallel drain receipts. It consumes initialization as a typed fact and
has no startup, seeding, profile, workspace-creation or navigation children.
`worker-form-dependencies.ts` derives narrower identity and financial dependency
sets; the financial owner cannot access those identity controller dependencies.

`worker-forms.ts` is now a composition of the two groups, retaining the current
worker command/view contract and refusing file/transfer resources through the
existing fallback paths. It forwards observations and initialization facts,
classifies active child failures, ignores successful terminal snapshots until
terminal receipt handling, and waits independently for both aggregate receipts.
No domain write, role, validation or persistence policy was rewritten.

All 107 worker tests pass. One new case holds a profile save and financial archive
simultaneously, settles the financial group first, and proves native SDK/store
closure still waits for the identity receipt. Existing forced child completion,
unknown startup settlement, held creation/archive, restoration and navigation
cases pass. Source and test-fixture type checks pass with zero Svelte diagnostics.
The other new case catches an older financial success being published under newer
workspace observations. Financial public reports now pair the view with its exact
observation; the facade only consumes a currently correlated pair. Temporarily
removing that guard made the regression fail with the old workspace's success
visible three times under the new scope. The corrected full worker suite passes.
The corrected source passed 62 native browser cases: the 49 workspace/permission/
form cases, nine worker cases across Chromium/Firefox/WebKit and four cold/offline/
unanswered-authority/later-permission-rejection cases. Final source and test types,
formatting and whitespace checks passed. This is not yet shared lease adoption;
new-head hosted qualification remains separate from local evidence.

## Shared selected-resource owner

`workspace/resource` now exports `createWorkspaceResourceOwner`, with public
contracts under `workspace/resource-contracts`. It invokes the existing shared
selector for one fixed native attachment and one concrete app resource actor.
The app supplies pure input/view/failure/receipt projections and a typed shutdown
command. Both source and public consumers retain complete concrete event/input/
snapshot/output types without assertions or XState patches.

The owner enforces exact-lease command admission, withdraws it on invalidation,
issues resource shutdown once, retains the exact selector drain token and waits
for real settlement before replacement. Pending selection stays with the existing
selector. Shutdown wins pending replacement. Active failed/crashed resources,
missing/unresolved output and selector failure cannot fabricate clean release;
live unresolved resources stay invoked. Unexpected but demonstrably released
completion reaches the selector's explicit-retry failure path. Public reports
retain correlated scope/lease/receipt facts and never expose an old resource view
as a new activation.

Qualification passed: all 1,340 DLF tests across 66 files, including 22 new cases
and 100 generated pending-request schedules (seed 20261124). The controlled
resource records commands during drain and every shutdown delivery, so its own
refusals cannot mask owner defects. Real parent bursts cover immediate selection/
access invalidation followed by a retired command. Selector crash, unsolicited
closure, missing/unknown receipts and retained live failed resources are covered.
An owned-payload case proves refused commands release exactly once before
selection, during invalidation/closing and under unresolved custody; admitted
commands reach the resource instead. A parent burst preserves host-close priority
after unsolicited resource completion. Apps supply payload cleanup through the
optional queued refusal leaf.
Full source/Svelte/test types pass with zero diagnostics; scoped formatting/lint,
package/publint and complete public consumers pass. The new public producer also
passes from an actual packed package, including concrete command type refusals,
execution through held replacement/close and self-contained ES-module workers.

This shared owner is not yet adopted by production apps. Finance must bind its
financial/resource group first and remove the corresponding manual decisions;
Clipper must then consume the same implementation. Native app qualification and
remaining independent-replica canonical startup proof remain required.


## Native observation release receipts

DLF's existing `createBoundObservationLogic` now has an opt-in explicit `RELEASE`
command and `released(input, outcome)` projection. The native callback withdraws
admission before disposal, calls the disposer once, and publishes a receipt only
after actual return. Acquisition/disposal failure reports unresolved custody;
forced stop never publishes clean release. Existing stop-only consumers retain
their prior behavior. The packed consumer executes both clean and failed receipts.

Finance's eleven content observers use this same implementation. Their query
owner retains invocations while consuming each unique binding/source receipt,
withdraws rows during release, preserves close priority over read-failure drain,
and distinguishes failed reads with released resources from unresolved cleanup.
Its input now requires only the eleven content capabilities. Identity/access
observers remain independent. The production application still owns this query
group directly pending its move into the shared leased resource.

Qualification: 113 Finance worker/query tests pass (107 existing worker cases and
six query release cases). They cover all eleven native disposer calls before
completion, read failure, acquisition/disposal faults, missing/foreign/duplicate
receipts and a real parent failure/close burst. Source and test types pass with
zero Svelte diagnostics. All 62 native Finance browser cases pass: 49 workspace,
permission and form cases; nine worker cases across Chromium/Firefox/WebKit; and
four cold/offline/unanswered-authority/later-rejection cases. No retries or timeout
changes were needed. DLF adds six observation cases, including 100 generated
release/stop schedules (seed 20261126). All 1,346 DLF tests across 66 files pass.
Final complete source/Svelte/test types, package/publint, complete public and
packed-consumer execution, scoped lint/formatting and workspace links pass.

## Concrete Finance workspace resource composition

`worker-workspace-resources.ts` combines the existing financial controller owner
and content query owner for one immutable workspace lease. It waits for matching
binding/target observations before constructing either child. Financial controllers
outlive subordinate route-read replacement; old queries must return actual release
receipts before the latest route reads can start. Shutdown wins pending route
replacement and waits for both terminal receipts. Query disposal failure, financial
failure or unsolicited child completion retains unresolved custody and live
siblings. The public projection retains exact observation/read correlation.

Five new concrete-actor cases pass alongside the existing worker/query coverage
(118 cases total). They prove matching observation admission, retained financial
identity across query replacement, ignored retired callbacks, real cleanup before
clean closure, disposal failure and live sibling retention after unsolicited
financial/query completion. Full Finance source/Svelte/test types pass. This group
is not yet wired into the production native composition; its production and native
qualification follows with shared lease adoption. The fixture constructs the same
public financial-group producer instead of reading framework implementation fields.

The public DLF resource producer also distinguishes its full actor event type from
its externally sendable command type. The latter excludes XState internal events;
it cannot replace the full invocation type because the pinned actor scope retains
that internal protocol. The checked packed consumer includes a real internal event
and rejects attempts to send it through the lease envelope. No casts or framework
patches are used.


## Finance production lease adoption

`worker-forms.ts` now invokes the shared DLF resource owner, with identity controls
alongside it. The owner invokes the concrete financial/query resource group for
an admitted lease; `worker-application.ts` no longer invokes content queries or
restarts them directly. Native access observation remains outside that group.
The native producer supplies the eleven existing content capabilities and its
current cleanup-failure boundary. Apps still own domain policies, writes and
financial drain receipts; no domain statechart moved into the generic owner.

Public content facts are consumed only for the current native binding, actual
public forms lease, target, read binding and locally allowed access. Revocation
withdraws rows and views immediately. Same-workspace route reads retain both the
lease and financial controllers. Unknown access allocates no content resources,
while profile/creation/navigation remain usable. A known, permitted explicit
workspace no longer waits for the directory response; unscoped catalog resolution
and read/access failures retain their own gates. Startup feedback likewise remains
independent of financial construction.

A correlated sent-observation record prevents queued old child reports from
resending an already-issued observation. The first integration run exposed that
amplification; the corrected original URL-read regression and complete affected
suite pass. Loading reports retain existing forms only within an unchanged lease.
Cleanup failure has priority over later failed group reports. The obsolete unused
selection-attachment wrapper and its private tests are retired in favor of the
qualified shared owner and production-parent coverage.

Qualification passes: 161 worker/query/navigation cases, complete source/Svelte/
test types with zero diagnostics, scoped formatting, and all 62 native Finance
browser cases. Native coverage includes 49 workspace/permission/form cases, nine
worker cases across Chromium/Firefox/WebKit, and four cold/offline/unanswered-
authority/later-permission-rejection cases. No retries, longer timeouts or weaker
assertions were used. Existing held-write A → B → A coverage now proves no pending
workspace constructs before the original receipt, then only the latest A starts.
New parent cases exercise unknown/partial catalog evidence, same-workspace lease
retention and revocation/regrant with held writes and rejected retired facts and
lease commands. Full Local First formatting also passes after correcting the
new public documentation example's indentation, the sole failure in the previous
head's hosted Foundation run; hosted Finance and Clipper passed on that head.

This establishes production Finance lease/resource ownership. Activation origin
correlation for delayed UI/worker requests remains explicitly tracked in
`selection-integration.md`, alongside Clipper adoption and independent-replica
native qualification. The feature and draft PR remain incomplete until those
requirements are satisfied. Production build qualification is recorded below.

Final qualification after retiring the obsolete wrapper: all 1,840 Finance unit
tests across 138 files pass, along with the production build, final source/test
types and workspace dependency links. The targeted 161 cases and native 62-case
run above retain their separate scope. Shared library runtime source is unchanged
in this adoption slice; its full formatting check passes with the documentation
example correction.

## Finance command activation origin

Financial transport commands now carry the originating native forms attachment
revision and DLF lease epoch. Route/session revisions remain separate. Missing or
retired activation facts cannot authorize a command after same-route revocation,
regrant or same-binding forms reattachment. Window-owned ledger navigation and
private backup/bank admission use the same correlation. Identity commands remain
available without a financial lease. Native transfer requests retain the actual
lease object, and request/cancel replies use the actor's unique native session ID
instead of its reusable child name.

The access owner retains already-known, matching local membership on same-binding
forms retry; fresh native bindings and targets inherit no access. Real null/failure
observations still withdraw admission. Parent tests cover repeated lease epochs
across distinct attachments, refusal cleanup of owned file/secret capabilities,
and retired native requests against the actual bound database.

All 1,855 Finance unit tests across 139 files pass. Native qualification passes
85 cases: 69 application/permission cases including pagination and transfers,
12 worker cases across Chromium/Firefox/WebKit, and four cold/offline/unanswered-
connection/later-rejection cases. The real-client activation regression compares
old and fresh commands with the same current route metadata and verifies actual
native archive calls and persisted rows. The sample-batch handoff test now checks
that B stays blocked until A's held write settles and never displays A's progress;
native row counts still prove the write was not retargeted. This corrects the sole
Finance hosted failure on `209a2905`; Foundation and Clipper passed on that head.
Source/Svelte/test types and scoped formatting pass. Clipper lease adoption and
independent-replica qualification remain open.

## Clipper explicit native target and ongoing access capability

`createLibraryBinding` now separates identity and workspace inputs; the production
account producer passes the canonical identity ID explicitly. Native root queries,
records and library construction use the workspace input. A local native root
subscription supplies ongoing allowed/unknown/denied facts and a distinct error
callback for the upcoming shared resource-owner integration. Its disposer does
not own the underlying identity client. Application readiness does not consume
this capability yet, so this slice does not claim production lease adoption.

All 75 affected library/readiness/native-binding/worker-binding cases pass,
including two new real-policy fixture cases: unknown empty-root evidence becomes
allowed after actual local persistence without a startup report, and a different
explicit target never falls back to an existing identity root. Full coordinator,
web, service-worker and extension type checks pass with zero Svelte diagnostics.

## Clipper explicit collection release receipt

The production library now opts into the existing DLF observation `RELEASE`
protocol. Its collection lifecycle consumes only the original capability's
receipt after shutdown, then joins that receipt with the existing domain drains.
Repeated shutdown issues one disposal. Terminal output is explicitly released or
unresolved; unresolved output retains the original capability. The readiness host
requires the released output before restoring, replacing or closing cleanly.
This reuses Finance's observation receipt semantics without adding a second
resource-disposal implementation.

All 1,016 Clipper unit tests across 154 files and full coordinator/web/service-
worker/extension type checks pass. Tests cover missing and unrelated receipts,
failure without an optional diagnostic callback, subscription acquisition failure, exactly-once
disposal and held writes that outlive collection release. All 38 native browser
cases pass: 22 account cases, the complete 12-case production offline suite, one
populated-startup case and three extension offline/restoration/teardown cases.
Both offline production builds and the extension build pass.

The first development browser run remained waiting when a stale isolated
Vite cache supplied the pre-receipt DLF observer. Inspection confirmed the cached
bundle lacked `RELEASE` handling while the installed package contained it.
Removing only this worktree's generated cache produced the passing cold 22-case
run; no receipt gate, assertion or timeout was weakened. Production bundles use
the current implementation and pass separately. Shared lease adoption remains
open and follows this qualified terminal-receipt boundary.

## Clipper production lease adoption

Clipper now consumes the same DLF resource-owner factory as Finance. Its native
library resource acquires one app-owned capability and invokes the existing
capture/reader/search/image/write library. DLF owns selection, exact lease
admission, invalidation, replacement sequencing, drain tokens and unresolved
resource custody. The app controller keeps native root-access observation outside
that lease and joins its actual disposal receipt with shared-owner completion.
The immutable input binds a native account and fresh attachment; the explicit
canonical target is supplied separately by the native access capability.

Readiness no longer maintains a mutable set of adopted bindings or the
LIBRARY_BOUND/ADOPT/LIBRARY_ADOPTED handshake. Bootstrap retains only its immutable
attachment, and selected library construction waits for ongoing allowed evidence.
Identity or workspace changes invalidate even a reused native binding object.
Recovery remains identity-bound and is retained across library changes when its
native capability/source are unchanged. Existing native session closure remains
outside library selection.

Web intents, tag editing, reader-surface offers and extension saves capture their
original exact lease in a native command capability. They use the shared owner's
command envelope and never upgrade old commands to the latest selection. Refused
reader offers acknowledge their existing Window resource owner, including when
the original controller is already closed. Missing/failed access and issued writes
do not authorize a replacement. Unresolved release retains the live controller,
blocks restore/replacement/clean SDK closure and uses existing cleanup-failure
feedback. The extension's confirmed-account requirement is preserved.

Qualification: all 1,023 Clipper unit tests across 155 files pass, plus 75 focused
integration cases. The subsequent native-refusal/diagnostic edge changes pass 43
owner/readiness cases. All 38 native browser cases pass on the new production
composition: 22 account, all 12 production offline, one populated startup and
three extension offline/restoration/teardown cases. Both offline production builds
and the extension build pass. The new resource subpath is prebundled for cold
development startup. Source/type and scoped formatting qualification follow below.

This closes production adoption, not the remaining independent-replica,
unanswered-authority, partial-replica and later-rejection acceptance work. The
full feature and draft PR remain open. Hosted Foundation and Clipper passed on
`9d474314`; Finance passed its application shards but its workspace shard timed
out in the shared-workspace profile-edit case, which is retained for reproduction.

Final Clipper production-adoption qualification: full coordinator/web/service-
worker/extension type checks pass with zero Svelte errors or warnings; scoped
formatting, lint and diff checks pass. The final held-write/refused-surface and
native diagnostic changes pass the 43 owner/readiness cases. No timeout, retry or
weaker native assertion was introduced.

## Independent native canonical startup

The new `workspace-startup.spec.ts` qualifies the production Clipper initializer
with two independent native browser replicas, not multiple actors over one Db.
A third disposable context provisions the identity without running application
bootstrap, then closes its SDK session. Each empty replica restores that identity
into its own context/store. A barrier holds both actual native root reads at
missing before either initializer may write. Both production initializer actors
then persist the same canonical root locally; both exact global write receipts
settle. Independent remote-tier queries each return exactly one root with the
original identity ID, owner and bootstrap version. The test passes against a real
disposable authority; source/test types and scoped formatting pass.

This proves the concurrent missing-root case for Clipper's canonical adapter.
It does not substitute for partial-replica, unanswered-connection or later
permission-rejection cases, nor claim all native schedules are explored.

## Identity commands across selected-library changes

Finance profile intents now retain their originating native session scope while
financial intents retain workspace/lease origin. A parent regression reproduced
the lost same-identity profile submission after workspace revision changed, then
verified acceptance and refusal of another session. All 1,856 Finance unit tests,
source/Svelte/test types and five native profile/permission cases pass.

Clipper account, recovery and OAuth intents now use the existing recovery owner's
native actor-session identity separately from the selected library UI scope. The
controlled regression reproduced a recovery HIDE lost during library admission;
it now also covers invalid restoration, reopening and retired identity refusal.
Web and extension producers capture the proper identity scope. Worker restoration
fixtures retain their A → B → A isolation and held native reader-receipt assertions
while correlating identity recovery with the correct public scope.

Qualification: 1,024 Clipper unit tests across 155 files, 34 UI component tests and
the final six host-binding regressions pass. All 125 native browser cases pass:
68 web, 12 packaged extension, 12 production offline and 33 worker cases. Both
offline production builds and the packaged extension build pass. The UI component
tests use jsdom; they are not included in the native-browser count. Hosted runs
remain separately tracked; passing local cases do not close hosted qualification.

## Native partial-replica startup

A second Clipper startup case first persists a canonical workspace and clip to
the real authority, then restores its identity into an independent empty store
without issuing a root/content query. With the actual authority stopped, explicit
local-tier queries confirm both are missing. The production initializer reports
local readiness at the same canonical ID, and the existing domain save actor
persists another clip locally. Restarting the authority with the same database
settles the exact write receipts. Remote-tier queries return exactly one original
root and both the preexisting and offline clips. No data reset or replacement ID
is used. This case and independent concurrent startup pass together; full Clipper
types and scoped formatting/lint pass. Unanswered connections and later rejection
remain separate scenarios.

The partial-replica case now also runs with an actual unanswered connection.
Finance's unchanged native silent proxy lives in shared `scripts/testing` tooling;
Finance retains its existing import path and isolated upgrade fixtures copy the
shared implementation. The Clipper case records an accepted WebSocket handshake
and incoming client bytes while withholding every Jazz reply. The production
initializer and existing domain save still complete locally, then exact global
receipts and remote rows reconcile when the real authority returns. All three
Clipper startup cases and Finance's existing fully negotiated stalled-connection
save case pass with this shared fixture. Both consumer test types and monorepo
tooling tests pass. The helper is explicitly verification-only for deployment
selection; CI selection remains conservative.

## Native later permission rejection

The Clipper native startup fixture now qualifies a real stale-access write, using
the unchanged same-origin browser endpoint. A proxy pauses only the app backend's
connection to the serving core. A separate native backend changes the canonical
root's owner, making the serving permission predicate false while the disconnected
replica retains its old allowed root. The existing domain save completes locally.
After reconnection its exact global receipt rejects with the SDK's
`PersistedWriteRejectedError`/`permission_denied`; unrelated errors and timeouts
fail the test. The ongoing native access capability withdraws allowed evidence.
Independent backend queries retain the original clip and exclude the rejected
one, with the changed owner still authoritative. This is a disposable server-side
permission mutation, not a product ownership-transfer feature or schema change.

All four native Clipper startup cases pass together: independent concurrent
initialization, partial offline, partial unanswered and later rejection. This
qualifies native adapter facts and write settlement, alongside the previously
qualified production owner/reader drain cases; it does not claim to enumerate all
browser schedules. Finance's independent concurrent adapter case and final
new-head hosted qualification remain open.


## Finance canonical reservation and shared authority receipts

The independent-replica regression reproduced a real bootstrap race: both
mergeable transactions reported local readiness, then one upload failed because
the canonical profile already existed. Finance now supplies a native serializable
transaction to the same Local First creation owner used for additional creation.
The canonical private profile is the transaction's absence reservation; native
atomic inserts protect the workspace, owner membership and starter categories.
Bootstrap waits for the actual authority receipt. Existing local markers and
ordinary additional creation retain their existing local behavior.

The library owns acquisition, assessment, staging, commit, settlement and drain.
Its authority mode distinguishes acceptance, definitive rejection and unresolved
confirmation. Shutdown retains issued receipts; unresolved custody remains bound
to the original attempt and native Db. Shared initialization permits one authority
rediscovery after a definitive concurrency result, accepting only the original
canonical marker and never issuing a replacement write. Cancellation/shutdown
before rejection settlement prevents that rediscovery altogether; controlled
regressions first reproduced the unnecessary query. The superseded 556-line
Finance transaction statechart is deleted. Finance retains its native transaction
capability, graph staging and domain result contracts.

Three actual SDK schedules use independent restored clients/account stores:
concurrent missing reservation, an edited workspace/profile/starter category
between creators, and an occupied canonical workspace without a profile. They
prove one canonical graph, preservation of later edits, all eight starter
categories (five expense and three income), and refusal without partial graph
creation or overwriting the occupied root. Fresh browser bootstrap reads only the
directly owned profile inside its serializable transaction; permission-dependent
empty graph reads stall on the pinned browser SDK. No SDK patch, extra native
session, endpoint or weaker write primitive is introduced.

Qualification for this slice: 1,846 Finance unit cases across 140 files, 1,359
Local First cases across 66 files, 1,024 Clipper unit cases and 34 jsdom component
cases pass. The Finance count consolidates thirteen duplicated transaction cases
and adds three native race schedules; no covered lifecycle branch was removed.
Source/test types, package/publint and public consumers pass. The packed tarball
now executes all workspace/lifecycle consumers in both Node and native ES-module
Node workers, in addition to checking self-contained browser worker builds.
These are distinct from browser execution. All 128 Clipper native cases pass on
the changed library: 71 web, 33 worker, 12 production offline and 12 packaged
extension cases, with matching production builds. Finance passes all 75 application
browser cases across Chromium, Firefox and
WebKit plus five production profile/permission cases with the matching build.
The account-creation fixture waits for actual scoped worker navigation before
clicking; Window route changes alone do not acknowledge financial admission.
Current hosted qualification is recorded in [PR #55](https://github.com/delightful-labs/delightful-labs/pull/55),
separately from these local results.

## Storage compatibility audit

No schema or persisted ID changes are needed. Finance retains its stable profile,
initial workspace and membership IDs. Clipper retains the existing private
identity-ID root, bootstrap version and child references; production construction
and ongoing access both validate that canonical relationship. Its existing
highlight-anchor authorization relies on this private-root invariant. Separating
identity and workspace capability inputs does not admit arbitrary root IDs or
change storage policy. Existing retained data remains in place; the disposable
development-data policy does not require or authorize a reset here.

Both apps now consume the shared initializer/startup, bound observation and
selected-resource owner. Finance retains route resolution, financial/membership
policy and financial drains. Clipper retains its content graph, reader/capture
operations, private-root policy and explicit extension connection requirement.
These are domain bindings rather than competing workspace lifecycle charts.
Cross-app workspace linking remains a separate future feature, explicitly outside
initial adoption; shared behavior does not imply a common database or membership.


## Hosted debug qualification oracle

Hosted qualification exposed an inspector HMR assertion that treated an arbitrary
last sanitized snapshot as globally unique. Repeated snapshots can have identical
transport fields and millisecond timestamps. The browser fixture now creates a
separate named actor before HMR and checks exactly one old registration before
and after replacement, exactly one new registration, one disconnect/new popup,
and refusal of the retired module's later actor. This directly detects old
buffer replay without assuming ordinary snapshot uniqueness. The inspector
runtime is unchanged. The debug-enabled browser suite passes all three cases;
source/test types and E2E scope checks qualify the fixture separately.


## Account dialog activation qualification

A native regression first reproduced a lost account draft after only a route
revision changed, with the actual workspace activation unchanged. The component
now gives the existing shared FormModal its native session/workspace/attachment/
lease-epoch scope. A route revision retains that admitted draft; workspace
replacement closes the dialog and reopening starts with an empty field. The
worker's command admission and original packet origins remain unchanged.

All 78 application browser cases pass across Chromium, Firefox and WebKit,
including the three new retention/replacement cases. All seven production
cold-start cases pass: cached reads/edits after full restart, offline and accepted
unanswered connections, local account/workspace creation, held permission changes,
archive, later native server rejection and retained bank history. This fixes the
hosted cold unanswered-connection dialog failure without retrying clicks or
increasing timeouts. Current hosted results remain in PR #55.


Final local follow-up checks pass: all 1,846 Finance unit/native-SDK cases,
source/Svelte/service-worker/test types, E2E scope checks, five production
profile/permission cases and all three debug-enabled browser cases. The matching
production builds pass. Hosted Foundation and Clipper qualifications passed on
`948fa0e2`; Finance's two hosted failures were the dialog scope and arbitrary
snapshot replay assertions addressed above. Final-head hosted results are tracked
in PR #55, without treating older green jobs as proof of the changed head.


## Fresh production first-use qualification and acceptance audit

The three production first-use cases now stop the actual Jazz authority before
creating an empty Chromium, Firefox or WebKit profile. Each app opens its local
library without a signup control, exposes recovery, reloads while the authority
remains stopped and retains its native identity. After reconnection, independent
queries on the serving authority prove exactly one additional canonical private
root with matching owner and bootstrap version. Existing provenance intentionally
does not announce a second bootstrap success after reload; the reconciliation
oracle checks stored rows. All twelve production offline cases pass with both
matching production builds. This strengthens the existing cases without adding
application logic or changing the native-case count.

The numbered acceptance scenarios in `spec.md` have these concrete evidence
boundaries. Local results and the latest exact-head hosted gates are distinct;
current hosted results are recorded in PR #55.

| Scenario | Implementation and qualification |
| --- | --- |
| 1. Automatic fresh local library | Shared initializer's canonical-root path; the three production first-use cases above start before any remote authority is reachable. |
| 2. Full offline reopening | `tests/offline/shell.spec.ts` and `tests/offline/auth.spec.ts` retain local content, annotations and native identities through complete offline browser-process restarts and reconciliation. |
| 3. Incomplete restored replica | `tests/workspace-startup.spec.ts` restores into empty independent stores, verifies missing local root/content, then saves offline or through an accepted unanswered connection at the original canonical ID; original and new content both reconcile. |
| 4. Concurrent startup | Clipper independent browser replicas settle both actual root receipts and query one remote root. Finance independent native SDK replicas hold missing serializable reservations concurrently, converge once, preserve later graph edits and refuse an occupied canonical root. |
| 5. Invalidation and retained drains | Shared resource-owner generated/controlled cases and both production bindings enforce exact leases. Native Finance retired-activation/held-write cases, Clipper A → B → A reader cases and later server permission rejection qualify native facts, refusal and real release receipts. |
| 6. Web/extension agreement | Both use the same native account/library binding and canonical initializer. Packaged extension restoration/sign-in cases read subsequent captures in the independent web replica; unconfirmed, invalid and stale-account gestures remain refused. |
| 7. Finance behavior | Native application, workspace/profile, permissions, cold offline/unanswered, seed/feature-flag and restoration suites retain exposed selection, financial policies and identity-only controls. Account-dialog tests separately prove retained-lease drafts and replacement clearing. |
| 8. Storage authorization | Real policy SDK tests in `permissions.test.ts`, `articles.test.ts`, `document-records.test.ts` and `records.test.ts` refuse foreign roots/reads and cross-library references or atomic publication. Storage policies and schemas are unchanged. |
| 9. Shared responsibility and removal | The current production map above identifies the same initializer, startup, observation and resource/selection owners in both apps. The obsolete startup/attachment/transaction charts and Clipper adoption handshake are removed; native graph, policy, routing and domain drains remain app bindings. |

The evidence covers these scenarios and the recorded bounded schedules. It does
not claim every possible browser interleaving. Cross-app database/membership
linking, management UI, sharing, invitations, deployment and merging remain
outside this implementation goal.

## Invitation authority continuation (December 12)

This later, user-authorized sharing increment extends Local First's existing
authority owner; it does not change the production adoption map above or enable
Finance/Clipper sharing. The initial native boundary now has a concrete Clipper
library/document binding instead of relying only on the older notebook example.

| Responsibility | Shared implementation | Finance integration | Clipper integration |
| --- | --- | --- | --- |
| Verified request attribution and serializable transaction leaves | `backend/jazz/invitation-authority`, `createJazzInvitationAuthority`, using native `withAttribution` | The future sharing endpoint will bind its existing backend; no invitation endpoint is installed yet. | The isolated fixture binds `TestJazz.jazz` through exactly this public export. |
| Acceptance, existing membership reuse, independent accepted access, code-free status, interruption and settlement | `workspace/invitations/authority-workflow`, `createInvitationAuthorityMachine` | `apps/finance/src/lib/server/account-sharing.ts` now binds the same owner to real Finance membership/account-grant tables; public routes remain pending. | `apps/clipper/apps/web/tests/sharing/authority.ts` supplies typed library/document facts, pure assessment and native read/stage leaves; its factory calls this owner without another chart. |
| Scope and current authority evidence | `workspace/invitations/authority-contracts`, consumer-typed `policy` facts and separate `assess` contract | Financial-account scope, accepted membership/grants, durable pending-offer invalidation and ownership rules remain app policies. | Fixture facts bind the actual library/document IDs, library owner, exact membership and accepted grant/evidence IDs. Workspace IDs deliberately differ from identity IDs. |
| Native storage authorization | Consumer-owned native Jazz definitions and declarative policies | Finance now separates settings updates from transaction writing with optional fixed account-grant bundles; its native policy, archive owner, worker facts and backup allowlist implement that first increment. Account sharing still needs the remaining selected-scope/catalog/ownership alignment. D43 confirms no existing read-only access needs migration. | `tests/sharing/jazz/schema.ts` composes production Clipper's real tables and relations with explicitly fixture-only offers/members/grants/evidence. Native grant read policies validate both parent relationships; documents inherit that policy with `allowedTo.read`. |

The initial continuation introduced no Finance invitation runtime. The native Finance binding added below still introduces no app-owned invitation chart or public route.
No session, transaction, cancellation or reconciliation chart is copied into an
app. The small Clipper fixture bindings differ because they operate on actual
library/document relationships; they contain no financial fields or copied
authority workflow. Production Clipper's private owner policy, no-signup web
startup and confirmed extension connection remain unchanged.

Before the code-free recovery addition, native Clipper qualification passed eight cases: initial scoped acceptance,
second scope with the exact original membership and grant retained, operation
replay without duplicate effects, denial after grant loss, accepted access after
inviter loss, permanently revoked pending offers after authority restoration,
foreign-resource refusal, competing single-use acceptance, membership phantoms,
direct self-grant denial and malformed cross-library parent denial. These are
combined scenarios, not eight independent proofs of every possible schedule.
The shared owner also passes 162 focused client/owner/adapter/native-policy cases;
all 1,394 Local First unit/native cases and packed consumers pass.

Full source/test/service-worker types pass for both apps and the library. Finance
retains 1,929 passing unit/native cases and all 69 cross-browser worker-binding
cases. Clipper retains 1,004 passing unit/native cases (including the eight new
native sharing cases), 40 component cases, 31 real browser-worker cases and six
native handover cases across Chromium, Firefox and WebKit. The Clipper fixture's
test startup also checks its generated artifacts against the current production
table definitions through the native CLI. Local formatting/lint, package
consumers, guidance/link checks and whitespace checks pass. Hosted CI for this continuation is tracked separately by its PR checks.

This does not complete the cross-app delivery gate: Finance still needs its
shipping binding, membership/ownership/data migration, fixed capability matrix,
host transport for authenticated acceptance/status, endpoint/UI and full sharing
acceptance tests. The existing client operation preserves unknown
operation identity. Code-free recovery now uses the same authority owner as
described below; an HTTP status endpoint is still not installed. D34 includes transaction deletion in Finance's initial
collaborator bundle, and D35 keeps the current encryption model for initial
sharing. The complete initial product decision inventory is now resolved in
Finance spec 006 D34–43: transaction/catalog deletion and creation are allowed,
account settings require owner opt-in, the full granted-account catalog is
available, and externally copied single-use signed-in bearer links last seven
days. The owner confirms there is no read-only access to migrate. These decisions
still need implementation in Finance's native schema/policies; they do not reopen
a product-decision gate. No access is elevated, production store migrated or
collaboration UI exposed by this increment.


### Code-free acceptance recovery

`createInvitationAuthorityMachine` now also accepts an explicit `status` request
with operation/invitation IDs and fresh credentials. Its existing admission,
transaction custody, read, assessment, rollback and interruption paths remain the
only workflow. The shared `read` contract receives `redeem` versus `status`;
Clipper's status leaf queries caller-scoped non-secret redemption evidence and
its current document/library/membership/grant relations without reading an offer
or digest. The pure policy checks the exact recorded grant and parent IDs.

The bounded result is `accepted` with workspace/membership identity, `accessEnded`
without scope details, or `unresolved` when no own operation evidence is observed.
Missing evidence never means safe-to-retry or a definite absence of the original
write. A stale/replaced membership or grant never regrants access. Cancellation
and shutdown drain the read and rollback, suppressing status output; unconfirmed
cleanup retains the original native custody rather than pretending release.
No status request verifies a code, stages data, generates IDs or issues a commit.

All 1,414 Local First unit/native cases pass, including 20 new recovery cases.
The Clipper native fixture now passes ten cases, adding deleted-offer recovery
and caller/operation/invitation privacy checks, plus recovery assertions after
scope removal/replacement. Native beta.9 admission is real test-auth registry
admission, not external identity-provider cryptographic qualification. The packed
consumer exercises recovery through public imports without replaying its staged
batch. These results qualify the owner/binding boundary; Finance shipping schemas,
policies, backend transport, UI and end-to-end sharing remain outstanding.


### Finance settings policy increment

Finance's account grant now has optional native `sharingBundle` values
`collaborator` and `collaboratorWithSettings`. `permissions.ts` separates account
updates from transaction writing: ordinary member grants default to settings off,
and only the matching settings-enabled write grant opts in. Existing owner/admin
compatibility remains explicit while the broader accepted-ownership migration is
still outstanding. This does not add editable roles or an individual-capability
engine. Native generation records one additive enum column with a null default in
`20261212T120507-account-sharing-settings-ede6f21e7398-8251b52aee48.ts`; no other
migration operation or live store change is included.

The existing archive owner uses the corresponding local eligibility predicate
both at admission and on observed permission changes while draining an issued
write. The existing worker binding/DTO forwards this bundle; it adds no settings
workflow or authority owner. The backup profile preserves it as inert reference
metadata and accepts older archives without the field, without replaying access.
These are Finance feature/policy leaves; the shared invitation/recovery lifecycle
and Clipper binding above remain the reusable structure.

All 1,944 Finance unit/native cases pass, including eight new native settings
cases and an additional archive lifetime regression. Source/test/service-worker
types and native generated-artifact checks pass. All 69 Finance browser-worker
binding cases pass across Chromium, Firefox and WebKit. Clipper retains 1,006 passing
unit/native cases and 40 component cases after code-free recovery; Local First
retains 1,414 and passing packed consumers. Local First/Clipper format/lint and
changed Finance-file formatting pass. Full Finance formatting reports four
untouched tracked files already failing at HEAD and three ignored Inlang outputs;
those are not rewritten by this feature. No hosted CI, deployment or existing
user-store migration is claimed.


The settings migration is based on the shared-tag schema (`ede6f21e7398`) now
present on main, so it retains tag-assignment defaults and adds only the nullable
bundle column. The Clipper sharing fixture baseline was regenerated from that
current production schema; it remains disposable and is not a Clipper data
migration. After this integration, all 4,404 Local First/Finance/Clipper unit,
native and component cases, packed consumers and app/service-worker/test types
pass. Earlier browser-worker results above predate this integration; they were
not rerun during PR preparation.


### Finance native acceptance binding

`createFinanceAccountSharingAuthority` in `apps/finance/src/lib/server/account-sharing.ts`
binds the same public Local First adapter and authority owner already exercised
by Clipper. Finance supplies one coherent snapshot projection, pure account/owner
assessment and the selected native staging batch. It creates no SDK session and
retains no alternate transaction or reconciliation lifecycle.

Private `accountShareOffers` and `accountShareRedemptions` records deny all client
reads/writes. Acceptance creates a selected member when needed and a write/delete
account grant tied to that exact membership; accepting another account preserves
the original membership and grants. The fixed bundle controls settings opt-in.
The additive migration adds only these tables and a nullable membership reference
on existing grants. Backups retain that reference as inert metadata, accept older
archives without it and exclude private invitation digests. The existing grant
control observes only the native fields it uses rather than requiring every new
backend-only column in its worker DTO.

Both Finance and Clipper now use the public server-only `hashInvitationCode` and
`verifyInvitationCode` helpers from `backend/jazz/invitation-authority`. Digest
verification is not implemented differently in the apps. Five native Finance
cases qualify normal acceptance/additional scope, deletion of another author's
transaction, account-settings opt-in, wrong-secret/unsigned refusal, scope/owner
refusal and code-free status after offer/grant removal. All 1,949 Finance cases,
1,414 Local First cases, 1,006 Clipper unit/native and 40 component cases pass
(4,409 total), along with package consumers and app/service-worker/test types.
The eight archive browser cases and nine workspace-permission cases corrected
for settings opt-in also pass; their fixes are pushed separately to PR #65. The
permission probe now tests actual transaction entry separately from settings
updates instead of using account renaming as a transaction-write proxy.

This binding is not installed as a public endpoint. Finance's account/catalog
privacy and online administration/accepted-ownership alignment still precede
issuance/acceptance UI. Ownership changes must durably invalidate affected pending
offers in their authority transaction; checking an issuer's current role alone
does not claim to satisfy that requirement. No live user store is opened/reset
or migrated by this increment.
