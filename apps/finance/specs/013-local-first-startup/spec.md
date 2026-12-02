# Feature Specification: Local-first usability and startup

**Feature Branch**: `feature/local-first-startup`

**Created**: 2026-10-29

**Status**: Application-worker integration is implemented and merged. The [migration completion record](worker-migration-tasks.md#current-source-and-verification-status--november-19) owns its qualification; unresolved preparation, recovery and performance requirements remain in [tasks.md](tasks.md).

**Input**: Improve time to usable state and offline operation; cover Jazz, application workers,
service workers, known safe changes, remaining investigations, and conflicting project guidance.
Ask product questions one at a time. Implement lower-risk local usability improvements first.

## Application-worker migration handoff

The dated milestones below describe the route to the merged implementation, not
a live unimplemented backlog. The [November 19 completion record](worker-migration-tasks.md#current-source-and-verification-status--november-19)
supersedes their candidate-only and production-activation status. [Current runtime boundaries](README.md)
and the [cleanup ledger](../../../../specs/005-code-quality-jazz-adoption/spec.md)
own later implementation decisions; performance and recovery limits remain explicit.

2026-11-16 direction: the user approved starting the simpler architecture leaning
on native Jazz, Svelte, XState and Web Workers. The
[simpler worker design](worker-simple-design.md) replaces the grant/call-owner
direction with one session-scoped broker connection using existing shared APIs.
Its retained real-SDK/IndexedDB proof passes all 12 native cases, including cold
data reopens in Chromium/Firefox/WebKit. C1 removes the unused Finance grant/call
prototype and its 18 native scenarios; the SDK/IDB scenarios are unchanged.
C2 also removes the unused Window account-storage/migration bridge and its test
workspace; the retained IDB binding and active SDK storage are unchanged.
See the [cleanup audits and remaining tasks](worker-migration-tasks.md#c2-unused-window-account-storage-removal).
The worker-entry duplication behind WebKit's account
error is corrected through Local First's shared single-bundle ES-module settings,
also used by Clipper web and its extension. See the
[research and qualification](worker-webkit-startup-research.md). No production
Finance cutover is qualified.
The historical implementation/qualification below is not approval to continue
building the superseded layers or evidence that the replacement is fully qualified.

Updated 2026-11-13: the user requested a foundation-first migration task list,
research against current monorepo code, and explicit Local First/Clipper reuse.
The complete recorded backlog is
[worker-migration-tasks.md](worker-migration-tasks.md), tasks **W01–W21**.
It is the task source of truth for the application-worker migration; the earlier
T-series in [tasks.md](tasks.md) remains startup/investigation history and work.
W01's [ownership/parity inventory](worker-ownership-inventory.md) and
[baseline evidence](worker-baseline.md) are complete at `670fb720` (2026-11-13).
W02's [inactive build-only proof](worker-bundle-design.md) is complete after
implementation/test approval: type/build checks, 35 focused unit tests and 19
production browser cases pass. The user selected an IndexedDB AccountStore in
Local First on 2026-11-13; W03's [revised design](worker-native-custody-design.md)
replaces permanent Window account-storage/lock custody with native IDB
transactions. The user explicitly excluded migration/old-version compatibility
code, completing W03. W04's shared store is [qualified](worker-account-store-verification.md):
1,111 unit tests and 60 native cases across three engines pass, including packed
public export and cold browser-process reopen checks. W05's shared broker/close
extraction is qualified with Clipper. Finance's first binding slice passes
1,984 unit tests, nine native cases across three engines and all 19 production
PWA/provider-worker cases. The user selected separate exact native grants through
existing SDK callbacks, with no new Jazz patch; their integration remains pending.
The separate native grants pass 2,006 unit tests and nine native cases after
2026-11-14 approval; the earlier combined adapter has been removed.
The subsequent child-owned channel refactor is also qualified: 1,160 library
tests, three packed consumers, 2,006 Finance tests, 12 native cases and Clipper
regressions. The bounded grant population and actual SDK/session integration
remain pending; see the [grant-owner design](worker-grant-owner-design.md).
The user approved Finance-first sequencing and deferred Clipper's remaining store/hidden
capture-runtime conversion to a separate follow-up. See the
[Finance binding slice](worker-finance-binding.md). W06–W21 remain unstarted.
The application is still Window-owned.

| Order                     | Tasks   | Outcome before dependent work                                                                                                                                                         |
| ------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Resource foundations      | W01–W06 | Inventory/baseline, production worker import proof, reviewed IndexedDB transaction ownership, shared AccountStore/broker integration, and one qualified persistent SDK/session owner. |
| Application/UI contracts  | W07–W11 | Bounded commands/views, shutdown/replacement, worker-owned queries, form/feedback transport, and private native/file/secret capabilities.                                             |
| Shared application flows  | W12–W15 | Worker-owned session/workspace/access and shell balances, then complete read-only and financial-write vertical slices.                                                                |
| Feature migration         | W16–W19 | Ledger/settings/transfers, images/attachments, explicit provider operations, and backup/restore/workspace administration with existing behavior preserved.                            |
| Acceptance and activation | W20–W21 | Actual production/browser/offline/crash/performance qualification, full route parity, authorized cutover and removal of superseded owners.                                            |

The [reuse/extraction specification](worker-foundation-reuse.md) is part of this
handoff. Reuse Local First's existing session, recovery, workspace, operation,
transaction, worker-channel/drain, observation, form and backup workflows.
Add the reusable IndexedDB AccountStore to Local First. Extract Clipper's native
close control (R1), broker/generation adapter (remaining R2), applicable receipt
mechanisms (R3) and disposable worker-job lifecycle (R4), qualifying shared
consumers. Retire the permanent account-storage RPC rather than extract it as the
new storage path. No legacy import, fallback, dual writes, source cleanup or
old-version compatibility code is planned, per the user's explicit instruction. Keep domain schemas, permissions, financial/provider rules, article/reader
behavior and app localization conventions with their apps.

### Finance runtime client boundary

The user confirmed this architecture direction on 2026-11-14 following the
Clipper Svelte/XState cleanup. W07 owns the client contract and W12–W19 own
feature adoption within this existing worker migration.

Finance integrations consume a typed worker-backed runtime client with bounded
feature views and scoped commands. XState remains the application/domain
workflow owner in the worker. UI consumers receive neither raw actor references,
private child/context paths nor database handles. Pure presentation continues to
receive bounded data, callbacks and snippets from integrations; component-owned
UI interaction actors may remain on Window.

View subscriptions follow Svelte's store contract, publishing the current value
synchronously and releasing observation on unsubscribe. Define replacement and
failure outcomes explicitly, invalidate old-scope data/capabilities immediately,
and bind commands/results to identity, organization, attachment generation and
request identity. UI disposal does not acquire ownership of shared SDK closure
or settle an issued financial write. Runtime ownership and receipts remain with
W06/W08. Provider operations retain explicit user consent and passkey checks.

The worker selects serializable message descriptors and capability outcomes;
Window translates descriptors with Paraglide and formats locale-sensitive values.
Keep exact minor-unit/currency and date representations. Navigation, focus,
native form/file input and WebAuthn stay on their designed Window boundaries;
private transient material uses W11's bounded capability/submission channels.
Reuse Local First mechanisms and keep Finance's domain protocol app-owned.

The follow-up Svelte cleanup specification is sequenced after Finance's domain
XState handoff to workers. It should describe client-consuming integrations,
shell/form snippet composition, native viewport handling and typed UI contexts
against the implemented client. It must preserve ownership/feedback decisions
already supplied by that client. This records the direction and sequencing;
worker implementation, feature parity and activation retain their existing
W-series acceptance gates.

Read [worker-migration-research.md](worker-migration-research.md) for concrete
source findings at verified monorepo `main` commit `eb0f615f`. Read
[xstate-v6-migration.md](xstate-v6-migration.md) for the ownership contract and
the [PR #67 salvage review](../../../../specs/002-monorepo-agent-guidance/finance-worker-pr67-review.md)
for keep/adapt/leave decisions. Current code, dependency qualification and this
backlog supersede historical artifact/version and migration-status assumptions.
The renewed task planning does not authorize merging the old branch or certify
its code for reuse.

The main thread retains UI and narrow Window-only native capabilities. Domain
ownership moves to workers, with one SDK/session owner per application tree.
Foundation changes can land inactive; incomplete flows stay in an isolated
preview until full parity. Never replace existing routes with a partial shell,
add a second Window SDK for old consumers, or treat actor-stop custody as proof
of safety after whole-worker termination. Native IDB transaction evidence owns
account-update settlement; any
remaining Window effects retain actual native close/release requirements.
Preserve unknown outcomes, local-first durability, money semantics, explicit
provider consent and existing archive compatibility.

This records scope and execution order, not blanket implementation/test/release
approval. Apply current repository and task-specific review gates. Update the
W-series checklist and evidence after each accepted slice; do not infer completed
work from historical test counts or planning documents.

## User Scenarios & Testing

### User Story 1 - Use available finances immediately (Priority: P1)

A returning user opens a workspace and uses available finance data without waiting for a server,
whether the device is offline, online, or connected to an unresponsive service.

**Why this priority**: Removing unnecessary remote dependencies directly improves usability and
restores the existing local-first product principle without changing the database authority.

**Independent Test**: With required records persisted locally, prevent all remote responses, restart
the application, and view, create, edit, and delete permitted records before restoring connectivity.

**Acceptance Scenarios**:

1. **Given** a saved identity and locally available workspace, membership, and required finance data,
   **When** the user launches or reloads offline, **Then** finance views and eligible actions become
   usable without a remote result.
2. **Given** the same records and a connection that opens but never answers queries, **When** the app
   starts, **Then** local usability does not depend on a connectivity timeout or remote first answer.
3. **Given** an eligible edit, **When** local persistence completes, **Then** the user can continue;
   synchronization and remote acceptance remain separate outcomes.
4. **Given** an empty or partial local result, **When** the page opens, **Then** available local work
   remains usable and the app does not infer global absence, recreate records, or repair permissions.
5. **Given** later synchronized updates or observed access loss, **When** they arrive, **Then** views
   and capabilities update for the current identity/workspace; rejected changes are reported truthfully.

### User Story 2 - Restart reliably without a connection (Priority: P1)

A user who has prepared the application online can close every app tab and later reopen a saved
link offline, including when no previous background database runtime remains alive.

**Why this priority**: An offline edit in an already-running tab does not establish offline startup.

**Independent Test**: After preparation, close all clients and restart offline at a supported direct
link. Verify both the executable application and locally persisted finance data are usable.

**Acceptance Scenarios**:

1. **Given** a fully prepared application and required local data, **When** it restarts offline,
   **Then** all code and runtime assets needed for local work load without the network.
2. **Given** a supported finance detail link, **When** opened directly offline, **Then** its local
   record is usable with the correct workspace scope.
3. **Given** an application update, **When** the user postpones or accepts it, **Then** the existing
   update-consent behavior and locally saved work are preserved without a remote-sync prerequisite.
4. **Given** available application assets and a genuinely new identity, **When** first use occurs
   offline, **Then** the first workspace and required starter records can be created and persisted
   locally without remote confirmation, and synchronize later.
5. **Given** a recovered identity with incomplete local data, **When** startup occurs offline,
   **Then** no replacement workspace is created automatically; existing local work remains usable,
   and discovery of missing workspaces resumes when synchronization becomes available.

### User Story 3 - Know what is available offline (Priority: P2)

The app prepares an agreed set of finance data in the background and distinguishes data that has
not arrived from a known local result. Preparation does not delay work already possible locally.

**Why this priority**: Persistent local storage alone does not guarantee that every needed record
has been downloaded.

**Independent Test**: Prepare the agreed scope, disconnect, and navigate to records not previously
opened; separately exercise a partial download and unavailable attachment.

**Acceptance Scenarios**:

1. **Given** online access, **When** preparation runs, **Then** it prepares all accessible finance
   records across all accessible workspaces, including records never opened, without broadening
   permissions or fetching real bank-provider transactions automatically. Attachment files download
   on demand.
2. **Given** interrupted preparation, **When** offline navigation requests unavailable data, **Then**
   the app explains local unavailability without declaring the remote record nonexistent.
3. **Given** a large preparation workload, **When** the user interacts with available data, **Then**
   preparation does not become a readiness gate.

### Edge Cases

- A genuinely new identity versus a recovered identity with an empty local replica.
- A usable workspace whose profile initialization marker or attribution link is missing.
- Remote writes pending, rejected, or of unknown outcome across reload, retry, and cancellation.
- Empty queries, partial relationship data, and offset pagination over incomplete replicas.
- Identity/workspace replacement, A → B → A navigation, and obsolete reports arriving late.
- Permission revocation on another device while this device is offline; downloaded data cannot be
  assumed erased and local authorization cannot establish current remote acceptance.
- Browser storage eviction, quota pressure, private browsing, and incomplete asset installation.
- Runtime asset version changes, multiple tabs on different application versions, and failed updates.
- Optional fake-data seeding with an empty local result and no remote service.

## Requirements

### Functional Requirements

- **FR-001**: Available local data MUST be the first basis for ordinary finance display and actions.
  No remote query, permission preflight, synchronization completion, or connection timeout may be
  required when the necessary local records and locally known permissions already permit the action.
- **FR-002**: Local readiness, remote freshness, local persistence, and remote acceptance MUST be
  distinct. Browser online status MUST NOT establish synchronization readiness or successful saving.
- **FR-003**: Ordinary saves MUST allow continuation after local persistence and synchronize later.
  Later rejections MUST remain observable and MUST NOT be described as successful remote acceptance.
- **FR-004**: Missing initialization provenance, optional seeding, attribution-only repair, and
  reconciliation MUST NOT block unrelated locally usable finance workflows. Required domain data
  and known permissions still constrain the specific actions that need them.
- **FR-005**: Empty local results MUST NOT authorize automatic replacement, access restoration,
  duplicate bootstrap, or destructive repair. Unavailable data and confirmed absence MUST remain
  distinct. A genuinely new identity MUST be able to create and persist its first workspace and
  required starter records offline. A recovered identity with incomplete local data MUST NOT
  automatically create replacement workspaces; remote discovery waits independently of locally
  usable work. The new-versus-recovered distinction MUST use supported identity provenance, never
  an empty query alone. Its SDK mechanism and concurrent-bootstrap safety require investigation.
- **FR-006**: Capability decisions MUST use the current identity, workspace, local membership/grants,
  and required records, and react to observed invalidation. They MUST NOT require remote freshness
  solely because local knowledge could be stale.
- **FR-007**: Unknown mutation outcomes MUST preserve operation identity and recovery information.
  Recovery MUST NOT blindly replay writes or freeze unrelated work while waiting for a remote answer.
- **FR-008**: A prepared application MUST support offline restart with no surviving app clients,
  including supported direct links and the complete runtime asset chain needed for local operation.
- **FR-009**: Application updates MUST preserve current consent, draft, local-data, and multi-tab
  behavior. Cached shell/runtime versions MUST remain compatible.
- **FR-010**: Background preparation MUST respect authorization and MUST NOT gate existing local
  usability. It MUST prepare all accessible finance records across all accessible workspaces,
  including records the user has never opened. Attachment metadata belongs to this scope; attachment
  file content downloads on demand. Retention of downloaded files and storage-pressure behavior
  require investigation; on-demand download does not promise availability before download completes.
- **FR-011**: Startup and interaction optimization proposals MUST distinguish first visit, repeat
  visit, offline cold restart, and update. Record measured benefit, browser support, failure behavior,
  and an adoption/rejection decision before committing to experimental optimizations.
- **FR-012**: Research MUST cover service-worker asset completeness, early delivery, startup overhead,
  navigation preload, static routing, compilation preparation, and earlier page-owned initialization;
  application workers MUST be evaluated against the work Jazz already performs off the main thread.
- **FR-013**: Research MUST distinguish verified SDK behavior from inference and unmeasured benefit,
  recording exact dependency versions and primary sources. Unsupported handoffs or background
  execution guarantees MUST NOT be assumed.
- **FR-014**: Conflicting active specs, contracts, plans, and memory MUST be reconciled with these
  principles before the corresponding implementation. Historical implementation findings MUST remain
  identifiable as history; do not label intended behavior as already implemented or verified.
- **FR-015**: Lower-risk local-usability changes MUST be delivered in focused review cycles before
  speculative runtime redesign. Existing authorization, resource ownership, idempotency, financial
  integrity, and update safeguards MUST be preserved. Investigations may precede the code they inform.
- **FR-016**: Automated coverage MUST include cold offline startup, an online but unresponsive remote,
  ordinary offline writes, partial replicas, observed access changes, and eventual rejection/recovery.
  Identify affected tests at implementation review; add/update/run them only after that review.

### Key Entities

- **Local availability**: The records and relationship facts present for one identity/workspace;
  availability does not imply remote completeness or freshness.
- **Persistence outcome**: Not started, locally persisted, remotely accepted, rejected, or unknown;
  each is supported by an actual observation.
- **Offline preparation scope**: The agreed finance records and attachment content to make available.
- **Startup scenario**: First visit, returning visit, full offline restart, or application update.
- **Investigation result**: Question, evidence/version, experiment, result, remaining uncertainty,
  and adoption decision; research completion is separate from implementation completion.

## Success Criteria

### Measurable Outcomes

- **SC-001**: All agreed locally available finance scenarios complete before reconnection, with zero
  required remote answers, including a remote connection that never answers requests.
- **SC-002**: All agreed cold offline direct-link scenarios succeed after every prior app client has
  closed, using persistent local data rather than a warmed live session.
- **SC-003**: No partial-cache scenario automatically recreates or restores records from local
  absence alone; no unknown-outcome scenario blindly duplicates an operation.
- **SC-004**: Each optimization has a before/after comparison of time to usable finance data and
  interaction responsiveness under the same recorded device, data volume, and startup conditions.
  Numerical budgets are selected after baseline investigation; none are claimed by this draft.
  Baseline collection and budget selection MUST NOT delay the first local-usability corrections.
  Capture comparable pre-change evidence before changing any path whose speed will be compared;
  a broad benchmark program is not a prerequisite for correcting verified remote dependencies.
- **SC-005**: Every identified guidance conflict and investigation has an owner task and explicit
  disposition; no speculative optimization is represented as a verified performance improvement.

## Assumptions

- This feature preserves server-enforced permissions and the existing financial data model.
- Previously approved online-only sharing/permission administration and explicit bank-provider
  operations remain exceptions. They do not justify remote gates on ordinary finance use.
- Offline guarantees require previously available application assets and retained local storage;
  an unvisited site cannot execute offline and an evicted replica cannot supply missing records.
- Offline first-workspace creation for a genuinely new identity is approved product behavior.
  The provenance mechanism, concurrent creation protocol, and recovery details require investigation
  and design review; this decision does not approve a specific bootstrap algorithm or automatic repair.
- Existing native service-worker support and update consent remain the starting point. No Workbox
  migration, database replacement, or speculative background bank sync is assumed. Application-worker
  migration is tracked separately by the W01–W21 handoff above and must preserve these guarantees.
- [research.md](research.md) captures technical evidence; [tasks.md](tasks.md) is a provisional backlog,
  not an execution-ready replacement for a reviewed technical plan.

## Clarifications

- **Q1 approved**: Prepare all accessible finance records across all accessible workspaces, with
  attachment files downloaded on demand (option 1). Background preparation must not block existing
  local usability. Retention/storage behavior remains an investigation, not an implicit guarantee.
- **Q2 approved**: A genuinely new identity can create its first workspace entirely offline. A
  recovered identity with incomplete local data waits for synchronization to discover missing
  workspaces without automatically creating replacements. Available local finances remain usable.
- **Q3 approved**: Measure representative devices and datasets before selecting numerical startup
  and interaction budgets. Do not delay the local-first fixes for that broader baseline investigation.
  Capture pre-change evidence for meaningful comparisons without making measurement a remote gate.
