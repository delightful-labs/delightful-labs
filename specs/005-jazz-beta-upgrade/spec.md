# Feature Specification: Jazz beta adoption

**Created**: 2026-11-24

**Status**: Beta.9 is implemented and locally qualified on `feat/sharing-jazz-beta9` across Local First, Finance and Clipper web/extension. Beta.7 is the previously qualified merged baseline. Hosted Foundation and Clipper qualification passed at audit baseline `090bcef0`; Finance final-head PR qualification passed at `15011957`. Current results are in the final section; beta.1 results remain historical. Source merge does not close the separate production/hosted-data recovery gates below.

**Input**: Upgrade the Delightful Labs monorepo to Jazz beta, using Jazz as
intended. Behavior changes are acceptable. Earlier implementation choices and
tests included assumptions about Jazz and must not become requirements merely
because we already implemented them.

## Sharing follow-up candidate (2026-12-11)

The account-sharing investigation verified the live npm `latest` tag and published
beta.7/beta.9 declarations: beta.9 is latest, published December 9. It was selected
as the next qualification candidate. The implementation and local
qualification are now complete in the final sections below; beta.7 evidence remains
historical and is not substituted for fresh beta.9 results. See [current findings](../../apps/finance/specs/006-multiple-workspaces/research.md#latest-published-jazz-follow-up).

Before relying on beta.9 for sharing, review the existing beta.7 patch against
supported upstream worker/extension APIs and qualify retained identity/data,
offline persistence, multi-tab writes, Vercel handovers and native authorization/
serializable concurrency. Beta.8/9 improve E2EE member-key delivery, multi-tab
writes and handovers; native membership/rotation already existed in beta.7.
Use native policies, transactions and optional encryption rather than adding
compensating infrastructure from old alpha assumptions. Encrypted finance scope
remains undecided and provider-secret requirements remain unchanged. The design
amendment alone did not perform an install or patch change. The subsequent local
implementation is recorded below; no production cutover or history truncation
was performed.

## Outcome and scope

Finance, Clipper web and extension, and Local First adopt a coherent Jazz beta
release through supported APIs and native lifecycle behavior. The current
merged baseline is `2.0.0-beta.7`, from the qualified `2.0.0-beta.1` baseline.
The current locally qualified SDK baseline is `2.0.0-beta.9`; the implementation
and evidence boundary are recorded in the final section below.

The feature favors removing custom SDK behavior and unnecessary integration code.
It preserves concrete product outcomes: existing identity and data, private
authorization, offline durability, useful extension capture and truthful write
outcomes. Application runtimes and Jazz sessions remain in workers, as the user
explicitly confirmed after implementation began. Lookup-only guest admission, custom retry
timing and exact patch hooks are not requirements. Any SDK customization still
needs a demonstrated limitation of supported Jazz behavior in that topology.

Keep this feature's requirements, decisions, research evidence, backlog and
implementation status in this spec. Update the sections below as work proceeds.
Source inspection and static checks are not runtime qualification.

Existing root and app feature selectors remain unchanged, following the
cross-project specification precedent. This file does not authorize production
deployment, destructive data operations or changes to unrelated product scope.

## User Scenarios & Testing

### User Story 1 - Keep existing work through the upgrade (Priority: P1)

As a Finance or Clipper user, I can upgrade and continue using my existing account
and data, including work saved while offline.

**Why this priority**: Adopting native behavior must preserve user work and access.

**Independent Test**: Upgrade isolated copies of representative retained stores
and browser profiles, compare exact data and identity, then edit through complete
offline process restarts and reconcile after reconnecting.

**Acceptance Scenarios**:

1. **Given** retained account, schema history and app data, **when** the candidate
   opens the store, **then** the same identity and authorized data remain usable,
   including exact Finance amounts, audit metadata and attachment bytes.
2. **Given** a previously usable local account and cached data, **when** all app,
   authentication and Jazz endpoints are unreachable, **then** a full browser
   restart permits supported offline reads and edits; another full restart
   retains those edits and subsequent reconnect reconciles them.
3. **Given** a failed or incompatible upgrade, **when** opening or validation is
   refused, **then** the original store is preserved and no reset, empty
   replacement store or silent identity replacement is used as recovery.
4. **Given** a write whose remote outcome is unknown, **when** connectivity or
   session state changes, **then** the app distinguishes local durability from
   remote acceptance and does not replay the write automatically.

### User Story 2 - Use native Jazz accounts and authorization (Priority: P1)

As a Clipper user, I can start with a device account and use guest-capable
features without custom account-registration prerequisites.

**Why this priority**: Native admission removes an existing SDK customization
while keeping access decisions in Jazz permissions and explicit domain rules.

**Independent Test**: Exercise guest gateway admission and permission-scoped
requests with new and existing device accounts, backend users and invalid proofs.

**Acceptance Scenarios**:

1. **Given** a valid device proof with no existing registry assignment, **when**
   the guest-capable gateway admits it through Jazz, **then** native account
   creation is allowed and the resulting account has only its authorized access.
2. **Given** a valid device account, **when** a request uses `forReqUser`, **then**
   native permission-scoped device access is allowed; the app does not infer
   backend login from whether that method succeeds.
3. **Given** an absent, malformed, tampered, expired, foreign-audience or revoked
   credential, **when** protected gateway admission is attempted, **then** native
   verification refuses it without exposing private data.
4. **Given** a feature with an explicit provider-identity requirement, such as
   Clipper publication, **when** a caller has only a device account, **then**
   native device admission does not satisfy that separate domain requirement.
5. **Given** accounts A and B, **when** either uses gateway, invitation or data
   operations, **then** permissions and membership rules prevent unauthorized
   access, including stale results after an identity switch.

### User Story 3 - Open, recover and update through native lifecycle (Priority: P1)

As an app user, I can open, recover, sign out and move between app builds without
the app's integration fighting Jazz's session and storage lifecycle.

**Why this priority**: The existing worker, proof and retry patches reflect one
integration design; their mechanisms are not themselves user needs.

**Independent Test**: Exercise the selected supported integration across startup,
expiry, retry, sign-out, multiple tabs and old/new app builds with pending work.

**Acceptance Scenarios**:

1. **Given** normal startup, **when** the app opens its session, **then** ownership
   of the session, broker and storage follows supported Jazz behavior and the app
   exposes accurate local readiness and failure states.
2. **Given** an expired credential or interrupted connection, **when** native
   renewal, retry or reopen runs, **then** recovery preserves identity and durable
   work without additional speculative retry or proof-management infrastructure.
3. **Given** a new compatible app build and an older open tab, **when** Jazz hands
   over the local store, **then** accepted writes are preserved through the
   supported lifecycle, the correct Window can reload, and an older cached build
   does not cause an endless reload cycle.
4. **Given** issued work during sign-out, identity change or shutdown, **when**
   the app releases its resources, **then** it accurately reports settlement and
   cleanup; stopping an actor alone is not proof of native close.

### User Story 4 - Keep extension capture working (Priority: P1)

As a Clipper extension user, I can capture into my intended account through the
supported integration selected for beta.

**Why this priority**: Extension capture is a product capability; its current
direct extension-origin transport is an implementation choice.

**Independent Test**: Run the packaged extension against the candidate web/backend
integration with existing identities and accepted/refused capture requests.

**Acceptance Scenarios**:

1. **Given** an existing connected identity, **when** capture runs, **then** it
   reaches that account and does not silently provision an unrelated identity.
2. **Given** an untrusted origin or invalid identity proof, **when** a request
   attempts capture, **then** the supported request flow refuses unauthorized
   access without wildcard or general opaque-origin admission.
3. **Given** an extension connection during web deployment or reconnect, **when**
   the native lifecycle changes, **then** capture outcomes remain accurate and
   pending work is not duplicated by automatic replay.

### Edge cases

- A socket opens but never answers; local readiness must not imply remote success.
- A retained identity has partial cached data, expired credentials or later
  permission rejection; distinguish unavailable data from an empty result.
- An identity changes A → B → A while earlier work remains in flight; stale
  capabilities and results cannot act as the current binding.
- A previous app build remains cached or cannot be ordered by schema history;
  handle the native wait/refusal outcome without destructive repair.
- Multiple tabs or an extension still hold native resources during close;
  distinguish waiting, actual release and forced disposal.
- Promoting an old deployment leaves a newer Vercel core in place; recovery must
  not depend on deployment promotion being a data downgrade.

## Requirements

### Functional Requirements

- **FR-001**: Active Jazz consumers MUST use one reviewed beta release, including
  Local First's development/peer pins, Clipper's explicit `jazz-napi` dependency,
  matching native/Wasm/worker artifacts and the root lockfile.
- **FR-002**: The integration MUST prefer documented native APIs and lifecycle.
  Each retained patch MUST have a concrete product need, a demonstrated failure
  of the supported integration and a bounded, reviewed disposition. An old test
  or absent custom hook alone is insufficient justification.
- **FR-003**: Guest-capable gateway admission MUST adopt native device-account
  semantics, including account creation for a valid proof, using
  `accountFor(request, { deviceAccounts: true })`. Lookup-only admission is no
  longer a required behavior.
- **FR-004**: Permission-scoped `forReqUser` device access MUST be accepted.
  Feature-specific provider identity and membership requirements MUST remain
  explicit and independently enforced.
- **FR-005**: Jazz MUST verify identity proofs and authorize data access. The app
  MUST NOT substitute decoded token claims for verified native admission.
- **FR-006**: Application/domain runtimes and Jazz session ownership MUST remain
  in workers. Window adapters MUST stay limited to required browser primitives
  and rendering/navigation effects. Reassess extension transport, proof renewal,
  retry and update handover before retaining custom behavior; preserve the
  minimal worker-host bridge where beta cannot supply those primitives directly.
- **FR-007**: Existing identities, recoverable accounts, schema history, exact
  business data and binary values MUST survive the upgrade without resetting or
  silently switching the destination.
- **FR-008**: Supported local reads and durable edits MUST survive full offline
  browser-process restarts and reconcile after connectivity returns.
- **FR-009**: Local durability, remote acceptance, rejection and unknown outcomes
  MUST remain distinct. Unknown writes MUST NOT be automatically replayed.
- **FR-010**: Session changes and close MUST preserve explicit resource ownership,
  settlement and stale-binding protection through the chosen native lifecycle.
- **FR-011**: Production app identities, namespaces, storage paths and regions
  MUST be preserved. The existing Vercel cores require explicit `region: 'iad1'`;
  environment/branch namespace selection MUST keep the same destinations.
- **FR-012**: Tests MUST verify product outcomes and selected native semantics.
  Replace superseded registration, request rejection and topology expectations;
  preserve invalid-proof, permission, durability and data-loss controls.
- **FR-013**: Qualification MUST cover Local First's public packed consumers,
  Finance, Clipper web and the packaged extension. Root website checks alone
  MUST NOT be reported as workspace upgrade qualification.
- **FR-014**: Retained-data upgrade and recovery MUST be rehearsed on disposable
  copies before production. The recovery procedure MUST account for Vercel's
  newest-core behavior and protect the originals.

### Key Entities

- **Device account**: A native Jazz account controlled by a device-held key;
  valid admission may create its registry assignment.
- **Backend identity**: A user verified through application authentication, with
  separate feature-specific provider and membership requirements.
- **Session binding**: The current native account/session resource lifetime;
  observations and operations must not outlive its authority.
- **Retained store**: Existing identity, schema/history, rows and binary values,
  together with the deployment destination and required storage metadata.
- **Patch disposition**: Evidence that a customization is removed, replaced by a
  supported API, deferred with an accepted limitation or narrowly retained.

## Success Criteria

- **SC-001**: Every active consumer resolves the selected Jazz release with
  matching runtime assets; relevant package, type, generation and build checks
  pass, including public packed Local First consumers.
- **SC-002**: Every responsibility in the current patch has a recorded
  disposition. Zero retained customizations are justified solely by historical
  architecture or tests; zero lookup-only gateway patching remains.
- **SC-003**: New and existing device accounts pass native gateway/request
  acceptance scenarios; invalid credentials and unauthorized private-data
  access are refused. Provider-required features retain their explicit checks.
- **SC-004**: Chromium, Firefox and WebKit qualification demonstrates retained
  offline edits through two full process restarts and successful reconciliation.
- **SC-005**: Selected native session recovery, close, old/new build handover and
  packaged-extension capture pass without silent identity replacement, lost
  durable work or automatic replay of unknown writes.
- **SC-006**: Representative retained-store comparisons preserve exact identities,
  row values, financial amounts, audit metadata and binary bytes; a recovery
  rehearsal succeeds on isolated copies without modifying original stores.

## Implementation decisions and boundaries

Worker placement is selected. Extension request flow and any residual patch
beyond the minimum worker-host bridge are design decisions to resolve against
the researched native API, not reasons to build another compatibility layer.
Record the selected design, changed behavior and actual remaining limitations before implementation
qualification. Native retry timing may differ from the old integration.

Existing app-specific financial, provider-secret, publication and identity-switch
requirements still apply. If a concrete requirement conflicts with a supported
native behavior, document the exact conflict rather than assuming either the
old architecture or a weaker product guarantee is mandatory.

Use the B1–B6 backlog below for design, coherent dependency adoption,
implementation review, consumer qualification, retained-data rehearsal and
production review. Existing implementation/test review and release gates apply;
this specification records intended behavior and does not claim those gates
have passed. Do not change active selectors or unrelated shared-workspaces work.

## Out of scope

- Hosting migration, new backend providers or a universal SDK facade.
- Unrelated framework/auth dependency upgrades or new pending-upload UI.
- Account/workspace merging, expanded publication rights or weaker tenancy rules.
- Mechanical preservation of old patches, test assumptions or internal protocols.
- Automatic production deployment, storage resets or destructive rollback.

## Assumptions and evidence limits

The recorded beta.1 source and published package are the design baseline.
Previous alpha qualification is historical evidence, not a beta pass. The local
beta results below establish only their exercised fixtures and environments;
production compatibility and recovery require the remaining retained-data gates.

## Research evidence

The source audit used monorepo `e7b8f5e7de7fc30bae132d8a980e213b0186983b`;
implementation uses the newer main baseline recorded below. Research counts
refer to that audit and are not claims of completed migration.

### Sources and package integrity

- Baseline SDK: [alpha.67, commit 27eb8f5](https://github.com/garden-co/jazz/tree/27eb8f54165460aa397a198466ddc4bc1b0aebda).
- Candidate SDK: [beta.1, commit c73bed9](https://github.com/garden-co/jazz/tree/c73bed9a4e868071f10de490ae3f753f3081772f).
- [Published npm metadata](https://registry.npmjs.org/jazz-tools/2.0.0-beta.1)
  and its tarball were downloaded independently. The tarball's SHA-512 matches
  its registry integrity:
  `sha512-1bMX10i3XyeaUobVg5vBG19NLV3vcVd9iIaWE5TQitCj2MbeT26gwL7QVDYrfu8aGO8e3kpDrFwfpm8eOnMLwQ==`.
- [Upgrade instructions](https://jazz.tools/docs/operating/backups-and-upgrades)
  and the tagged source under `docs/content/docs/operating/backups-and-upgrades.mdx`.
- Historical baseline patch: [alpha.67 patch](../../patches/jazz-tools@2.0.0-alpha.67.patch).
  Historical alpha.60 reconciliation describes its origin, not its current contents.

Temporary inspection material is in `/private/tmp/jazz-beta1-upgrade-research`
(tagged Git checkout) and `/private/tmp/jazz-beta1-package-research`
(metadata, verified archive and extracted published files). These directories
are reproducible research material, not required repository dependencies.

### Dependency and API findings

The coherent active update comprises:

| Manifest | Change |
| --- | --- |
| `packages/local-first/package.json` | Jazz development dependency and optional peer pin |
| `apps/finance/package.json` | Jazz dependency |
| `apps/clipper/apps/web/package.json` | Both `jazz-tools` and the explicit `jazz-napi` dependency |
| `apps/clipper/apps/extension/package.json` | Jazz dependency |
| `pnpm-workspace.yaml` and `pnpm-lock.yaml` | Patch selection, version-specific peer rule and coherent resolution |

The two Clipper experiments still use alpha.60 but are outside the root workspace
package globs. Preserve those historical experiments and vendor archives; they
are not active beta consumers.

The published beta requires Node >=22.18 and still accepts Better Auth ~1.7.22,
Svelte ^5, Vercel Sandbox >=3.9.0 and Vercel Functions >=3.10.0. The apps already
pin Better Auth 1.7.22, Sandbox 3.9.1 and Functions 3.11.0. No related upgrade is
required by these peers. Keep the separate Better Auth provider patch.
Implementation uses the prescribed Node 24.22.2 and pnpm 10.28.0.

All ten `jazz-tools` package subpaths imported by active source remain exported
in the published beta. This checks entry points, not every named export.
Both app schemas already use `s.defineSchema`, auth uses `acceptDeviceAccounts`,
and the shared runtime uses `createJazzClient`. The old schema/auth codemod is
not a prerequisite. Generic `getSession` matches in Better Auth and local helper
callbacks must not be mistaken for the removed Jazz Svelte hook.

A literal scan found 41 `authMode: 'local-first'` fixture values across 25 files:
3 Local First files, 9 Finance files and 13 Clipper files. Update those values
to `device-account`. Neither active app's generated permission JSON contains
`authMode`, and their policy source does not compare it. This removes the
previous assumption that their production policies necessarily need that rename.
Preserve `tier: 'local-first'`, package paths, JWT issuer and wire identifiers.

### Patch disposition

The evidence column identifies differences from our implementation. An absent
hook proves that our current integration cannot run unchanged; it does not prove
that Jazz needs that hook or that we should port its patch. Worker ownership is selected; other custom behavior still requires a
demonstrated product need.

| Responsibility | Beta evidence | Planned disposition |
| --- | --- | --- |
| Dedicated-worker browser detection | `runtime/client.ts` still requires Window/document; `runtime/db.ts` and `default-runtime-source.ts` still require Window/Worker. | Keep session ownership in the application worker. Retain the minimum browser-worker runtime detection required by this confirmed topology. |
| Window-owned SharedWorker creation and generation storage | `RuntimeSourcesConfig` has no `browserWorkerHost`; broker creation directly calls `new SharedWorker`; generation directly uses `localStorage`. Session option validation still excludes only the existing internal port/session fields before checking cloneability. Published declarations and JS agree. | Keep the existing narrow Window host for open/readGeneration/writeGeneration. A six-file beta platform patch supplies that missing boundary while Jazz retains storage and generation policy. |
| Fresh proof when joining an existing broker | `acceptPeer` still takes claims, epoch and identity, then uses `this.selfSignedClientProof`. `connectTab`/`attachTab` do not retain the joining proof for that call. | The worker/origin-only patch failed fresh-tab admission after the owner proof expired. Forward the joining tab's proof while pinning app, author and peer identity; native signature/expiry checks remain authoritative. The unchanged expiry/refusal cases now pass. |
| Retry without requiring remote sync | `session/state.ts` still routes replacement through `stopPastRefusal`, which starts with `shutdown({ waitForSync: true })`. The exact alpha.67-to-beta diff does not change this branch. | The native visible retry failed with `GracefulShutdownSyncError` through an expired proof. For explicit retry only, close with `waitForSync: false` to flush locally before replacement. Other shutdown/sign-out behavior stays native. Expired, forged, foreign-audience and identity-mismatch recovery cases pass. |
| Explicit Chrome extension origins | Backend settings still take `new URL(origin).origin` and reject `null`, which Node returns for Chrome extension URLs. | Retain the existing bounded origin fix for the current worker/extension transport: beta rejects the explicitly configured Chrome origin during backend configuration. Restrict admission to the configured 32-character extension ID; qualify native transport and refusal controls. |
| Resolve a registered device account for gateway admission | Beta adds `accountFor(request, { deviceAccounts: true })`, but calls `deviceAccountOf`, then admin `found-local-first`, rather than lookup-only `resolve`. | Adopt the native option, including its account-creation behavior. Remove lookup-only SDK patching and replace the obsolete unregistered-proof rejection expectation with native admission and permission-isolation coverage. |

Primary source boundaries:
[runtime context](https://github.com/garden-co/jazz/blob/c73bed9a4e868071f10de490ae3f753f3081772f/packages/jazz-tools/src/runtime/context.ts),
[broker connection](https://github.com/garden-co/jazz/blob/c73bed9a4e868071f10de490ae3f753f3081772f/packages/jazz-tools/src/runtime/native-runtime/browser-shared-worker-connection.ts),
[native admission](https://github.com/garden-co/jazz/blob/c73bed9a4e868071f10de490ae3f753f3081772f/packages/jazz-tools/src/runtime/native-runtime/native-runtime-adapter.ts),
[broker core](https://github.com/garden-co/jazz/blob/c73bed9a4e868071f10de490ae3f753f3081772f/packages/jazz-tools/src/worker/jazz-broker-worker-core.ts),
[session replacement](https://github.com/garden-co/jazz/blob/c73bed9a4e868071f10de490ae3f753f3081772f/packages/jazz-tools/src/session/state.ts),
[backend requests and origins](https://github.com/garden-co/jazz/blob/c73bed9a4e868071f10de490ae3f753f3081772f/packages/jazz-tools/src/backend/create-jazz.ts).

This disposition first tried the supported lifecycle with only the required
worker/origin bridge. The two retained recovery changes follow the concrete
browser failures recorded below. The broker bundle was rebuilt from beta modules
with those changes and checked against the matching beta WASM; the old alpha
bundle was not transplanted.

### Native account semantics

The gateway now opts into `accountFor(request, { deviceAccounts: true })`.
Beta's `deviceAccountOf` invokes `found-local-first`; the registry's
`FoundDeviceAccount` operation calls `register_inner` if no assignment exists.
See the [pinned registry implementation](https://github.com/garden-co/jazz/blob/c73bed9a4e868071f10de490ae3f753f3081772f/crates/jazz/layers/types/src/account_registry.rs).
The old unregistered-proof rejection expectation must change. Native
`forReqUser` device access is also accepted; publication's explicit Better Auth
and linked AT Protocol identity checks remain separate.

### Update handover and retained data

Beta orders builds by schema history, drains accepted local writes, releases the
store and invokes `onNewerBuild`; its default reload and loop marker require
Window `location` and `sessionStorage`. Use the supported callback through the
existing worker/Window lifecycle. SDK build ordering and draining stay native.
See [handover](https://github.com/garden-co/jazz/blob/c73bed9a4e868071f10de490ae3f753f3081772f/packages/jazz-tools/src/runtime/connection-manager/browser-connection-manager.ts)
and [reload behavior](https://github.com/garden-co/jazz/blob/c73bed9a4e868071f10de490ae3f753f3081772f/packages/jazz-tools/src/runtime/newer-build-reload.ts).

Vercel's startup script retains the highest core version seen by its Drive and
removes older native addons. Promoting an older deployment does not downgrade
that core. The upgrade guide has no supported Vercel core backup/export workflow;
revisit historical Finance snapshot-reader techniques only on isolated copies.
Preserve namespaces, app identities, SQLite paths and `iad1`. Rehearse recovery
with complete SQLite/large-value snapshots and isolated chunk storage before
production. Use the documented detach procedure where copies run alongside
originals. See the [Vercel store source](https://github.com/garden-co/jazz/blob/c73bed9a4e868071f10de490ae3f753f3081772f/packages/jazz-tools/src/backend/vercel-store.ts).
The four original Finance save workflows now pass unchanged on beta, as recorded
below. Their intermittent historical failures remain unresolved; passing workflows
and generic transaction fixes do not establish a root-cause fix.

## Implementation status

Draft [PR #56](https://github.com/delightful-labs/delightful-labs/pull/56) targets
main from `feat/jazz-beta-upgrade`, based on
`9344dff27b0cf41e79750d0e3a7564a7e85a66da`. The user's implementation, testing,
commit/push and draft-PR authorizations persist. Merge, production rollout and
unapproved data acquisition remain separately gated. Original checkouts,
selectors, user servers and data are preserved.

### Implemented

- Pin the four active Jazz consumers and Clipper's explicit NAPI dependency to
  beta.1, with a coherent root lock. Remove the obsolete SDK peer allowance;
  preserve unrelated dependency records and the separate provider patch.
- Use native device-account gateway admission, keeping publication's explicit
  provider checks. Update device-auth fixtures to the native account kind.
- Preserve existing storage paths, app identities, namespace functions and
  `iad1`; derive Clipper's runtime/cache version from the installed SDK.
- Route `onNewerBuild` through existing worker shutdown owners and reload only
  after clean closure. A per-build Window marker bounds cached-old-build loops.
- Retain only demonstrated worker-platform, extension-origin and proof/retry SDK
  fixes. The beta patch changes 12 files, as did the alpha patch; native backend
  account admission is unpatched. Six files bridge Window-only primitives, one
  bounds explicit extension-origin normalization, and five carry proof/retry and
  matching broker changes. The broker verifier remains necessary for the shipped
  generated artifact.

| Owner | Update progression | Completion rule |
| --- | --- | --- |
| Finance application worker | `NEWER_BUILD` → existing CLOSE/domain drain/session-store-broker close | Window reload only after acknowledged clean completion. |
| Clipper realm host | `NEWER_BUILD` → existing SHUTDOWN/surface-acquisition-session drain | Publish reload only after clean terminal output, including extension consumers. |
| Window | Reload and retain the old immutable worker-build marker | Refuse a second reload from the same cached old build. |

No domain runtime moves into Window. SDK sessions, generation choice, build
ordering, admission verification and accepted-write draining remain native.
Competing shutdown/navigation and failed cleanup do not become successful reloads.

### Corrections established by failures

| Failure | Correction and retained requirement |
| --- | --- |
| Clipper document arrived before reverse capture metadata; throwing from projection ended its observer. | Root list and pending-content queries at `documentCaptures`, with native required document includes and the existing pending filter. Keep all four record guards, permissions and histories. Native late-metadata/completion and malformed-link cases pass; the old query fails the regression. |
| A joining tab reused an expired broker-owner proof; visible retry demanded remote sync through that proof. | Forward the joining proof through native verification and use local flush for explicit retry. The smaller worker/origin-only patch failed five of 33 unchanged native cases; the final patch passes all 33. |
| Finance transaction reads waited on an established but silent remote connection. | Explicit native LocalFirst reads for transaction edit/tag/check operations. Original offline persistence assertions pass. |
| Transfer controls disappeared before unlink feedback was rendered. | Keep the existing machine-selected feedback visible after editor deselection. Original unlink assertions pass. |
| Workspace test helper dispatched a redundant same-value selection and raced navigation. | Skip an already-selected matching route; otherwise await the actual navigation commit. Preserve all permission assertions and sanitized diagnostics. |
| Clipper CI sampled a newly bound library before its asynchronous ROWS observation. | Observe the exact original saved ID in both documents under the existing 15-second deadline. Keep all six engine/build cases, one reload, cached-old-build refusal and release acknowledgements. A nonexistent-ID control still fails. |

The four original Finance save workflows pass without retries. Their historical
intermittent unknown-save failures are not claimed comprehensively fixed; preserve
existing unknown-outcome protections and diagnose actual future error evidence.

### Verification

Node 24.22.2 and pnpm 10.28.0 were used. The user's subsequent instructions to
continue implementation and complete larger slices authorize the implementation
and verification reported here. No release authorization is inferred.

| Check | Observed result |
| --- | --- |
| Root install and dependency graph | Final `pnpm install --frozen-lockfile --ignore-scripts` passes. Coherent beta.1 graph with no active alpha Jazz dependency or unrelated package-record changes. Existing unrelated layerchart/runed peer warning remains. |
| Patched artifact comparison | All 12 patched files match across Local First, Finance, Clipper web and extension. The maintained read-only verifier rebuilds the broker byte-for-byte from readable modules, independent of working directory, using pinned upstream actual WASM instantiation and minified ABI checks. Its optional output refuses an existing file without changing its bytes. |
| Library packaging and public packed consumers | UI/Local First package generation and publint pass. Final Local First `check:consumer` passes public declarations, backup readers, archive cases, native ports and ES-module worker execution/builds. |
| Workspace identity | `pnpm monorepo:check-links` passes across all consumers. Final fetch confirms `origin/main` remains `9344dff27b0cf41e79750d0e3a7564a7e85a66da`. |
| Native generation | Finance and Clipper `generate --check` pass; generated application schemas, permissions and binding files are unchanged. |
| Final static checks | Local First library strict TypeScript, Finance app/service-worker/standalone TypeScript, and Clipper coordinator/web/service-worker/extension checks pass. App Svelte checks report zero errors/warnings. |
| Full unit suites | Local First: 1,362 cases in 66 files; Finance: 1,849 in 140; final Clipper: 1,029 in 155. Total: 4,240 passing cases, including nine handover cases and two native capture-observation regressions. |
| Clipper component suite | 34 cases in seven files pass. |
| Finance native application-worker browser suite | 84 cases pass across Chromium, Firefox and WebKit, including six actual schema-driven handover cases. |
| Packed Finance application | Historical upgrade 200, native bindings 69 and application-worker 84 cases pass in the isolated packed fixture. Its 1,298 app input files match current source; the standalone service-worker configuration is the intentional fixture override. |
| Finance native worker bindings | 69 cases pass across the three browser engines; test TypeScript also passes. |
| Clipper native worker suite | Combined `test:worker` passes all 33 existing worker cases plus six actual schema-driven handover cases across the three engines. Covers broker-owner proof expiry, refused proofs, visible retry, late-port cleanup, resource release, descendant delivery and cached-old-build loops. |
| Clipper production offline suite | Final implementation: all 12 cases pass, including source edits through complete offline restarts, HTTP-cache-cleared readers with endpoints down, existing/restored/expired identities, shell updates, native annotations and restored-profile reconciliation. The captured reverse-metadata failure is corrected by native query selection; no original assertion or timeout was weakened. |
| Packaged Clipper extension | Build and all 12 Chromium cases pass, including offline capture/browser restart, explicit restoration, hostile messages, stale account connections and repeated settings teardown. |
| Production builds | Final Finance production build passes locally. Both Clipper production offline builds pass with the Netlify adapter; the extension test build passes. Subsequent preview evidence is recorded below; no production deployment occurred. |
| Native backup/export | All 20 cases pass. |
| Backup/restore | All 72 functional cases pass; seven existing opt-in performance measurements are skipped. Exact fields, relationships, full object sets and attachment bytes are covered. |
| IndexedDB account store | Packaging/types and all 60 native browser cases pass. |
| Historical Finance upgrade | Updated schema harness passes all 200 cases. Actual alpha.60 native records and v1 archives open under beta, with exact amounts/identity/attachment assertions and native close/reopen writes. |
| Historical Clipper upgrade | Final schema harness passes all 68 cases, including historical production-schema migration, retained reading state and both capture-observation regression cases. |
| Native schema identity | Alpha.67 and beta compile identical current schemas, complete histories, migrations and transforms for both apps; generated permission tables match exactly. Historical alpha.60 schema hashes remain in their histories. |
| Retained-reader fixture rehearsal | Three disposable destination fixtures pass exact comparison across all 29 Finance tables, audit fields, identity and 1,048,583 attachment bytes each. Both default file-backed and SQLite-backed blob stores pass. Every source snapshot byte remains unchanged. Destination names are fixture labels, not production/preview qualification. |
| Retained-reader refusal controls | Unsupported external blob storage and missing file chunks are both refused. Source snapshots remain byte-identical, and temporary scratch stores/HMAC keys are removed after failure. |
| Original Finance save workflows | All four unchanged Playwright cases pass on beta, with zero retries: imported expense/income edits offline with exact provenance/tag assertions; income check edit plus both account IDs; workspace rename/reload followed by USD → TZS save/reload and an account using that default. Traces retained. Historical intermittent failures remain unresolved. |
| Actual current-main retained Finance | Exact identity and all 29 tables/37 rows, including all four audit fields, match alpha.67 and beta. This store has no binary cells. |
| Actual current-main retained Clipper | Exact identity and all 22 tables/28 rows, audit fields and three binary cells totaling 121,582 bytes match alpha.67 and beta. |
| Actual local recovery | Both main stores pass a committed beta probe write and reopen, then exact identity/rows/audit/binary recovery under alpha.67 from a fresh copy of the untouched snapshot. Snapshot bytes remain unchanged; scratch stores and HMAC keys are cleaned up. |
| Older annotations store | Its alpha.67 baseline open refuses a disconnected migration graph; pinned beta native schema diff also refuses the required/optional column change. User selected preservation rather than migration. Complete snapshot, schema, permissions and pinned alpha.60 runtime metadata are preserved privately. |
| Shared-lockfile regressions | UI static check and 131 unit cases pass. Website static check, 152 unit cases, production build and built-route/feed/sitemap verification pass. |
| Changed-file quality | Existing per-project formatters and Local First/Clipper lint pass. Staged source/docs pass whitespace checks; the generated SDK patch applies to the pristine beta tarball with `--check --whitespace=error-all`. Local spec links, shared guidance and all 23 monorepo tooling cases pass. |

### Hosted CI and previews

All 33 [PR checks](https://github.com/delightful-labs/delightful-labs/pull/56/checks)
passed on `683dc411`: Finance's 18 jobs, Clipper's six and Foundation's four, plus
status/title checks. Clipper's corrected hosted worker job reports 33 worker,
six handover, 12 offline and two sample-data passes; the same full job passes
locally. Its previous head failed the immediate saved-row sample; the aggregate
red check reported that same failure. Source correction `995f80c7` also qualified
the Finance runtime fixes. Earlier superseded/canceled runs are not counted as
successful workflows.

Protected READY previews for Finance (`dpl_71Uc64c7A4DNjy8j4Jp2uhY9zJgv`, source
`995f80c7`) and Clipper (`dpl_F489SGH4T4d3Yw1bNNjr44BfzViy`, source `743c6926`)
use the verified projects in `iad1` and per-project namespace
`preview-feat-jazz-beta-upgrade-ed86022e`. Private CLI OIDC authentication produced
native account HTTP 200 and SharedWorker WebSocket 101 responses. Fresh-profile
Finance account save/reload and Clipper example.com resolve/extract/save/reload
pass with no page errors or foreign-origin requests. Worker CDP authentication
must detach after handshake so it does not keep the old broker alive across
navigation. Temporary profiles were removed; no protection setting or public
share link was created. These are fresh-profile previews, not hosted recovery.

### Actual retained-data and recovery evidence

The user explicitly approved brief local store pause/copy/resume, then selected
**“Upgrade main; preserve the older store and snapshot.”** Complete captures,
identity files, WAL/shared-memory/local blobs, integrity manifest and the excluded
legacy schema/runtime metadata are preserved privately at
`/Users/matt/Backups/delightful-labs/jazz-beta-2026-11-24-uv60_ng2`.
Only scratch copies were opened with beta. Original bytes matched before/after;
Finance and older Clipper resumed after 34 ms and 33 ms pauses. Current-main
Clipper was captured closed under a native-compatible OS lock.

| Input | Observed result and scope |
| --- | --- |
| Current-main Finance store | Same identity, 29 tables/37 rows and all four audit values match alpha.67/beta.1. No binary cells. Beta probe write/reopen and fresh alpha snapshot restore pass. |
| Current-main Clipper store | Same identity, 22 tables/28 rows, audit values and three binary cells/121,582 bytes match. Beta probe write/reopen and fresh alpha snapshot restore pass. |
| User's latest Downloads export | `finance-backup (4).dlf`, November 7, 2026, 3,344,779 bytes. User states no data changes since export. Native envelope integrity and Finance v2 graph validation pass. Actual worker-owned Restore Workspace UI preserves all 619 records: 542 transactions, 22 accounts, 16 categories, eight transfers, ten tags, 20 links and one workspace. Original payload/history bytes match, including the 1,118,293-byte embedded history attachment. Full browser restart and another restart offline with HTTP cache cleared preserve the rows and new identity. No page errors/foreign requests; source file unchanged and temporary profiles/copies removed. |
| Native mixed-version Finance clients | Alpha.67 and beta.1 concurrently exchange exact fields/audit values through a beta core, reconcile an offline edit and refuse writes after revocation. Backend users, separate device accounts and beta opening alpha's unchanged opaque AccountStore pass. Revocation-negative control fails. This does not qualify Clipper's full mixed-version graph, a persistent alpha browser or installed extensions. |

The export restore intentionally creates new row IDs, owner membership and current
Jazz audit values, while preserving original attribution/history as inert source
bytes. It provides a verified Finance recovery route without locating an old
browser, not old sign-in credential recovery or an original-profile upgrade.
No live restoration destination was changed. The localhost test app and its
in-memory data were discarded. LAN exposure was rejected; the accepted rehearsal
used only `127.0.0.1`.

Recovery selects the snapshot's actual baseline SDK, compares candidate data
before writing, verifies a committed probe after reopen, and restores a fresh
untouched copy. A modified store is refused as a restored snapshot. Beta-created
preview data requires beta-to-beta recovery; an older deployment is not rollback.
Default file and SQLite blobs pass; unsupported external/custom layouts and
missing chunks are refused. No original store or profile is opened under beta.

The excluded annotations worktree uses alpha.60 at `d2f21c8f`. Alpha.67 refuses
its disconnected migration graph; beta's native migration diff refuses its
required/optional `notes.documentId` change. Highlight relations also differ.
A future upgrade needs a separately scoped staged additive/data-copy migration,
not an invented history edge or reset. The user selected preservation. See
[native migration rules](https://github.com/garden-co/jazz/blob/c73bed9a4e868071f10de490ae3f753f3081772f/crates/jazz-codegen/src/migrations.rs).

### Investigation scope and reproducibility

The completed archive, mixed-version and recovery investigations do not require
new permanent operator programs in the upgrade PR. Their results remain above;
the exact programs and full run record remain in the
[qualified investigation commit](https://github.com/delightful-labs/delightful-labs/tree/683dc4113bfadac81361a88bfd70cc82578522bb/apps/finance/tests/worker-upgrade)
and its [spec record](https://github.com/delightful-labs/delightful-labs/blob/683dc4113bfadac81361a88bfd70cc82578522bb/specs/005-jazz-beta-upgrade/spec.md).
The final diff removes `backup-file.mjs`, `mixed-version.mjs` and
`retained-recovery.mjs` (759 lines) and restores the archive fixture's original
contract. CI-backed native handover, direct bug regressions, existing upgrade
fixtures and the shipped broker's reproducibility verifier remain maintained.
No runtime requirement is removed to reduce the diff.

Maintained commands, from `apps/finance` unless scoped otherwise:

```sh
node tests/worker-upgrade/run.mjs --schema
node tests/worker-upgrade/run.mjs --clipper-schema
node tests/worker-upgrade/run.mjs --worker
node ../../scripts/jazz/verify-beta-broker.mjs /path/to/jazz-source-checkout
node tests/worker-upgrade/retained-prepare.mjs /path/to/qualified-finance-artifacts
node tests/worker-upgrade/retained-prepare.mjs /path/to/qualified-clipper-artifacts --clipper
node /path/to/prepared-readers/retained-compare.mjs /path/to/snapshots finance
pnpm --dir ../clipper test:worker
pnpm --dir ../clipper test:offline
pnpm --dir ../clipper test:extension
```

Preparing readers does not authorize data acquisition. Existing static, package,
workspace-link, native-generation and selected application checks retain their
normal project commands; root defaults target the website.

## Implementation backlog and release gates

| Order | Status                                                     | Required evidence                                                                                                                                                        |
| ----- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| B1    | Implemented                                                | Native account/lifecycle behavior; every residual worker/origin/proof patch tied to a demonstrated limitation.                                                           |
| B2    | Implemented                                                | Coherent beta dependencies, native pins, schemas, identities, namespaces and regions.                                                                                    |
| B3    | Authorized and completed for implemented scope             | Reviewed implementation and subsequent explicit instructions to continue implementation/testing.                                                                         |
| B4    | Selected checks pass                                       | Shared packed consumers, both apps' native/offline/handover/permission coverage and packaged extension; latest-head CI must resolve.                                     |
| B5    | Local and fresh-preview scope passes; hosted recovery open | Exact native snapshot comparisons/recovery and actual Finance export restoration pass. Hosted complete-store/chunk recovery remains unqualified.                         |
| B6    | Source merged; production gates remain open                | Source is on monorepo main. Complete hosted recovery and intended live-destination review before production rollout; source merge supplies no hosted-data authorization. |

Remaining release work:

1. Acquire authorized complete hosted preview/production snapshots, including
   external chunks, and rehearse recovery. Read-only inventory found separate
   project Drives in `iad1`; reported 1 GiB is capacity, not measured usage.
   Proposed preview-only readers use same-project/region read-only Drive snapshot
   mounts, ephemeral one-vCPU Sandboxes, five-minute limits, no ports or outbound
   network, and scratch copies before SDK opens. Automatic approval review refused
   creation because local-copy approval did not cover hosted data in new compute.
   No Sandbox was created; this approval remains pending. Production data access
   is separately unauthorized. Never resume/stop an original core to inspect it.
2. Review coordinated backend/browser/extension compatibility and choose the live
   Finance recovery route: retain an existing identity or restore a new workspace
   from the verified unchanged export. Original-profile upgrade and full Clipper
   mixed-version/installed-extension rollout remain unqualified.
3. Preserve unknown-outcome protections and actual error diagnostics. Passing the
   original save workflows does not resolve every historical intermittent failure.
4. Source merge is complete. Obtain explicit production authorization after the
   namespace, identity, region and recovery review. Preserve the excluded annotations
   store and snapshot.

## Beta.7 adoption — December 1

Owner authorized implementation/testing after the beta.2–7 investigation. The
registry and release metadata identify beta.7, published December 1 at 04:22 UTC;
source is `d415f2a323ae0b8c5b131a2b72025ffdb49144a1`. Published declarations/JS
were compared against installed beta.1 before changes. Existing app feature
selectors, Finance data/identity/store paths, Vercel regions/namespaces and
unknown-write custody remain protected. Encryption and attachment migration are
outside this mechanical upgrade.

- Pin all four consumers, Local First's peer and matching native/WASM artifacts
  together. Rebase the existing 12-file patch; remove its superseded active file.
  Window runtime detection, SharedWorker/generation hooks, exact extension-origin
  normalization, joining-proof renewal and local-flush retry still lack native
  equivalents. Keep the new account-founding argument and encryption-handle
  exclusion intact. No new SDK wrapper or patch responsibility is introduced.
- Add explicit `blobs: files()` at SQLite sites previously using that default.
  Vercel already uses `blobs: 'sqlite'`. Historical seed programs retain their
  old SDKs; candidate fixtures and current retained readers use explicit storage.
- Native changes to qualify: beta.2 shared-device sign-out; beta.6 device-account
  founding and online contact for restoring a key not already kept; beta.7 stale
  serializable-write rejection. Read decisions through the transaction, and do
  not replay unknown writes. The additional older-client restriction concerns
  inherited rows in live branch views, not every older client.
- Capture authentication uses native `db.getDeviceAccountProof()` instead of
  treating `getConfig().jwtToken` as a request proof. beta.7 can found an account
  under its app id while its sync token addresses the endpoint. The gateway and
  browser fixtures use the same public proof contract; invalid/expired/forged/
  foreign-audience/revoked proof and permission assertions remain unchanged.
- Native Vercel startup/read fixes, warm Sandbox handover, platform-specific native
  installs and permission/index optimizations remain SDK-owned. Keep current
  native schema builders/relations/transforms; review generated artifacts rather
  than introducing another schema format.

Encryption can support future private data through schema-declared columns, spaces,
membership, rotation and recovery. It does not automatically preserve Finance's
per-operation verified passkey/PRF credential rule or DLF's portable password backup
format. Encrypted tables restrict relations, queries, transforms and merge strategies;
existing plain data needs copying into newly encrypted tables. beta.7 also documents
thin-to-local-first edit-loss and same-transaction space-member key-delivery issues.
Current consumers request local-first immediately; encryption needs a separate design.
The matched published WASM grows from 9,206,395 to 18,261,537 bytes
(3,226,167 to 5,843,862 bytes with Node gzip), even with encryption off.
The production-offline campaign passes with one WASM asset per build; its
recorded cold offline reader load is 1,157 ms, not a comparative benchmark.

Attachment cleanup replaces Finance’s manual 256 KiB `fileParts` handling across
upload, replacement, assembly and backup/restore with one native byte value per
immutable file, as Clipper uses. Both beta.1 and beta.7 expose transactional
streaming byte writes; the old missing-API rationale was stale.

The owner clarified on December 1 that preserving existing files and old backup
compatibility must not drive code bloat. This follow-up may drop old attachment
layouts and backup-format support instead of retaining permanent dual-read,
dual-write, legacy decoder or migration-framework code. A small one-time conversion
may be considered if useful; discuss substantial compatibility work before adding it.
This scoped decision supersedes the earlier preservation wording for this cleanup.
Keep authorization, ordinary offline reads, atomic replacement and current-format
backup/restore correct. Existing financial rows, identity and access rules remain
protected. Actual reset/deletion of existing stores or backup files needs explicit
authorization; this decision does not perform either.

Local qualification passes on beta.7:

- Matching SDK/WASM/native artifacts in all four consumers; the rebased broker
  passes actual WASM instantiation, minified ABI and reproducible rebuild checks.
  The patch retains 12 files and shrinks from 383 to 372 lines.
- Local First: types/lint/format, 1,378 unit/model cases, public packed consumers,
  60 native IndexedDB cases, package/publint and Storybook build.
- Finance: app/service-worker/test types, unchanged generated schema/permissions,
  1,933 unit/native, 69 Worker-binding, 84 application-Worker browser, 51 permission
  and 15 transfer/image-editor cases; production build. The isolated retained
  alpha.60 schema/backup/restore campaign passes 201 cases with native schema
  identity comparison. It opens disposable fixture data, not hosted stores.
- Clipper: types/lint, 1,000 unit/native and 34 component cases, all 21 packed
  exports, 31 Worker browser, six handover, 71 web, 12 production-offline and
  12 packaged-extension cases; web/extension builds.
- Frozen install, peer/link discovery, six-context guidance, all 23 repository
  tooling cases and whitespace checks pass. Existing unrelated layerchart/runed
  SvelteKit peer warnings remain; no unrelated package upgrade was included.

Initial gateway and web-fixture failures exposed their sync-token assumption;
using the native request proof fixes them. Assertions/timeouts were not weakened.
That SDK-only upgrade left schemas, migration files and permissions unchanged. No hosted
snapshot/recovery rehearsal or production deployment was performed; the release
approval gates above remain. Encryption remains a separate design; attachment
qualification is recorded below.

Sources: [official releases](https://github.com/garden-co/jazz/releases),
[published beta.7](https://www.npmjs.com/package/jazz-tools/v/2.0.0-beta.7),
[upgrades/storage](https://jazz.tools/docs/operating/backups-and-upgrades),
[encryption setup](https://jazz.tools/docs/e2ee/getting-started) and
[limits](https://jazz.tools/docs/e2ee/limits).

### Native attachment bytes implementation

The existing upload, replacement, backup-reader and restore actors retain ownership.
Upload validates, writes one immutable file, waits for local durability, links it,
and waits again; uncertain link settlement retains the file. Replacement retains
its transaction-local read/check/stage/commit/settle/rollback and cancellation drain,
staging one file value and the existing link atomically. No new workflow owner.
Backup validates scoped metadata, reads each native byte value, verifies size and
hash, and emits the existing whole-body archive representation. Restore stages one
byte value per file in its existing journaled transaction; source payload custody,
access checks and activation verification remain. Missing legacy bytes are unavailable,
with no legacy part reader or conversion. Native optional-column schema evolution
avoids rewriting financial rows. The owner selected full table removal despite
the generated-history size cost.
Keep the native drop-table/add-nullable-bytes lens and generated snapshot/history;
no custom backfill, legacy reader or actual database reset is included. A future
reset is separate work.
Tests are authorized by the user's continuing implementation-and-tests instructions.

Fresh local qualification: app/service-worker/test types and generated-artifact
checks; 1,934 unit/native, 69 Worker-binding, 107 native/browser restore, seven
attachment/editor browser and nine workspace backup/restore UI cases pass.
The isolated schema campaign passes 200 cases, including historical financial-row
reopening, cross-version native schema identity and current native-byte restores.
The archive wire representation already stores whole bodies; this adds no legacy
format reader. Native part-layout files are not converted. All 444 Markdown link
checks and six guidance contexts pass. Production build and final formatting pass. No original store or hosted environment is opened.

This batch removes 374 application and 174 test lines. The native migration,
snapshot and generated artifacts add 3,064 lines; the owner explicitly accepted
that cost to remove the table. Future database/schema reset is not performed here.

## Beta.9 implementation — December 12

The user merged the sharing specifications and directed implementation. This
first slice starts at merged `main` `7b8151e8` on `feat/sharing-jazz-beta9` in an
isolated checkout. It prepares the coordinated SDK upgrade before new sharing
workflows. It does not enable sharing, select role bundles, change Finance/Clipper
policies or schemas, add encryption, deploy, or open/reset user data.

### Implementation and native boundary review

- Pin `jazz-tools` to beta.9 in Local First's development/peer manifests, Finance,
  Clipper web and extension, and Clipper web's direct `jazz-napi` to beta.9. The
  lock keeps their WASM/native artifacts matched. No unrelated package version
  upgrade is included; existing unrelated lock records are preserved.
- Rebase the existing patch against the published beta.9 tarball. Its eleven
  readable module/declaration changes apply without added responsibilities;
  rebuild the twelfth file, the browser broker, from beta.9 modules. Keep the
  Window-owned SharedWorker/generation bridge, worker runtime detection,
  extension-origin normalization, joining-proof refresh and local-flush retry.
  Published beta.9 still lacks their existing dedicated-worker/extension boundary;
  this is not a new wrapper, new patch responsibility or authorization change.
- Update `scripts/jazz/verify-beta-broker.mjs` to pin upstream source
  `7c98522e8f82cb0280a22af5d98ac02396284612`. Beta.9 carries full and plain
  WASM builds. Follow its upstream build helper: instantiate each glue with its
  own binary and verify paired imports in the minified combined broker. Retain
  byte-for-byte comparison across all four consumers, working-directory-independent
  output and refusal to overwrite an existing optional output file.
- Current app runtime overrides intentionally name their native WASM/worker assets;
  beta.9 selects the full build for those supported overrides. Do not claim the
  smaller plain build's download benefit for these apps or set an internal variant
  flag to force it. No Finance/Clipper asset structure is forked for this upgrade.
- Application/native session and transaction lifetime ownership is unchanged.
  This slice introduces no new business statechart or hidden workflow. The shared
  SDK and verifier serve both apps; app feature code is not copied or rewritten.

### Prepared-slice evidence

- Published patch applies to pristine beta.9 with whitespace errors refused.
- Frozen isolated install succeeds. All consumers resolve the same SDK identity
  with their injected Local First peer; monorepo link discovery passes.
- Shared UI/Local First packages and EPUB build succeed. Local First, Finance,
  Clipper web and extension type/service-worker checks pass with no errors/warnings.
- The broker build verifier passes full/plain native WASM instantiation, paired
  minified ABI, working-directory-independent output and exact installed bytes in
  Local First, Finance, Clipper web and extension. These are build/artifact checks,
  not application behavior or persistence qualification.
- The first sandboxed localization generation could not fetch existing inlang
  plugins and produced incomplete generated declarations. Network-enabled generation
  resolved it; no catalog, source localization or schema change was needed.

Finance, Clipper web and the packaged extension production bundles all build
successfully, including app workers and web service workers. Finance uses its
preview build configuration; the web adapter emits local artifacts only. No hosted
deployment was performed. No unit, application-native or browser behavior tests
are claimed by the evidence above.
Under the shared implementation-review gate, review this concrete slice before
running the following dependent qualification.

### Next qualification after implementation review

1. Existing Local First native session/authorization, invitation adapter/owner,
   transaction, workspace/resource and persisted account-store suites; packed exports.
2. Existing Finance native financial/permission/workspace and worker-binding suites,
   then the application-worker/browser authorization and retained offline cases.
3. Existing Clipper web/extension worker admission, proof expiry, late-port/resource
   disposal and handover suites, then production offline/extension cases. Preserve
   no-signup web startup, confirmed extension connection and private record denial.
4. Retained-store/identity rehearsal in disposable copies, full offline process
   restart with local edits and reconciliation, and multi-tab native writes. Hosted
   Vercel handover and production-data checks remain separate release qualification.

Do not weaken assertions or infer native acceptance from static checks. After this
baseline qualifies, continue the reviewed action/scope matrix and common authority
mapping under the Finance/Clipper shared-structure gate. Exact role bundles,
invitation delivery/recipient verification and E2EE remain unresolved product choices.

### Beta.9 native/browser qualification — December 12

The user authorized continuing implementation and tests until the latest Jazz
release works. A live npm registry recheck still selects beta.9. Qualification
uses this checkout's independent dependencies, disposable authorities/profiles and
synthetic retained snapshots; it does not access user stores or hosted production.

Two integration changes were required after the initial review:

- Vite development prebundling could not resolve the new `jazz-wasm/plain`
  transitive import. Extend Local First's existing worker asset resolver and
  export one `jazzWorkerAliases` function. Finance, Clipper web and extension all
  consume that same implementation instead of maintaining separate alias arrays.
  The existing browser-worker admission tests reproduce the failure and pass
  with the shared binding. No additional Jazz patch responsibility is introduced.
- The native broker now carries full and plain WASM. Extend Clipper's existing
  immutable cache version-query policy to the plain filename and verify it in
  the policy test. Offline and extension artifact tests require exactly both
  native variants and matching cached/requested assets; the previous one-binary
  invariant is obsolete. Keep full offline restart, authority loss, data recovery,
  permission and extension-manifest/CSP assertions intact.

Refresh the isolated upgrade runner to beta.9, including its retained reader.
The Clipper fixture must pack its existing EPUB dependency and target the approved
current scalar/JSON reading-position schema on the previous beta.7. Its frozen
alpha observation-set assumptions predate the November 30 owner decision allowing
Clipper's reset without conversion; do not reintroduce that retired code into the
app merely to satisfy an old fixture. Verify beta.7 records and identity survive
candidate opening, backward reading progress remains 20% rather than 80%, and the
current position persists through native reopen. Finance retains the independently
frozen historical alpha.60 producer and full financial/backup compatibility checks.
Use native generated runtime bindings, generated permissions and public schema
compile output; remove the old Clipper seeder's private catalogue API.

| Boundary | Result |
| --- | --- |
| Local First unit/model/native policies | 1,378 tests pass. |
| Packed public consumers | Public types, workers, scope/receipt cleanup and 12 archive checks pass. |
| Native IndexedDB store | 60 cross-browser cases pass. |
| Native backup/browser export | 20 cases pass. |
| Finance unit/native | 1,929 cases pass. |
| Finance historical schema/backup/restore | 200 cases pass. |
| Finance worker bindings | All 69 cases pass again after final shared alias adoption. |
| Finance application worker | 84 cross-browser cases pass, including independent restored identities and retained offline process restarts. |
| Finance permission browser | 51 cases pass; current policies are preserved, not claimed to implement future sharing. |
| Finance production PWA | 19 cases pass, including cold detail/transfer reads, public-only caches, two-tab update behavior and native worker bundles. |
| Clipper unit/native/components | 996 unit/native plus 40 component cases pass. |
| Clipper beta.7→beta.9 schema/position | All 68 cases pass again after final fixture/producer metadata changes. |
| Clipper browser workers | 31 cases pass, including fresh/expired/forged/foreign-audience/identity proof, access replacement, late resource cleanup and visible retry. |
| Clipper native handover | 6 cases pass across Chromium, Firefox and WebKit. |
| Clipper production offline | 12 cases pass in the campaign; the remaining cold-restart case passes after its obsolete one-WASM cache assertion is corrected. All 13 cases therefore pass with unchanged runtime builds. |
| Clipper packaged extension | 11 behavior cases pass; the remaining package assertion passes after requiring exact full/plain variants. All 12 cases pass with unchanged runtime builds. |
| Clipper web campaign | All 77 cases pass across 12 separately owned authority scopes, including account/annotation/book/discovery/reader and partial/offline/unanswered startup/access-loss cases. |
| Synthetic retained Finance comparison | Candidate matches alpha.67 reader across all 28 current tables, audit values and identity on a newly copied synthetic fixture. Nonempty financial records match; the fixture has no file rows, so this comparison alone claims no attachment-byte coverage. Every source snapshot file remains byte-identical. Separate backup/export suites cover file content. |
| Repository tooling | All 24 cases pass; six-context guidance, links, broker ABI/reproducibility and changed-file whitespace checks pass. |

The initial failing test outputs remain local investigation evidence; no assertions
for access denial, financial values, offline recovery or native cleanup were weakened.
The artifact count changes follow the actual native package's two WASM variants.
No live deployment, hosted Vercel session handover, E2EE feature rollout or account
sharing implementation is claimed by this upgrade qualification.

### Hosted CI follow-up (December 12)

The first PR run stopped Local First at formatting in three changed Markdown
records and failed 50 Finance restore browser cases because the isolated Vite
server allowed only the full WASM directory. Beta.9 selects its plain build for
that unconfigured browser fixture. Allow both SDK-owned directories and use the
shared alias helper in the restore, backup and handover fixtures too. The complete
Finance restore experiment now passes locally: 107 cases, including all three
browser engines and retained recovery across process restarts. Local First's full
format and lint checks pass.

The hosted Clipper web run also failed four book-reader cases (one transient
position observation and three pending note receipts). All six book-reader cases
pass locally with CI settings, both with a warm optimizer and a newly created
optimizer cache. Hosted verification remains required; those local runs do not
establish a fix for the hosted reader failures.
