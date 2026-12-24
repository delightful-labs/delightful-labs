# Feature Specification: Multiple workspaces

**Feature Branch**: `feature/multiple-workspaces`
**Created**: 2026-10-20
**Status**: Create-and-switch is complete. The account-sharing MVP is implemented on PR #65; its last qualified implementation uses the earlier copy-on-sharing classification model. The December 15 shared-definition amendment below supersedes that target design and is not implemented. Sharing uses native Jazz authorization, fixed role bundles and owner-initiated account offers.
**Input**: Start a spec for working with multiple workspaces, review existing specs and Jazz code, and identify the decisions needed.

## Review summary

The first release creates and switches between equivalent owned workspaces. One workspace is created automatically for a new user; it has no permanent special status. Names may repeat. Starter categories come from one maintainable definition; no accounts or transactions are seeded. Switching immediately discards unfinished transaction input without confirmation or draft retention.

Design this foundation for future shared accounts: scoped capabilities, additive role bundles and individual grants, narrow related-data visibility, full account history, and explicit invitation acceptance. Sharing includes transaction entry/editing, including other authors’ entries; deletion, catalog management, invitations, sharing delegation, and revocation are separately controlled. Do not offer a read-only sharing tier.

Future workspaces support multiple owners, accepted ownership offers, last-owner protection, unilateral owner removal with confirmation, voluntary departure, and reversible archive. Pending invitations lose validity when the inviter loses required authority; accepted access survives the inviter’s departure. Sharing and permission changes require server-confirmed online administration. These workflows are outside the first release; their constraints inform its design.

### Current scope and future decisions

- **D3 approved**: The URL identifies the active workspace independently per tab. Reloads, bookmarks, direct links, and browser history retain that workspace context. Canonical URLs use native page paths with `?workspace=<uuid>` (for example `/expenses?workspace=<uuid>`). `/settings/workspace` is the chooser/create page; unscoped entry automatically selects an accessible workspace, preferring the profile’s initial workspace and otherwise using a stable workspace-ID order. The chooser remains available for switching and creation.
- **Sharing implementation**: Enforce the approved action/scope matrix, fixed bundles, owner-controlled offers/revocation, invitation lifecycle, account catalogs and accepted ownership/removal/rejoining rules. The initial product decision inventory below is resolved. Editable roles, individual capability grants, delegation and archive/restore remain later increments under the current delivery scope.
- **Before future sharing/ownership work**: Verify Jazz-enforced effective-capability and ownership invariants and align the constitution, MVP requirements, and schema with the approved future model. Existing role policies are not an implemented capability-administration system.

The requirements and approved future decisions below remain the product reference. [plan.md](plan.md) describes the completed architecture, [research.md](research.md) preserves useful SDK findings, and [quickstart.md](quickstart.md) describes validation. Deferred orchestration work remains in [008 tasks](../008-actor-orchestration/tasks.md).

## Current sharing delivery scope (2026-12-11)

This amendment adopts native Jazz policies/transactions and narrows the first
sharing release. It does not reopen completed create-and-switch work or claim
that current storage policies satisfy the target sharing rules.

- The first sharing release supports owner-initiated selected-account invitations,
  explicit recipient acceptance, collaboration, owner-controlled access revocation
  and voluntary departure. Existing collaborators can accept access to another
  account without replacing their membership or losing existing grants.
- Use fixed, application-defined role bundles with explicit account scope. The
  initial collaborator bundle includes viewing, adding, editing and deleting
  transactions in granted accounts, including transactions entered by others
  (D34), plus creating categories/tags for the authorized shared-account entry
  catalog (D36), and renaming/deleting existing account-catalog categories/tags
  (D38). The full account catalog is available (D39). Account-settings access is
  off by default and requires an explicit owner opt-in (D37); access administration
  remains owner-controlled.
  Editable role definitions, arbitrary individual capability grants, collaborator
  invitations and sharing delegation are later increments. D14, D22–24, D27–28
  and D32 retain their eventual product semantics; their advanced administration
  is not a prerequisite for the initial sharing release.
- Broader Share workspace controls and workspace archive/restore remain later
  increments. Accepted multiple ownership, last-owner protection and removal
  without creator re-entry remain policy/migration requirements before sharing
  is enabled; this scope amendment does not weaken those guarantees.
- Keep FR-033/D25: authority loss permanently invalidates affected pending offers.
  Checking only current authority at acceptance is insufficient after authority
  was lost and restored. Already accepted access stays independent of the inviter.
- Jazz beta.9 is the coordinated SDK baseline, locally qualified across Finance,
  Local First, Clipper web and extension. The [upgrade record](../../../../specs/005-jazz-beta-upgrade/spec.md#beta9-nativebrowser-qualification--december-12)
  owns the evidence and hosted release boundary. SDK qualification does not prove
  future invitation/privacy/ownership workflows; those still require their own
  shared implementation and native acceptance evidence.
- The first sharing release keeps the current encryption model (D35), with native
  access policies controlling sharing and the backend able to read financial
  records. E2EE is a separately scoped future decision. Provider-credential
  encryption and passkey protection remain unchanged.

The [cross-app structure and acceptance gate](../../../../specs/003-shared-workspaces/spec.md#shared-structure-for-sharing-and-access-changes-2026-12-11)
is mandatory for this feature. “Reusable” means one implementation exercised by
Finance and a Clipper-shaped native binding, not a Finance implementation behind
generic interfaces or a promise to extract it later. Clipper collaboration UI is
not added to this release.

### Initial sharing product decision inventory (2026-12-12)

This is the complete known product-choice inventory for the current first-release
scope, separate from engineering choices and already approved ownership/lifecycle
requirements. All nine definite decision areas are resolved below. The owner
confirmed there is no read-only access, so the conditional legacy read-only
migration decision is not applicable (D43). Future editable roles, delegation and workspace
archive/restore are outside this inventory.

| Area                                   | Status                                                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Collaborator transaction deletion      | Resolved: allowed (D34).                                                                                                        |
| Initial release encryption             | Resolved: keep current model (D35).                                                                                             |
| Collaborator category/tag creation     | Resolved: allowed in the authorized entry catalog (D36).                                                                        |
| Collaborator account-settings changes  | Resolved: off by default; explicit owner opt-in through a predefined bundle variant (D37).                                      |
| Management of existing categories/tags | Resolved: collaborators may rename/delete account-catalog entries (D38).                                                        |
| Entry catalog availability             | Resolved: all categories/tags in the shared account catalog, not unrelated workspace catalogs (D39).                            |
| Invitation delivery                    | Resolved: copy a link and share it externally; no in-app messaging/email delivery requirement (D40).                            |
| Recipient binding                      | Resolved: the simplest signed-in bearer-link flow; first signed-in holder explicitly accepting wins the single-use offer (D41). |
| Invitation expiry                      | Resolved: seven days from authority-confirmed issuance, unless consumed or invalidated earlier (D42).                           |
| Legacy viewer/read-only assignments    | Not applicable: owner confirms no read-only access exists; no read-only sharing tier (D43).                                     |

Explicit acceptance, owner-only invitation/revocation, single consumption per
offer, permanent pending-offer invalidation after authority loss, independent
accepted access, multiple accepted owners and last-owner protection are already
requirements. Their technical enforcement does not reopen product decisions.
If implementation reveals a new product tradeoff, identify it explicitly as a
change to this inventory rather than silently extending the decision count.

### Native Jazz implementation requirements

- Consumer-owned native tables and declarative Jazz policies are the authorization
  boundary. Capabilities describe permitted actions, not a required standalone
  evaluator, universal schema, materialized permission cache or policy service.
  Roles may be stored as native values and checked by policy helpers when they
  implement the reviewed capability matrix. Future combinations must remain
  possible without requiring a dynamic role-management platform in the first release.
- Prefer native permission advice (`canRead`, `canInsert`, `canUpdate`, `canDelete`)
  through the existing worker/integration boundary where appropriate for UI actions.
  Advice can be unavailable and is not an authority guarantee. Do not add network
  preflight to ordinary offline financial work or assume advice can admit an
  invitation recipient who cannot yet read the target. Privileged server operations
  must explicitly validate their own policy; attributed backend access bypasses
  client permissions.
- Use private invitation records and authenticated backend redemption following
  Jazz's native recipe. One serializable transaction rechecks current offer and
  authority, membership/grants and operation evidence, stages the selected changes
  and consumes the offer. Server acceptance, not local staging, establishes success.
  Last-owner and competing access changes use native serializable invariants too.
  No custom lock, transaction service or automatic replay is required by this spec.
- Reuse Local First's invitation and workspace owners for interaction, scope,
  cancellation and settlement. Extend their supported boundaries for scoped offers
  and existing-member grants. Finance owns schemas, financial policies, catalogs,
  provider secrets and routes. Shared implementation does not imply shared app data.
- Connected queries follow Jazz permission propagation. Disconnected devices can
  retain cached rows and queue ordinary edits; unauthorized writes may be rejected
  and reverted on reconnect. Do not promise instant offline revocation or removal
  of previously copied data. Preserve unknown outcomes for interrupted administration.

[Research](research.md#latest-published-jazz-follow-up) records package/API evidence;
[plan](plan.md#account-sharing-plan-native-jazz) records the implementation sequence.

## User Scenarios & Testing

### User Story 1 - Switch between separate finances (Priority: P1)

A user with access to multiple workspaces can select the intended workspace and work with its finances without changing login identity or mixing records.

**Why this priority**: Selection and isolation are prerequisites for every additional workspace.
**Independent Test**: Use two accessible workspaces with distinct accounts and transactions; switch between them while viewing, editing, and offline.

**Acceptance Scenarios**:

1. **Given** two accessible workspaces, **When** the user selects either, **Then** its name, accounts, categories, tags, transactions, and available actions correspond to that workspace alone.
2. **Given** unfinished transaction input or a bank operation in workspace A, **When** the user switches to B, **Then** unfinished transaction input is discarded immediately without confirmation and is never submitted to B, no further provider requests start for A, and transient unlocked credentials are released. Already-issued writes retain their original target and are not described as undone.
3. **Given** locally available workspace data, **When** the device is offline, **Then** selection, reads, and authorized local finance entry do not require remote confirmation.
4. **Given** loading, failed queries, or observed access loss, **When** selection is evaluated, **Then** the app distinguishes those outcomes from a confirmed empty workspace and prevents actions based on superseded observed access. Locally known membership and grants may permit ordinary work without remote freshness; see [013 local-first requirements](../013-local-first-startup/spec.md), FR-001–006.

### User Story 2 - Create a separate workspace (Priority: P2)

A user creates another named workspace for finances they want to keep separate from their existing workspace.

**Why this priority**: Multiple-workspace selection already exists; creation makes it usable without fixtures or developer intervention.
**Independent Test**: Create a workspace, add an account and transaction, and verify the original workspace is unchanged.

**Acceptance Scenarios**:

1. **Given** a signed-in user, **When** they create a valid workspace, **Then** it has its own identity, an owner membership, and required starter categories; the login profile is reused.
2. **Given** creation is interrupted or retried, **When** the user resumes the same attempt, **Then** it does not create duplicate workspaces or duplicate starter records.
3. **Given** creation fails or is rejected, **When** feedback appears, **Then** it distinguishes locally saved work from confirmed remote acceptance and preserves access to existing workspaces.

### User Story 3 - Share a financial account (Next sharing release; not implemented)

A workspace owner offers another login identity selected-account access using a fixed role bundle. The recipient explicitly accepts before gaining access.

**Why this priority**: Sharing is distinct from owning several workspaces and adds membership, identity-discovery, and ownership policy decisions.
**Independent Test**: Admit another identity, exercise approved sharing capabilities and selected-account permissions, then remove access and observe the result on another device.

**Acceptance Scenarios**:

1. **Given** admission is supported, **When** a recipient accepts access, **Then** the workspace appears under the recipient's existing login identity without importing its finances into another workspace.
2. **Given** a collaborator with selected accounts, **When** they open the workspace, **Then** their actions and readable finance records obey their role, account grants, and the selected-account privacy boundary in FR-015–018; selected mode with no grants provides no account access.
3. **Given** membership removal or a role reduction is observed, **When** old actions are attempted, **Then** newly unauthorized work is blocked and issued writes receive their actual outcomes. The app does not promise erasure of previously downloaded data from offline devices.
4. **Given** another user's bank connection, **When** workspace access is granted, **Then** no usable provider credential or decryption key is shared.

5. **Given** Checking is shared but Savings is not, **When** the recipient queries finance data, **Then** they can read Checking and its transactions, used categories/tags, and relevant attribution, but cannot read Savings, its transactions, unused catalog entries, or workspace-wide totals.
6. **Given** a summary includes shared and unshared accounts, **When** the recipient views totals, **Then** totals use only accounts they can access and disclose no hidden-account values or counts.

7. **Given** a collaborator already has Checking, **When** they accept an owner’s offer for Savings, **Then** Savings is added atomically without replacing membership or removing Checking access.
8. **Given** an inviter loses and later regains required authority before acceptance, **When** the old offer is redeemed, **Then** it remains invalid; previously accepted collaborator access remains independent.
9. **Given** concurrent acceptance or owner-removal requests, **When** they settle, **Then** native authority confirmation preserves a single consumption per offer and at least one accepted owner; lost responses remain unknown until authenticated reconciliation.
10. **Given** the first sharing release, **When** a collaborator attempts invitation, delegation or another person’s access removal through a direct request, **Then** it is denied regardless of UI visibility.

### Edge Cases

- Identical workspace names must not collapse separate identities; the selector needs enough context to distinguish them.
- A selected workspace disappears, membership is missing, or loading fails. A transient empty result must not create a replacement workspace or silently redirect an edit.
- Two devices create or initialize concurrently; retries and seeded categories must not duplicate an attempt.
- Several owned workspaces exist; bootstrap and account merge must not choose one arbitrarily or create another starter workspace on each launch.
- A direct transaction link belongs to another workspace or to one the user cannot access.
- Two tabs select different workspaces; selection and in-flight operations must not unexpectedly retarget one another.
- The last owner attempts to leave, is removed, or is demoted; conflicting ownership changes occur on separate devices.
- Access is removed while a device is offline. Cached visibility is not proof of current server authorization.
- A member profile link is missing; missing attribution must not grant access or break finance views.

## Requirements

### Functional Requirements

FR-015–025 and FR-029–040 describe target sharing, capability, ownership and lifecycle requirements. The current sharing delivery scope above distinguishes the first sharing increment from later administration. None is implemented merely by the completed create-and-switch release.

- **FR-001**: A workspace MUST remain the organization tenancy boundary. Selecting a workspace MUST NOT switch login identity, merge data, or move records.
- **FR-002**: Users MUST be able to select among their accessible workspaces using the existing Current workspace control. The selected workspace MUST be identifiable throughout scoped finance workflows.
- **FR-003**: Workspace-bound reads, writes, account filters, account ordering, pagination, forms, bank metadata, and pending synchronization presentation MUST remain associated with the correct identity and workspace. Selection MUST reset account filters and pagination; account ordering MUST retain its existing per-identity/per-workspace behavior.
- **FR-004**: Scope changes MUST prevent new work from stale workflows and clear transient credentials. Late results MUST NOT alter the replacement workspace. Issued writes MUST retain their original target and settle with truthful feedback.
- **FR-005**: Existing locally available finance workflows MUST remain usable offline. Locally saved changes MUST NOT be presented as server-approved membership or ownership changes.
- **FR-006**: Loading, unavailable data, access denial, query failure, and an accessible workspace with no accounts MUST have distinct outcomes. Missing query results alone MUST NOT establish revocation or authorize replacement creation.
- **FR-007**: Membership and account-scope authorization MUST apply independently of which workspace is selected, with sharing capabilities and privacy governed by FR-015–019. No read-only sharing tier is offered; D43 confirms no existing read-only access requires migration. UI visibility alone MUST NOT enforce authorization.
- **FR-008**: Workspace access MUST NOT grant another user's bank credential access. Selecting or creating a workspace MUST NOT trigger provider transaction fetching.
- **FR-009**: Profiles MUST remain login-identity data reused across workspaces. If sharing ships, admitted memberships MUST link the corresponding profile for authorized attribution.
- **FR-010**: Creation MUST validate a trimmed nonblank name and create a complete owner-accessible workspace with starter categories, without copying existing finances or replacing the login profile. Retrying one creation attempt MUST preserve its identity.
- **FR-011**: Account connection/merge MUST retain the explicit selection requirement when multiple eligible workspaces exist; ordinary workspace selection MUST never perform an import.
- **FR-012**: The first release MUST support creating and switching owned workspaces. Sharing is required for full functionality and MUST inform the initial design: tenancy, membership-based authorization, role/account scope, and shared identity profiles MUST support adding other members without replacing the workspace or migrating its finances into a different tenancy model. Admission and membership-management UI are deferred.
- **FR-013**: Workspaces MUST be equivalent in product behavior. The app MUST automatically create one initial workspace for a new user, but that workspace MUST NOT have permanent special status. Users MAY own multiple workspaces, and every workspace MUST support future sharing under the same membership and authorization model. Personal/business labels MUST NOT determine access or sharing eligibility. Startup and account merge MUST NOT rely on an implicit unique personal home.
- **FR-014**: The active workspace MUST be identified by the URL’s `workspace` query parameter using its stable UUID. Reloading, bookmarking, opening a direct link, and browser back/forward navigation MUST retain the intended workspace context. Separate tabs MUST be able to use different workspaces without changing one another. Route identity MUST NOT grant access or silently retarget unavailable-workspace links to a different ledger. Workspace selection MUST navigate to the corresponding native page with the workspace query parameter and run existing scope-change cleanup. The drawer and workspace-settings selectors MUST share the same switching command and preserve the current page, including workspace settings and identity pages; transaction detail/new-entry pages return to their corresponding list to discard unfinished input. After sign-in, workspace-less overview/list/settings entry MUST automatically select an accessible workspace. Prefer the profile’s initial workspace when it is in the accessible catalog; otherwise choose the first accessible workspace by stable workspace-ID order. An unscoped `/settings/workspace` visit MUST also acquire this scope once the catalog is available. An empty catalog MUST retain creation/restoration controls and resolve automatically when an accessible workspace arrives. An explicitly scoped unavailable link MUST NOT silently change ledgers. Legacy transaction details resolve their readable owning workspace. No synchronized global selection is used.

- **FR-015**: Selected-account access MUST expose only granted financial accounts, their transactions, and supporting information needed to understand those transactions: categories/tags actually used on readable transactions, relevant author attribution, and related attachments when attachment support ships. Workspace membership alone MUST NOT expose unrelated category/tag catalogs, unrelated profiles, the full membership list, bank connection metadata, or other workspace-level business records. Provide only minimal workspace identity needed to identify the shared context.
- **FR-016**: Summaries, balances, counts, and totals for a selected-account recipient MUST be derived only from their accessible accounts and readable records. Hidden-account information MUST NOT be disclosed through aggregates, related records, search, or direct record queries. This boundary MUST be enforced by data authorization, not only by hiding UI.
- **FR-017**: Selected-account recipients MUST be able to use all categories/tags in the authorized catalog of each granted account (D39), create new entries there (D36), and rename/delete existing entries there (D38). Sharing MUST NOT expose unrelated workspace catalogs. Catalog scope and management MUST be enforced natively and MUST NOT confer account-settings or access-administration permissions.
- **FR-018**: User-facing language MUST distinguish **Share account** (selected-account access) from **Share workspace** (broader workspace access). Internally, selected-account access remains workspace membership plus explicit account grants; it MUST NOT copy the account into a separate tenant or grant ownership/admin powers. Sharing remains deferred from the first release, but its initial tenancy/authorization design MUST accommodate this privacy boundary.

- **FR-019**: Account sharing MUST grant the ability to view and add/edit transactions in the granted account; the sharing workflow MUST NOT offer a read-only access level. Category/tag creation and management remain separately controlled capabilities. This requirement does not by itself grant account-settings changes, transaction deletion, broader workspace administration, or catalog-management rights.

- **FR-020**: Authorization MUST express permitted actions within explicit workspace/account scope and enforce them through native Jazz policies over app-owned memberships and grants. Roles represent named combinations of actions. The first sharing release uses fixed application-defined bundles; native role predicates are permitted when they implement the approved matrix. Editable bundles and arbitrary individual capability grants are deferred, not prerequisites. Later individual grants MUST require active membership and remain within their granted scope. A separate generic capability evaluator or policy service MUST NOT be required.
- **FR-021**: Application eligibility and enforced data permissions MUST agree on the approved action/scope matrix. Prefer native Jazz permission advice where appropriate without treating it as remote authorization or blocking ordinary local-first work on freshness. Server-only administration MUST validate its own authorized policy because attributed backend access bypasses client permissions. Selected-account privacy remains mandatory. Later role/individual grants combine under FR-037; no parallel permission engine is implied.

- **FR-022**: Shared access MUST use an owner-issued, single-use invitation link requiring explicit acceptance under the recipient’s login identity, including a native local-first/recovery-phrase account; AT Protocol sign-in is optional. The server MUST verify native account possession and current domain authority. Owners copy the link for external sharing (D40). The invitation is not bound to a preselected recipient; the first signed-in holder who explicitly accepts receives exactly its stored account scope/bundle (D41). It expires seven days after authority-confirmed issuance (D42), or earlier on consumption, revocation or required inviter-authority loss. The secret remains transient URL-fragment/request material, never a replicated business field or a path/query/log value. Pending offers grant no finance access.

- **FR-023**: A workspace MUST support multiple owners. An ownership change MUST NOT leave an existing workspace without an owner, including when owners concurrently leave, remove one another, or change ownership assignments. The last owner MUST NOT leave, be removed, or be demoted without another owner remaining. Ownership MUST govern ultimate workspace control and authority to grant powerful capabilities; an owner MAY remove another owner without the affected owner’s approval, provided at least one owner remains. The action MUST require clear confirmation explaining the loss of ownership/access. An existing owner MUST offer ownership, and the recipient MUST explicitly accept under their login identity before owner capabilities take effect. An unaccepted ownership offer MUST NOT count toward last-owner protection. Exact protected capabilities remain to be defined consistently with the capability model.

- **FR-024**: Collaborators MUST be able to leave a workspace voluntarily without another person’s approval. Leaving MUST end their workspace membership and effective access, including individual capability/account grants, without deleting existing finance records or attribution. The last owner MUST first establish another accepted owner before leaving. Access loss and offline-device limitations follow the existing revocation requirements; departure MUST NOT promise erasure of previously downloaded data.

- **FR-025**: An owner MUST eventually be able to archive a workspace instead of permanently deleting it. Archiving MUST retain existing finance records for authorized viewing, prevent new financial activity, and allow an owner to restore the workspace. Archiving MUST NOT bypass membership, capability, or selected-account privacy boundaries. Archive/restore implementation is deferred until after the initial create-and-switch release. Treatment of in-flight writes, queued offline changes, invitations, and non-financial administration while archived requires a lifecycle design before implementation.

- **FR-026**: Switching workspaces MUST immediately discard unfinished transaction input without a confirmation prompt. The app MUST NOT retain or restore transaction drafts per workspace, block switching for unsaved transaction input, or persist that input as a draft transaction. Already-submitted writes retain their original scope and settlement behavior under FR-004. Draft transactions are outside this feature and require a future product decision.

- **FR-027**: Every new workspace MUST receive the centrally maintained starter-category set and no financial accounts or transactions. Starter-category definitions MUST have one authoritative maintenance location shared by initial bootstrap and explicit workspace creation, with labels localized through the existing localization system. The current optional starter labels are provisional, not approved final wording. Changing starter defaults MUST affect future workspace creation without renaming, deleting, or reseeding optional categories in existing workspaces. Required system categories MUST be created during workspace creation, preserving idempotent creation/retry behavior independently of optional starter defaults. Workspace integrity MUST NOT check or automatically repair categories in existing workspaces.

- **FR-028**: Workspace names MUST NOT be unique. Creating, renaming, or accepting access to a workspace MUST allow a name already present in the user’s workspace list. Separate workspace identities MUST remain distinct regardless of matching names. Selection controls MUST provide enough additional context to distinguish same-named workspaces without exposing information outside the user’s access scope; duplicate names are disambiguated with workspace IDs.

- **FR-029**: Sharing a financial account MUST include its full existing transaction history and future transactions while the recipient’s access remains active. The sharing workflow MUST NOT impose a sharing-start-date cutoff. Supporting categories/tags, attribution, and attachments when supported remain limited to readable transactions under FR-015. Full history for a granted account MUST NOT expose any ungranted account.

- **FR-030**: Transaction-editing capability MUST permit editing readable transactions within the granted account regardless of who originally entered them, while preserving original author attribution. Editing MUST remain subject to current membership, account scope, validation, and workspace lifecycle restrictions. This capability MUST NOT implicitly include transaction deletion or access to another account.

- **FR-031**: Deleting transactions MUST require a distinct, explicitly scoped permission. Adding/editing alone MUST NOT permit deletion. A fixed bundle MAY include delete permission only when explicitly identified in the approved access matrix. Arbitrary individual delete grants are deferred with individual-capability administration. All deletion remains subject to active membership, account scope and workspace lifecycle restrictions.

- **FR-032**: In the first sharing release, only workspace owners may issue financial-account invitations; collaborators receive no onward-sharing or delegation authority. Later collaborator invitations MUST require a separate scoped sharing permission, MUST NOT exceed the inviter’s effective authorized scope/capabilities, and MUST require recipient acceptance. Granting onward-sharing authority to a recipient MUST require separate scoped delegation authority; sharing authority alone MUST NOT confer it or ownership. Advanced grant/delegation rules require a later reviewed design.

- **FR-033**: An unaccepted invitation MUST be invalidated if its inviter loses membership, account scope, invitation authority, or any grant/delegation authority required for the offered access. Acceptance MUST revalidate current authority and MUST NOT grant access from an invalidated invitation. The recipient MUST obtain a new invitation from a currently authorized person; later restoration of the original inviter’s access MUST NOT revive the invalidated invitation. This requirement does not determine revocation of already accepted grants.

- **FR-034**: Once an invitation is validly accepted, the recipient’s membership and scoped grants MUST remain independent of the inviter’s continued membership or authority. The inviter leaving or losing access MUST NOT automatically revoke the recipient’s accepted access. Recipient access remains subject to explicit authorized revocation, their own departure, and applicable workspace lifecycle restrictions. Invitation provenance MUST NOT become a continuing authorization dependency.

- **FR-035**: In the first sharing release, workspace owners control account-access revocation; collaborators may leave voluntarily but cannot remove another person’s access. Revocation MUST preserve unrelated account grants and MUST NOT implicitly remove ownership or grant broader administration. Later delegated revocation requires a separate explicitly scoped permission independent of invitation/delegation authority. Owner removal remains governed by FR-023.

- **FR-036**: Sharing and permission changes MUST require an internet connection and server acceptance before the app reports completion or grants new effective access. This is an administration guarantee, not a claim that Jazz hides optimistic staging automatically: implementations MUST withhold admitted application access until confirmation and reconcile refusal/unknown settlement. This includes invitations/acceptance, ownership offers/acceptance/removal, membership departure/removal, and role or individual-capability changes. The initial sharing design MUST NOT offer offline queuing of these requests. Pending or failed requests MUST NOT be described as completed; loss of connectivity during a request requires truthful pending/unknown outcome handling and reconciliation rather than blind replay. Ordinary authorized finance entry MUST remain local-first. Initial owner membership created atomically with a new owned workspace remains part of workspace creation, not the deferred sharing workflow.

- **FR-037**: When additional role assignments or individual grants are introduced, their permissions MUST combine additively within authorized scopes. Explicit per-user denial overrides are excluded. Removing one source MUST NOT remove permission still supplied by another. The first sharing release need not implement arbitrary individual grants, editable bundles or multi-role administration to satisfy this future extension requirement. Active membership, account scope, ownership and lifecycle restrictions remain mandatory constraints.

- **FR-038**: Invitation acceptance MUST use authenticated backend admission and one native serializable transaction for the coherent authority read, authorization checks, membership/scoped-grant changes, offer consumption and non-secret operation evidence. An existing workspace membership alone MUST NOT short-circuit a new account offer. Unknown outcomes require authenticated reconciliation without blind replay; private codes/digests and privileged resources MUST NOT enter public projections.
- **FR-039**: Ownership/access administration MUST enforce concurrency-sensitive invariants through supported Jazz serializable transactions and verified authority acceptance. Last-owner checks, stale-offer rejection and authority changes MUST be qualified with independent clients. Stable IDs, local permission advice and optimistic writes alone are insufficient; no custom lock or transaction protocol is mandated.
- **FR-040**: Local First MUST provide the reusable invitation/access-change operation lifecycle and existing workspace lease invalidation through supported app bindings. Consumer apps MUST retain their native schemas, policy definitions and domain resource cleanup. Common sequencing/protocols MUST remain one implementation under the cross-app structure gate; app adapters MUST NOT contain duplicate lifecycle orchestration. E2EE, if separately selected, MUST first use native Jazz membership/key APIs with privacy-appropriate spaces; sharing MUST NOT distribute provider credentials or their keys.

### Key Entities

- **Workspace / Organization**: Independent finance boundary, with identity, name, kind, default currency, and ownership information.
- **Organization membership**: Association of a login identity and workspace, with role, account access mode, and profile reference.
- **Account grant**: Explicit account read/write access for a workspace member; never a substitute for membership.
- **Capability**: A specific authorized action with a workspace or financial-account scope.
- **Role**: A named action bundle, fixed in the first sharing release and mapped to native Jazz policies. Editable live bundles are a later increment.
- **Individual capability grant** (deferred): A later explicitly scoped action grant independent of the role bundle, requiring active workspace membership. Account scope grants remain part of the first release.
- **Workspace selection**: The current navigation scope, separate from login identity, membership, and persisted finance data.
- **Invitation** (future sharing): An offer of scoped capabilities requiring explicit recipient acceptance before access is granted; recipient verification and lifecycle details remain undecided.

## Success Criteria

### Measurable Outcomes

- **SC-001**: In all two-workspace acceptance scenarios, selection produces zero records or write targets from the other workspace.
- **SC-002**: Offline switching and finance entry complete before reconnection in every scenario where the necessary data is already locally available.
- **SC-003**: Scope changes during editing, bank operations, and pending writes produce zero retargeted submissions, additional provider requests from cancelled work, or false rollback claims.
- **SC-004**: Every completed creation has exactly one owner membership and one set of starter categories; repeating an interrupted attempt creates no duplicate workspace.
- **SC-005**: If sharing ships, every role/account-scope combination follows the approved access matrix, including zero account access for selected mode without grants.
- **SC-006**: A user with two accessible workspaces can select either with one selection in the existing selector, without logging out or reconnecting an account.

- **SC-007**: In selected-account sharing scenarios, unrelated account records, unused categories/tags, membership lists, bank connection metadata, and hidden-account aggregate values have zero unauthorized disclosures, including through direct data queries.

## Assumptions

- Explicitly approved decisions are recorded below. Remaining defaults and open design details are proposals, not approvals inferred from existing schema capabilities.
- Retain USD entry and current currency rules. Workspace-specific currencies and conversion are excluded unless separately requested.
- Aggregate reporting across workspaces, moving/copying accounts or transactions, workspace deletion, and encrypted bank credential sharing are outside the completed create-and-switch release.
- Keep existing UI presentation; no new visual direction is proposed.
- The create-and-switch release is implemented and has reviewed test coverage. Future features still require their own design, implementation review, and verification.
- [Research](research.md) records SDK evidence and its limits. This specification retains the approved product decisions; remaining sharing details must be resolved before implementing sharing.

## Decisions and compatibility

- **D2 approved**: Workspaces are equivalent, including the automatically created starting workspace. Current storage retains personal/business values for compatibility; they do not determine tenancy, selection or sharing rules.
- This decision supersedes the unique-personal-home assumption for this feature. Bootstrap now follows equivalent-workspace initialization. Future account-merge work must align the personal-only scope in `003-account-data-merge` with explicit eligibility/selection. It does not authorize importing shared or other members’ records; merge eligibility remains a separate policy decision.

- **D11 approved — Selected-account privacy**: Share the account and transaction-related supporting information, plus minimal workspace identity. Exclude unrelated finance/catalog data, full membership lists, bank connection details, and aggregates over hidden accounts. An explicitly authorized entry catalog remains to be designed for writers. This narrows existing workspace-wide category/tag, profile, and other member-readable policies; it is a target requirement, not a claim that current permissions already enforce it. Before implementation, align affected requirements/policies in `001-finance-mvp` and relevant authorization plans. The constitution's existing membership/role/account-grant rules remain in force.

- **D12 approved in principle — Catalog capabilities**: Different access levels control whether a recipient can enter transactions using the authorized account catalog, create categories/tags, or manage that available catalog. D13 removes read-only sharing from this product model. These capabilities need not each become a new named role. The initial bundle and account catalog scope were subsequently resolved in D36–39; these remain distinct permissions in native policy.

- **D13 approved — No read-only sharing**: Viewing and transaction entry/editing form the baseline account-sharing access level. Do not offer a view-only tier. Existing viewer roles and read-only account grants appear in the constitution and MVP requirements; align those artifacts before implementation rather than treating this future product decision as an implementation amendment. D43 subsequently confirms there is no read-only access to migrate; no conditional legacy migration decision remains. Read-only states caused by unavailable data or denied access remain distinct from a shareable permission tier.

- **D14 approved — Capabilities and role bundles**: Define authorization around scoped capabilities. Map capabilities to roles as named combinations later; allow new combinations and individual user grants. Existing owner/admin/member/viewer checks are current implementation facts, not the target extensibility model. Before implementation, align constitution/MVP role-based requirements and plan how the installed Jazz policy language enforces effective capabilities. Capability administration UI is not added to the first-release scope by this decision.

- **D3 approved — URL-based workspace persistence**: Native SvelteKit routes carry `?workspace=<uuid>`. Each tab follows its own URL. Stable IDs survive renaming; knowing an ID does not grant access. Unscoped finance entry selects an accessible workspace automatically, preferring the profile’s initial workspace with a stable workspace-ID fallback; unscoped transaction details resolve their readable owning workspace. No remembered device default or path-prefix rewriting is used.
- **D4 approved in part — Invitation with acceptance**: Grant shared-account access through an invitation accepted under the recipient’s login identity, rather than immediate direct addition. No email requirement, bearer-link scheme, existing-account-only restriction, or recipient-verification mechanism is implied.

- **D5 approved in part — Multiple owners**: Several people may share ultimate workspace control. Prevent removal, departure, or demotion of the last owner, including competing changes. Align the existing single ownerId field, owner-role policies, bootstrap behavior, and capability-based authorization before implementation. D15 permits unilateral removal with confirmation and last-owner protection; D16 requires acceptance of ownership offers.

- **D15 approved — Owner removal authority**: Any owner may remove another owner without that person’s approval, subject to last-owner protection and clear confirmation of the consequence. No unanimous-consent or affected-owner-approval requirement applies. D31 requires an explicit choice of retained collaborator access or complete workspace-access removal; no replacement capabilities are silently granted.

- **D16 approved — Ownership acceptance**: An existing owner offers ownership; the recipient must explicitly accept before receiving owner capabilities. This applies to promoting existing collaborators as well as inviting future owners. Pending offers confer no owner powers and cannot satisfy the requirement that an owner remain. Automatic ownership of the workspace’s creator during initial creation is separate from offering ownership to someone else.

- **D17 approved — Voluntary departure**: A collaborator may leave without owner approval. Leaving ends workspace access while retaining finance records. The last owner must first establish another accepted owner; pending ownership offers are insufficient. Account-only departure and any later rejoining behavior remain separate lifecycle details.

- **D18 approved — Reversible archive**: A workspace no longer needed is archived, preserving authorized access to its records while stopping new financial activity; an owner may restore it. Archive/restore is eventual functionality after the first release. Permanent deletion is not included. Read-only behavior of an archived workspace is a lifecycle restriction, not a read-only sharing tier.

- **D18a approved — Archived finance and administration**: Archived finance data is read-only: no transaction creation, editing, deletion, imports, or attachment changes. Authorized viewing, attachment downloads, and complete-workspace backups remain available under their respective permissions. Only owners may archive or restore a workspace. Archiving preserves memberships and permissions without adding or removing access; restoration resumes ordinary use under the permissions then in effect. Authorized access revocation, voluntary departure, and ownership administration remain available while archived, including last-owner protection. Archived workspaces are hidden from the default workspace chooser, with an Include archived option; authorized direct links remain usable and clearly identify the archived, read-only workspace. These are future product requirements, not claims about current Jazz enforcement.

- **D18b unresolved — Archive enforcement and pending writes**: Decide how archive/restore is enforced with Jazz, including offline devices, pending or already-issued writes, and reconciliation of activity around archive/restore. Requiring connectivity and server confirmation for archive/restore was proposed but was **not approved**; do not infer that requirement from FR-036's access-administration rules. Verify the SDK's actual authorization and synchronization behavior before choosing an enforcement design. Whether and how archiving can prevent disconnected writes or affect pending writes remains undecided; this specification makes no guarantee of immediate cross-device enforcement or rollback of issued writes.

- **D8 approved in part — Discard unfinished transaction input**: Workspace switching immediately discards unfinished transaction input, without confirmation or draft retention. There is no draft-transaction concept in this feature; revisit only if draft support is introduced later. This does not cancel or undo already-submitted writes. Direct links follow URL query scope under D3; account-filter/pagination reset and per-workspace ordering remain as specified.

- **D9 approved in part — Maintainable starter categories**: New workspaces include starter categories, with definitions easy to edit in one authoritative place. Current agent-created optional category choices/labels are provisional; inclusion does not approve their wording. No new account or transaction is seeded. Existing workspace customizations are not rewritten when defaults change. Duplicate names are allowed under D19; selectors disambiguate matching names with workspace IDs.

- **D19 approved — Duplicate workspace names**: Names are labels, not identifiers. Users may create, rename, or join same-named workspaces. Do not enforce name uniqueness; distinguish matching names in selection without conflating identities.

- **D20 approved — Full account history**: Account sharing includes all past and future transactions during active access. Date-limited sharing is not included. This expands neither the recipient’s action capabilities nor access to other accounts, and it does not override revocation/offline-cache limitations.

- **D21 approved — Collaborative transaction editing**: A collaborator with transaction-editing capability may edit entries by other people in the granted account. Original author attribution remains intact. No author-only editing restriction or separate edit-others capability is required; D22 makes deletion a separate capability.

- **D22 approved — Separate transaction deletion**: Add/edit permission does not imply delete permission. Transaction deletion is a separate scoped capability that roles may bundle or authorized managers may grant individually. Deletion retention/undo behavior and grant-management authority are not decided by this choice.

- **D23 approved — Explicit onward sharing**: Inviting others is a separate account-scoped capability, available to authorized collaborators rather than owners alone. Invitations cannot exceed the inviter’s own authorized scope/capabilities and require acceptance. D24 requires separate sharing-delegation authority; D25 invalidates affected pending invitations after authority loss, while D26 preserves already accepted access.

- **D24 approved — Separate sharing-delegation authority**: Invitation capability alone cannot grant onward-sharing capability. An authorized user needs separate scoped delegation authority to give a recipient permission to invite others. No automatic delegation of the delegation authority itself is implied.

- **D25 approved — Pending invitations follow current authority**: Loss of the authority required for an offer invalidates its unaccepted invitation. Require a new invitation rather than preserving the original offer as a snapshot of old authority. Recheck authority at acceptance; concurrent acceptance/access changes need an authoritative design. D26 separately preserves already accepted grants when the inviter loses authority.

- **D26 approved — Accepted access is independent**: Validly accepted access belongs to the workspace’s authorization model, not to a continuing chain through the inviter. It persists when the inviter leaves or loses authority, until explicitly revoked or otherwise ended under the recipient/workspace lifecycle. This differs deliberately from D25’s invalidation of unaccepted invitations.

- **D27 approved — Separate account-access revocation**: Permission to invite does not imply permission to remove someone else’s accepted account access. Revocation is its own scoped capability, independently assignable through the capability model. It does not supersede workspace-owner protections or authorize removing unrelated workspace access.

- **D10 approved — Online access administration**: Sharing and permission changes require connectivity and confirmed server acceptance; no offline request queue is offered initially. This does not alter local-first transaction entry or the first-release workspace-creation bootstrap. Network interruption after submission must not be mistaken for rejection or cancellation of an already accepted change.

- **D28 approved — Additive capabilities**: Roles and individual grants contribute capabilities additively. No explicit denial overrides initially. Removing one source does not remove capability supplied by another source; administration must report resulting effective access accurately.

- **D29 approved — Owner account access**: Workspace owners MUST retain access to every financial account in their workspace. Selected-account restrictions apply to other collaborators, not owners. Workspace lifecycle restrictions, including the approved archived-finance read-only behavior, still apply to owners; ownership does not bypass financial validation.

- **D30 approved — Explicit ownership boundary**: Granting transaction editing, sharing, access administration, or other ordinary capabilities MUST NOT confer ownership. Ownership remains a separate explicit offer-and-acceptance relationship under D16, with initial creator ownership handled by workspace creation. Before sharing implementation, reconcile the existing single `ownerId`, owner memberships, bootstrap, and enforced permission policies with accepted multiple ownership and the scoped-capability model; current storage and fixed-role checks MUST NOT be treated as already satisfying this future design.

- **D31 approved — Access after owner removal**: Removing another owner's ownership MUST explicitly specify whether the affected person retains identified collaborator access or loses workspace access entirely. Show the resulting access before confirmation. Retained collaborator capabilities MUST be explicitly selected or identified; removal MUST NOT silently grant replacement access. Existing owner-removal authority, confirmation, last-owner protection, and online access-administration requirements remain applicable. This resolves D15's previously open question about retained lower access.

- **D32 approved — Live role bundles**: Changes to a role's capability bundle MUST apply to everyone currently assigned that role. Before confirmation, show the resulting effective-access changes, including contributions from individual grants and other applicable role assignments. Individual grants remain additive under D28; removing a role-provided capability MUST NOT remove the same capability supplied independently. Role-bundle editing requires authorized online access administration under FR-036; exact bundles and bundle-management authority remain deferred.

### D33 approved — Native Jazz alignment and staged sharing (2026-12-11)

The user approved updating the specs after reviewing native Jazz alignment and
owner-initiated sharing with fixed bundles. The current sharing scope and
FR-020–021, FR-031–032, FR-035 and FR-037 supersede earlier wording only as to
implementation prescription and initial delivery sequencing. D14/D22–24/D27–28/D32
remain the later product direction; they do not require a universal evaluator,
dynamic roles or delegated collaboration in the first sharing release. D11/D13,
accepted multiple ownership, last-owner protection, explicit acceptance,
D25 permanent pending-offer invalidation and D26 independent accepted access remain
in force. The proposed relaxation of permanent invalidation was not adopted.
This design amendment alone did not upgrade Jazz; the subsequent beta.9
implementation and local qualification are recorded in the SDK upgrade feature.

### D34 approved — Collaborator transaction deletion (2026-12-12)

The initial fixed collaborator bundle includes transaction deletion alongside
view/add/edit, within the financial accounts shared with that collaborator.
Deletion is not restricted to the transaction's author. Account settings, catalog
management and access administration are separate permissions; this decision
does not add them to the collaborator bundle. Existing financial integrity and
cross-account authorization requirements continue to apply.

### D35 approved — Current encryption model for initial sharing (2026-12-12)

The first sharing release keeps the existing data protection model rather than
requiring end-to-end encryption of shared financial records. Backend access to
financial records remains possible under that model; native scoped authorization
must still enforce selected-account privacy. No E2EE migration, key-distribution
system or encrypted-space rollout is part of this release. Future E2EE requires
its own reviewed scope and native Jazz qualification. Provider credentials retain
their existing connecting-user/passkey protection and are not shared by this choice.

### D36 approved — Collaborator category/tag creation (2026-12-12)

The initial collaborator bundle may create new categories and tags for transaction
entry within its authorized shared-account catalog. Creation does not grant
management of existing catalog entries, account-settings changes or visibility
into unrelated workspace catalogs. Renaming/deleting existing entries and full account-catalog availability were
subsequently approved in D38–39.

### D37 approved — Account settings require opt-in (2026-12-12)

The default collaborator bundle excludes account-settings changes. An owner may
explicitly opt into a predefined bundle variant that includes settings for the
offered accounts. Transaction editing must not implicitly confer settings access.
This is a fixed bundle choice, not arbitrary capability/role-definition editing.

### D38 approved — Collaborator catalog management (2026-12-12)

Collaborators may rename/delete existing categories and tags in the catalog of
their shared accounts, in addition to creation. Financial integrity, required
system records and ungranted account/catalog isolation remain enforced.

### D39 approved — Entire account catalog (2026-12-12)

The full catalog belonging to each shared account is available for entry and
management. This does not expose an unrelated account or the entire workspace
catalog. Current workspace-scoped catalog storage must be adapted to establish
that account scope without resetting records or broadening unrelated access.

### D40 approved — External link delivery (2026-12-12)

The initial delivery flow lets the owner copy an invitation link and share it
externally. Built-in email, messaging and recipient discovery are not required.

### D41 approved — Signed-in bearer-link acceptance (2026-12-12)

Use the simplest authenticated link flow: do not bind the offer to a named
recipient in advance. A holder must sign in and explicitly accept; the first
valid acceptance consumes the offer atomically. Copying the link is delegation
of this one offer, not ongoing invitation authority. The server selects scope
and bundle from its private offer, never from acceptance-body claims.

### D42 approved — Seven-day invitation validity (2026-12-12)

A pending offer expires 168 hours after authority-confirmed issuance, using server
time. Expiry equality is expired. Consumption, revocation and required authority
loss can end validity sooner; restoration does not revive an invalidated offer.

### D43 confirmed — No read-only access migration (2026-12-12)

The owner confirms there is no read-only access to migrate. Do not add a read-only
sharing tier or treat historical schema enum values/test fixtures as evidence of
live assignments. Preserve the existing prohibition on automatic privilege
elevation or data resets; no additional read-only product decision is pending.

### MVP catalog initialization and invitation controls (2026-12-12)

Historical classification design: the owner selected first-sharing initialization
from entries used by the account's history plus required system categories. The
December 15 amendment replaces copying/isolated ownership with availability
relationships to shared definitions. Its initial-availability rule retains the
used-entries/system-categories boundary without copying or changing definition IDs.

Explicit invitation revocation is outside the MVP. Seven-day expiry, single use
and permanent invalidation on required issuer-authority loss remain mandatory.
This scope reduction does not remove owner revocation of accepted account access
or voluntary departure.

## Shared category/tag definitions amendment (2026-12-15)

This amendment records the owner's reviewed behavior and replaces the ownership
and copying assumptions in D38–39 and the December 12 classification design. The
approved invitation, account access, settings opt-in, revocation and transaction
permissions remain in force. It does not authorize implementation or a production
data migration; the current task is schema/permission research and specification.

- Categories and tags remain shared definitions within their existing workspace.
  Accounts reference available definitions; a definition does not belong to one
  financial account. Names are display values, not identity or a reason to merge.
- Editing a shared definition affects every account referencing it, including
  private accounts. That intentional edit effect does not confer access to those
  accounts, their identities, balances, transactions, membership or usage counts.
- New definitions created while working in an account initially become available
  to that account only. Collaborators retain creation/management within writable
  granted accounts, independently of account-settings access.
- Workspace admins can see, manage and choose definitions throughout their
  workspace. Using an existing definition in another account adds its availability
  there in the same transaction as its use. This is explicit ID-based selection,
  not automatic matching or merging by name. It needs no availability-management
  screen. The current entry scope supplies the account; this amendment does not
  introduce an account picker or a new workspace-wide creation workflow.
- Collaborators read the definitions available to their readable accounts, plus
  definitions needed by their readable transaction history and supporting tag
  relationships. A history/supporting-data read is not by itself permission to
  publish an entry to another account or manage an unavailable entry.
- Availability and history are independent relationships. Future withdrawal of
  availability must retain historical references, but per-account hide/unlink
  controls, their workflows and explanatory copy are deferred. The schema must not
  require all historical references to be present in the current availability set.
- Archiving is a shared-definition change. It excludes new selection everywhere
  while preserving existing transactions and tag assignments. Required system
  categories retain their existing protections.
- The owner approved deletion only when no transactions reference the definition.
  Native beta.9 and published beta.10 cannot express the required negative-existence
  client-policy guard. **The owner selected deferring permanent category/tag
  deletion for the MVP and retaining archive.** Do not expose a permanent-deletion
  action, permit direct client deletion, or introduce an online deletion endpoint,
  reference counter or deletion workflow for this release. Revisit deletion only
  in a later reviewed scope, retaining the unused-only requirement. Transaction
  deletion remains approved and is unaffected. No purge of native history or
  previously downloaded copies is promised.
- Existing accounts gain availability for definitions used by their transactions,
  supporting categories for selected tags, and required system categories. Preserve
  definition, transaction and assignment IDs. An inactive retained tag assignment
  must not publish a private tag. Archived/retired references remain readable for
  history without becoming eligible for new selection.
- New accounts start with links to the workspace's required system categories.
  Workspace starter definitions remain visible to admins and can be reused through
  ordinary entry. Unused definitions do not become visible to collaborators merely
  because they exist in the workspace.

The recommended physical representation, its creation-security field, alternatives,
native qualification and migration constraints are in
[data-model.md](data-model.md#shared-definitions-and-account-availability-proposal-2026-12-15)
and [research.md](research.md#shared-definition-permission-validation-2026-12-15).
Array versus link storage is an engineering recommendation to review, not a new
product decision delegated to the owner. There is no new generic catalog subsystem.

### Add unused definitions to an account (2026-12-23)

The owner requested explicit checkbox selection of existing workspace categories
and tags for new and already-shared accounts before transaction use. Place the
choices inside DUI Details disclosures in the existing sharing dialog. Reuse the
same definition IDs; do not copy records or require another invitation. Save
availability independently of invitation issuance. Existing availability remains
checked and cannot be removed in this increment. Selecting a tag includes its
same-kind category. Archived definitions cannot be newly selected.

The workspace-bound classification owner invokes a scoped catalog form. Its
existing form and native transaction workflows own readiness assessment,
validation, local snapshot acquisition, eligibility, additive staging, commit,
local persistence, interruption and rollback. Typed commands carry the account
and selected IDs; session/workspace scope guards reject stale commands. Native
availability-insert permissions remain authoritative. This follows ordinary
admin definition reuse: local writes stay usable offline and sync through Jazz;
it does not issue invitations or change membership/grants. UI feedback uses the
existing translated form messages. No schema or permission change is required.

The owner approved the implementation and focused testing in this session.
Native sharing coverage verifies empty accounts before/after acceptance, original
definition IDs, tag-parent inclusion, repeated selections, unselected-definition
privacy and direct collaborator-insert denial. The shared transaction's observed
receipt handles an already-complete selection without committing an empty write;
the Finance completion adapter treats that outcome as successful observation.
Targeted workflow coverage verifies archived/deleted/foreign/wrong-kind references,
unavailable accounts, stale identities, lost membership, and cancellation/scope
replacement during a pending read. Existing management, worker and persistence
regressions pass. Sharing browser coverage passes with local-first and provider
identities, keyboard disclosures, selected/locked checkboxes, empty-account saves
and additions after acceptance. Both cold offline/unanswered-remote browser cases
pass: save a selection without an authority answer, preserve it through a second
full browser-process restart, then reconcile its original IDs with the authority.
The final runs pass 206 focused workflow/persistence tests, 23 native sharing
tests and four browser scenarios. Finance app/test types, production fixture
builds, touched-file formatting and workspace dependency links are checked.
Concurrent independent UUID links retain the native additive model; this
increment does not claim global link uniqueness.
