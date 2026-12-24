# Shared workspaces across Delightful apps

**Created**: 2026-11-14

**Branch**: `feat/shared-workspace-initialization`

**Status**: Shared initialization/startup and production selection/leases adopted in both apps; local qualification complete. Current hosted qualification is tracked in [PR #55](https://github.com/delightful-labs/delightful-labs/pull/55).

Every Delightful app should have a workspace concept backed by reusable Local
First lifecycle behavior. Finance already exposes workspaces. Clipper will begin
with one private workspace created and selected automatically, without workspace
controls in the product UI.

## Architecture direction (2026-11-23)

The majority of workspace logic must be the same implementation in both apps.
Use Finance's existing workflow as the starting point: reuse what it already
consumes from Local First and move its remaining reusable orchestration into
Local First. Finance must consume each extraction too, so Clipper adopts the
same implementation rather than a parallel workflow with similar contracts.

App integrations should be thin bindings for schemas, storage permissions,
domain operations/resources and presentation. Hidden workspace controls in
Clipper are a presentation choice, not a reason for a separate lifecycle.
Initialization, selection, attachment replacement, invalidation and lifecycle
coordination belong in Local First. Domain resource cleanup stays app-owned,
with sequencing and settlement coordinated through the shared lifecycle.

Before implementation, inventory each Finance workspace responsibility as
already shared, to be extracted, or app-owned with a concrete domain reason.
Map Clipper's current equivalent to that inventory and identify the code to
delete. Every proposed app-specific workflow must explain why the shared
implementation cannot serve it through a small supported integration boundary.
Resolve common gaps, including offline bootstrap, in Local First for both apps.
Do not preserve Clipper's separate bootstrap merely to minimize its initial diff.

The [current implementation inventory](implementation-inventory.md) maps the
production owners on `origin/main` at `e7b8f5e7`, the shared ownership design and
the code to replace. It supersedes stale integration paths in the original
research, including the older Finance startup/selection attachment wrappers.

The [research and contract proposal](research.md) records baseline APIs, missing
contracts, ownership boundaries, risks and a proposed implementation sequence.
Remaining API details are design choices pending review. The user authorized
the seed/startup ownership extractions, canonical initializer adoption and their qualification in the current
session, as recorded in the implementation inventory. This specification alone
does not authorize publication or changes to production data.

## Foundation parity requirements (2026-12-13)

Finance and Clipper must consume the same underlying foundation implementation.
App differences must correspond to actual domain features or host capabilities.
The [completed alignment and qualification](implementation-inventory.md#foundation-alignment-implementation-2026-12-18)
records production adoption, removed duplication and native/browser evidence.
The [foundation parity review](implementation-inventory.md#foundation-parity-review-2026-12-13)
records the historical source baseline, findings and convergence sequence.
Its findings include the in-flight sharing branch; they do not claim that branch
has already merged into main or that the proposed convergence is implemented.

This amendment extends the earlier Finance-starting-point direction: preserve
qualified native behavior from either app and consolidate it into Local First.
Copying one app's orchestration into the other does not meet this requirement.

- **FP-01 — Shared ownership.** Local First owns common worker-host and Window-client
  lifecycles, identity recovery, session/workspace correlation, retained-write
  custody and native transaction capability/receipt handling. Apps supply typed
  domain actors, policy facts, native schema bindings, projections and feature
  effects. Adapters must not recreate those lifecycle workflows.
- **FP-02 — Recovery.** Both apps validate recovery input before draining active
  domain resources. Valid recovery follows the same drain, mutation and settlement
  contract. Recovery-phrase ownership and secret delivery use one shared lifecycle;
  route navigation and extension continuation remain optional host hooks.
- **FP-03 — Custody and closure.** Both apps use the same observable owner for
  retained native work and the same clean-close evidence. Domain drains are
  app-specific inputs. Closing proceeds through domain release, session close,
  account-store close and broker release. Rejection, unknown settlement or overdue
  work must preserve the responsible owner and prevent an unsupported clean result.
- **FP-04 — Scope and configuration.** Both apps use canonical session, workspace
  lease, attachment and operation identities in shared host envelopes. Configuration
  resolution is shared; app namespace/environment values remain distinct. Preserve
  existing stored account selections, registry keys and restored identities.
- **FP-05 — Persistence.** Both apps use the existing generic transaction identity
  and a common native Jazz capability/receipt contract. Do not fabricate workspace
  or membership IDs for ordinary operations. Financial validation, transfer
  recovery and content staging remain domain behavior. Native Jazz owns storage
  authority and transaction settlement.
- **FP-06 — Presentation and tooling.** Converge on one feedback/localization
  contract and one dependency version/pinning policy. Explicitly resolve the
  retained localization boundary in shared guidance before changing it. This
  specification selects no new dependency version, product wording or catalog.
- **FP-07 — Native composition.** Use supported Jazz APIs, XState actors/statecharts
  for lifecycle coordination and Svelte/DUI bindings for presentation. Extend
  existing shared owners instead of introducing another session manager, generic
  application framework or app-specific copy of a shared state machine.
- **FP-08 — Adoption and removal.** Each extraction includes both production app
  integrations and removal of their replaced orchestration in the same change,
  plus the Clipper extension integration where its host is affected. Document any
  retained structural exception with a concrete feature/native constraint for
  explicit review; historical architecture is not a feature constraint.
- **FP-09 — Native transport and build integration.** Both apps use one shared
  Jazz server/client configuration and build contract, including provider/backend
  module identity, account-proof renewal, cold offline reopening and reconnect.
  Jazz owns credential publication, renewal and connection demand; apps must not
  add separate retry/sign-in managers or assume idle clients connect eagerly.
  App schemas, deployment namespaces and existing account selections remain
  explicit inputs. Consolidate native authority/proxy fixture ownership and run
  the common behavioral suite against both production adapters, retaining
  independent-replica tests as additional evidence. Record current differences in
  the [integration follow-up](implementation-inventory.md#beta11-integration-follow-up-2026-12-18);
  this requirement does not authorize an immediate runtime refactor or data reset.

- **FP-10 — Code and test economy.** Prefer extractions that remove duplicate
  orchestration and minimize net added code. Eliminate structural drift without a
  domain feature or native host constraint. Keep common behavior tests beside the
  shared implementation; app tests qualify actual bindings and domain differences
  rather than repeat the shared owner's full lifecycle suite.

Acceptance requires one common behavioral qualification suite against both real
app adapters, alongside existing affected native/browser suites. It must cover
local first use and cold restart; invalid recovery without domain drain; valid
identity replacement through held native work; A -> B -> A scope changes and stale
reports; Window detach; rejected/unknown writes and failed release; close ordering;
and overdue closure retaining its actual owners. Separate green app suites alone
do not establish parity. Shared internals may differ from older implementations,
but the observable common contract must match in both production compositions.
Qualification must distinguish completed domain/reader cleanup from confirmed
identity restoration before reload, and exercise cold offline writes followed by
native proof renewal and authoritative acceptance after reconnect. An unanswered
authority case must demonstrate an opened connection and sent work while replies
are withheld, after actual application demand rather than an idle-client timer.

Keep domain schemas, enforced permissions, money/check/transfer rules, clipping,
reader/capture effects, extension capabilities and app copy app-owned. This work
does not enable production Clipper sharing or change its private-library policy.
No persisted namespace migration, account reset or production cutover is implied.

## Shared structure for sharing and access changes (2026-12-11)

The same-implementation requirement also applies to future collaboration. Finance
may deliver account sharing before Clipper delivers collaboration, but it must not
create a Finance-only underlying invitation/access runtime. Differences in feature
availability or native table names do not justify separate lifecycle implementations.
This amendment establishes the architecture and review gate; it does not enable
Clipper sharing, change its private-library policy or authorize schema/data migration.

| Responsibility                                                                     | Single shared owner                                                                  | Finance feature binding                                              | Clipper feature binding                                                      |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Native session/request admission and transaction mechanics                         | Local First Jazz integration using supported native APIs                             | Existing Finance backend/worker configuration                        | Existing Clipper web backend and worker/extension host configuration         |
| Workspace startup, selection, activation and drain sequencing                      | Existing Local First startup and workspace resource owners                           | Organization target/access facts and financial resource drains       | Library target/private-owner access facts and capture/reader resource drains |
| Offer issuance, explicit acceptance, invalidation, cancellation and reconciliation | Existing Local First invitation owners, extended through public contracts            | Financial account scope, fixed bundle and inviter/ownership evidence | Future library/document resource scope and its approved access evidence      |
| Native authority read/check/stage/confirm ordering and uncertain receipt ownership | Shared operation/transaction owner; native Jazz owns isolation and settlement        | App-native storage leaves and pure financial policy assessments      | App-native storage leaves and pure library/content policy assessments        |
| Access-change correlation, withdrawal of admission and scope replacement           | Same shared workspace lease/invalidation protocol                                    | Observe membership/account grants                                    | Observe private library ownership today; future membership when approved     |
| Sharing presentation behavior                                                      | Local First composition/contracts using DUI controls                                 | Finance terminology and account scope choices                        | Future Clipper terminology and content scope choices; feature absent today   |
| Persisted records and native enforced policies                                     | Consumer schemas using native Jazz patterns and shared helpers where semantics match | Organization/account/transaction/catalog/provider rules              | Library/document/annotation/assets and capture rules                         |

Before implementation, extend the responsibility inventory with the exact shared
export, both app integration points and the product reason for every retained app
behavior. SDK/session acquisition, transaction sequencing, retry/reconciliation,
secret lifetime, cancellation and access invalidation cannot be duplicated merely
because an app has its own adapter. Adapters bind data/effects/pure policy facts;
they must not conceal another read/check/write workflow or mirror shared state.
Any unavoidable structural difference requires a concrete native/product constraint
and explicit review before implementation. Language, table names, historical code
and convenience are not feature reasons to fork a common owner.

Current source anchors for that inventory:

- Finance `apps/finance/src/lib/machines/runtime/worker-identity-controls.ts`
  consumes shared startup; `worker-forms.ts` consumes `createWorkspaceResourceOwner`.
- Clipper `apps/clipper/apps/web/src/lib/machines/runtime/root-bootstrap.ts`
  consumes shared initialization/startup; `workspace-library.ts` consumes the same
  `createWorkspaceResourceOwner`. Web and extension retain their real host lifetimes.
- Clipper `backend/jazz/library-binding.ts` and `permissions.ts` in that web source
  currently validate private ownership; `ownedHighlight` still binds library scope
  to session identity. This is a future sharing-policy audit point, not permission
  to weaken it or evidence that multi-user libraries already work. Existing private
  canonical IDs must not become identity-equals-workspace assumptions in new shared APIs.
- Local First `contracts/workspace-invitation-authority.ts` and
  `machines/workspaces/invitation-authority.ts` are the current shared extension
  point, not a model to copy into either app. In SDK contracts, Jazz account IDs
  name identities; Finance financial account IDs name resources. Keep these scopes
  distinct without requiring a Finance record in a public shared contract.

### Administration source ownership

The public `createWorkspaceAdministrationMachine` export lives beside invitation
authority in `delightful-local-first/workspace/invitations/authority-workflow`;
its contracts share `authority-contracts`. It composes the existing
`createDomainTransaction` and native transaction/custody owner. Its shared domain
child stores the single selected write plan between `PREPARED` and `STAGE`.
The native verified-attribution adapter supplies the same transaction leaves to
both bindings, including authority confirmation and uncertain receipt retention.

Finance's `server/account-sharing-administration.ts` binds native reads and an
unconditional write batch. Its
`machines/accounts/account-sharing-administration-policy.ts` is an effect-free
financial policy chart for accepted ownership, last-owner protection, pending
offer invalidation and operation evidence. Those extra financial administration
commands are the product reason for the app-owned policy; they are not another
transaction lifecycle. Clipper's `tests/sharing/authority.ts` composes the same
public owner with its actual native library/document grant relationships for
fixture-only revocation/departure. Its production private-owner feature is unchanged.

The policy chart publishes its selected write plan once; the native stage leaf
applies it without another policy decision.
All remaining MVP delivery stays in the existing draft PR #65.

### Cross-app acceptance gate

1. Finance's shipping sharing path uses the shared implementation directly. No
   app-private invitation/transaction/access orchestration duplicates it.
2. Demonstrate the same public owner with a Clipper-shaped binding using library/
   document identity and scope, without financial fields or a new lifecycle chart.
   Use Clipper's actual native record relationships in an isolated qualification
   fixture; any future membership/offer policy extension is explicitly fixture-only
   until the Clipper feature/schema is approved. A notebook-only demo is supplemental.
3. Qualify identity/scope replacement, observed access loss, A → B → A late results,
   cancellation, issued writes and unknown settlement through that shared owner.
   Run affected existing Finance and Clipper web/extension worker/native checks,
   preserving Clipper no-signup startup, confirmed extension connection and private
   content denial. A disabled feature does not require shipping Clipper sharing UI.
4. Record both consumers' public imports, native bindings and the code deleted or
   retained for concrete domain reasons. Matching interfaces over separate actors,
   mocks alone or a claimed future extraction do not establish structural reuse.
5. New common fixes are made once in Local First and qualified against both app
   bindings. Native schema/policy leaves may differ for actual resource/privacy
   requirements; shared logic and protocol shape must not fork with them.

## Required behavior

- Clipper opens a usable local library without signup or workspace setup. Its
  initial workspace is automatic and persists across restarts.
- Every Clipper content record belongs to the selected workspace's content root.
  Identity and workspace selection are separate integration responsibilities.
- Existing local workspace data remains usable offline. Missing remote evidence
  must not be interpreted as proof that another workspace should be created.
- Restoration and the explicitly authenticated extension resolve the same
  workspace for an identity. Web local initialization does not count as extension
  sign-in.
- Local First owns reusable initialization, selection, scoped leases,
  invalidation and lifecycle coordination. Both Finance and Clipper consume
  shared behavior rather than maintaining duplicate workflows.
- Finance's existing workspace workflow is the extraction baseline. Both apps
  consume the resulting Local First implementation; replaced app orchestration
  is removed as each extraction is adopted.
- Apps retain domain schemas, storage authorization, operations, routes and
  domain resource drains. Finance retains its financial and membership policies.
- Workspace isolation is enforced at storage boundaries. Hidden controls do not
  substitute for authorization.
- Scope changes invalidate new work immediately and drain admitted resources
  before replacement. Late results cannot affect a different activation.

## Acceptance scenarios

1. On fresh Clipper use, a private workspace becomes locally usable without a
   workspace prompt or remote connectivity requirement.
2. After locally acknowledged writes and a complete shutdown, offline reopening
   selects the same workspace and reads its available local content.
3. Restoring an existing identity with an incomplete local replica does not
   create a replacement workspace merely because local queries are empty.
4. Concurrent startup converges on the same intended initial workspace without
   conflicting bootstrap records or duplicate roots.
5. Account replacement or observed access loss invalidates the old lease;
   outstanding operations retain their original settlement and cleanup ownership.
6. Web and extension capture bind to the same resolved workspace, while the
   extension preserves its explicit sign-in requirement.
7. Finance preserves its exposed workspace selection and financial policies when
   adopting shared contract changes.
8. Backend checks reject unauthorized workspace access and cross-workspace child
   references, independently of UI state.
9. A responsibility inventory identifies the shared implementation used by both
   apps, the replaced code removed, and a domain reason for each remaining
   app-specific workspace behavior. Matching interfaces alone do not satisfy
   convergence while duplicate lifecycle implementations remain.

## Qualification and compatibility

The [production selection integration design](selection-integration.md) records
the identity/access/resource boundary required by Finance's active worker before
both apps can consume the same selection and drain implementation.

- Independent Clipper browser replicas qualify concurrent initialization, partial
  offline/unanswered replicas and later native permission rejection. Finance's
  independent native SDK replicas qualify concurrent bootstrap, preservation of
  later edits and refusal of an occupied canonical root. Full offline restart,
  restoration and selected-resource drain evidence are in the implementation
  inventory; final browser results and new-head hosted results remain separately tracked.
- Production workspace selection/access leases use the same Local First resource
  owner in both apps. The inventory records the removed orchestration and domain
  reasons for remaining app bindings.
- Storage compatibility requires no schema change or data reset. Finance retains
  stable graph IDs; Clipper retains its existing private identity-ID root,
  bootstrap version and child references. Development data is preserved.
- Cross-app workspace linking is outside initial adoption and remains a separate
  future feature. Shared lifecycle does not imply a common database or membership.

## Scope boundaries and related plans

Clipper workspace management UI, sharing, invitations and cross-app workspace
linking are not required for initial adoption. No new universal schema framework
or second backend is proposed. Runtime qualification follows implementation
review and must include native persistence and authorization, not only fakes.

- [Clipper application plan](../../apps/clipper/specs/001-jazz-clipper/plan.md)
- [Local First foundation](../../packages/local-first/specs/001-local-first-foundation/spec.md)
- [Local First current plan](../../packages/local-first/specs/003-verified-backup/plan.md)
- [Finance worker reuse and extraction](../../apps/finance/specs/013-local-first-startup/worker-foundation-reuse.md)

This cross-project feature has its own spec directory. Existing root and local
feature selectors continue to identify their current work; this documentation
change does not repoint or overwrite those selectors.
