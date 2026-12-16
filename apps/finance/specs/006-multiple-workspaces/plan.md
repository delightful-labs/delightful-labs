# Multiple workspaces: implemented architecture

Status: create-and-switch complete. [spec.md](spec.md) is the product reference, including approved
future sharing decisions. [data-model.md](data-model.md) and the
[operation contract](contracts/workspace-creation.md) describe durable data and public behavior.
[research.md](research.md) records SDK constraints; [quickstart.md](quickstart.md) covers validation.
The completed implementation task list and superseded actor proposal have been removed.

## Shared-definition redesign: design review before implementation (2026-12-15)

The [product amendment](spec.md#shared-categorytag-definitions-amendment-2026-12-15)
and [native data proposal](data-model.md#shared-definitions-and-account-availability-proposal-2026-12-15)
supersede the copy-on-sharing classification target. The user subsequently
authorized implementation, and the branch now uses native shared definitions and
account availability. Earlier green CI describes the previous model; current
qualification is recorded in [quickstart.md](quickstart.md). No production data
has been migrated and no SDK dependency was changed by this redesign.

The implementation keeps shared definitions and introduces two concrete
account-availability relationships, with an explicit immutable first-link
reference for secure creation. The field's rationale and native qualification are in the data model. Native checks cover both pinned beta.9 and published beta.10; the newer
release does not resolve the negative-existence deletion limitation. The owner
selected archive with permanent category/tag deletion deferred for the MVP. Keep
direct deletion denied and introduce no replacement deletion endpoint or workflow.

After design review, use this sequence within the same full-MVP workstream:

1. Inventory actual data and client/schema compatibility. Distinguish ordinary
   workspace definitions from any already-written isolated copies. Preserve IDs,
   historical references, retired rows, money and provider attribution. Do not
   infer equivalent identities from names.
2. Implement native availability relations and the qualified access/creation
   rules in Finance's schema and permissions. Reuse the existing membership-bound
   grants and account-write helpers. No account-settings privilege is required for
   authorized classification creation. Regenerate through the existing Jazz
   migration tooling only after the compatibility plan is reviewed.
3. Update the existing creation/financial transaction owners to stage selected
   definitions, availability and financial references atomically. Keep ID creation,
   native read/assessment, staging, persistence and settlement with those owners;
   named pure functions calculate plans. Do not add a lifecycle for each calculation.
4. Replace classification scope-mode filters with authorized definition/availability
   observations. Admin pickers can use workspace definitions; ordinary admin use
   adds a missing selected link. Collaborator choices stay scoped. Preserve history
   reads independently of selection and avoid new availability-removal UX/copy.
5. Remove first-sharing catalog reads, copy planning and reference rewriting from
   Finance administration. Shared invitation/client/HTTP/transaction owners remain
   the common Finance/Clipper structure. Keep generic tag name/ID/lifecycle behavior
   in `delightful-tags`; no generic catalog package or Finance schema in Local First.
6. Qualify the real migration, native permissions, ordinary offline entry and
   backup/restore graph before rerunning the existing full sharing flow. The
   [research acceptance gates](research.md#implementation-qualification-still-required)
   distinguish this small native proof from full-application evidence.

Keep unrelated sharing decisions and the reviewed static/state-dependent copy
boundary unchanged. Do not add retries, SDK patches, custom array merging,
availability-repair observers or a namespace registry to compensate for an SDK gap.

### Concrete integration changes

Replace the current model at its existing integration points. These are changes
to established owners, not a new classification runtime:

| Area                    | Existing integration                                                                   | Required change                                                                                                                                                                                                                                                               |
| ----------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native schema/access    | `schema/{accounts,categories,tags}.ts`, `permissions.ts`, canonical validation         | Add availability and immutable first-link references; replace ownership-mode predicates through the reviewed compatibility transition.                                                                                                                                        |
| Account creation        | `data/accounts.ts`, account-creation availability, bank account creation               | Stage the account and required system-category links together under existing write ownership. Cover manual and imported accounts.                                                                                                                                             |
| Definition creation     | `data/classification.ts`, classification forms, worker binding                         | Prepare IDs/scope once; atomically stage a definition and first link for account-scoped creation. Preserve existing admin workspace management: without account context a definition is admin-visible until ordinary use establishes availability. No new scope-selection UX. |
| Financial writes        | `independent-transaction-persistence.ts`, transaction validation, `data/tag-writes.ts` | Preserve selected IDs; stage admin reuse/inline creation links with the transaction and assignments. Preserve historical selections according to current edit rules.                                                                                                          |
| Observation             | Worker database observations, entry availability and management                        | Separate current choices from historical names, deduplicate IDs, and scope counts to readable accounts. No private-account fetch to discover definitions.                                                                                                                     |
| Sharing                 | `account-sharing-administration.ts`, its policy, `server/account-availability.ts`      | Remove first-sharing copy discovery, copy plans, reference rewrites and scope-mode updates. Grant access to existing relationships.                                                                                                                                           |
| Classification controls | Existing Finance category/tag forms and views                                          | Remove catalog-ownership selection and permanent-delete actions. Keep shared rename/archive, admin management and account-scoped entry.                                                                                                                                       |
| DUI manager             | `TagManager.svelte`                                                                    | Use optional `allowDelete`, default true for compatibility, covering rendering, event admission and an open confirmation. Finance supplies false. Current row `deletable` only disables the visible button; it does not omit deletion UI. No component fork or CSS hiding.    |
| Backup/restore          | `backup/workspace.ts`, existing restore plan/staging                                   | Export/remap availability alongside definitions/history; omit creation-only first-link provenance and retain its nullable restore default; update legacy decoding and relationship checks without importing grants/offers.                                                    |

Finance commands and native policies must also reject definition deletion;
omitting its button alone is insufficient. Preserve transaction deletion and
Clipper's approved features through the same shared components and tag rules.
No new product wording is proposed. Use admitted facts, named pure calculations
and selected native atomic batches; independently meaningful async work remains
with existing form/financial transaction owners.

### Existing-data transition before cutover

Installed migration declarations support table creation and per-column lenses;
they do not declare a cross-table row-generation backfill. Creating the new tables
does not populate availability. Keep schema compatibility and data initialization
separate:

1. Inventory actual definitions, usage and isolated copies. PR #65 was still
   open/unmerged at `83d9ea38` during review; that does not establish that preview
   stores or user replicas contain no writes.
2. Preserve already-explicit account associations, including unused entries created
   in an old isolated account. For definitions without an explicit association,
   derive initial links from used history, active assignments, supporting categories
   and required system categories. Do not copy or merge definitions by name.
3. Prepare an authorized, coherent transition with stable selected link IDs and
   before/after validation. Qualify it on disposable data. Applying it to user
   stores requires the existing production-data authorization; do not run it
   implicitly from startup or a picker or add a repair actor.
4. Keep the old supported behavior until data transition and new-policy paths are
   qualified together. Do not grant collaborators a partially initialized view or
   infer permission to initialize from an empty cache.
5. Qualify old-client/backup reads and actual writes. A stale client unable to
   supply required relationships may need an app update; do not add a permissive
   write fallback, reset data, or replay uncertain financial writes to hide that.

The native redeploy qualification found that dropping the old scope columns does
not preserve their original associations through old-schema reads. This release
therefore retains those columns as immutable upgrade provenance, omitted from
application/domain views and never assigned by new writes. Availability links own
current behavior. `captureAccountAvailabilitySource` reads a coherent source even
after this additive deployment; apply the explicit maintenance operation only
during an authorized cutover. Removing provenance requires a confirmed backfill
and a later reviewed migration. `createJazz` publishes migrations on startup.

`prepareLegacyAccountAvailability` derives stable link IDs from that retained
source. The explicit `createAccountAvailabilityMigrationMachine` owns preparation,
a serializable snapshot, association-change refusal, selected additive staging,
authority confirmation and cancellation/unknown-settlement custody through the
existing Local First transaction owner. A repeated authorized operation observes
already-present associations instead of duplicating them. It does not rewrite
financial rows, merge definitions, create accounts or grant access. It is a
maintenance operation, never a startup/picker/invitation repair. Native fixtures
retain the full prior app and permission lineage because a storage-only snapshot
omits policy relations and changing the native genesis schema is rejected.

Production cutover is separate from implementing the revised MVP. This plan does
not authorize applying migrations to user data.

## MVP delivery workflow

Keep all account-sharing implementation on `feat/shared-invitation-authority`
and in draft PR #65. Do not open additional incremental PRs or mark this PR ready
until the complete MVP works end to end. The owner explicitly selected this
workflow on December 12 after the backend work was split across PRs; #66 is
consolidated into #65. Prefer the simplest supported implementation and focused
coverage of normal use, financial integrity and essential access denial rather
than expanding scope to every possible edge case.

The ready-for-review gate is one usable flow: an owner copies a seven-day invite,
a signed-in recipient explicitly accepts the selected account scope, authorized
history and transaction/category/tag collaboration work, settings stay off unless
opted in, and owner revocation/voluntary departure remove future access under the
approved Jazz synchronization limits. Native privacy, pending-offer invalidation,
ownership protection and the common Finance/Clipper lifecycle remain required.
Public routes/UI and their end-to-end qualification belong in this same MVP PR.

The owner removed explicit invitation revocation from the MVP. Do not add its
control or public command. Seven-day expiry, single use and automatic permanent
invalidation on issuer-authority loss still apply. Removing accepted account
access and voluntary departure remain in scope. Existing private policy coverage
for offer revocation is not a requirement to expose that administration feature.

## Invitation review and HTTP boundary

Extend the shared invitation authority with a `review` purpose. It follows the
same verified admission, coherent read, code verification, app-scope assessment,
revocation, trusted-clock expiry and consumption checks as redemption. Only then
does a pure consumer projection select the bounded scope ID/name and offered
bundle for display. The owner rolls back its read-only transaction before output;
review never creates membership, consumes the link, stages or commits. Explicit
acceptance remains a separate redemption under the signed-in identity, with all
checks repeated coherently. Code and credentials clear at their existing lifetime
boundaries. Cancellation and disconnect drain the same acquired resource owner.

The HTTP host owns request parsing, same-origin admission, a fixed authority child,
bounded response projection and disconnect shutdown. It does not serialize native
authority results or move transaction custody into a handler promise. Finance
binds its schemas/policy; Clipper qualifies the same public owners in its fixture.
Private invitation codes travel only in a URL fragment and an authenticated POST
body; transport responses are non-cacheable and exclude raw native resources.
Ordinary route observations omit the fragment. Keep it at the native Window
boundary until the current identity completes a valid review, then remove it
before publishing that review to Svelte. Posting a request alone is insufficient:
Jazz may replace a provisional local identity with the existing provider session
during cold startup. Review may be repeated under that settled identity; acceptance
remains a separate explicit action and is never replayed by this handoff.

The owner approved generic action templates with caller-populated localized
subjects: Share/Copy/Accept/Check/Leave `{subject}`. Existing app generic removal
labels serve accepted-access removal. Explicit invitation revocation is omitted.
The approved private Local First sharing copy is “This link expires in 7 days.”,
“Allow changes to {subject}” (Finance supplies “Account settings”), and the noun
forms “Link” / “Links”. Reuse existing loading, saved/error, offline, unavailable
and unknown-save feedback. Omit the proposed longer instructions/review/permission
paragraphs; they are not approved copy and are unnecessary for this MVP. The
library exposes a locale-explicit label factory; consumers never import its
private catalogs or generated modules.

## Client request ownership

Generalize the existing finite invitation-redemption operation in Local First;
keep its public invitation adapter and command protocol. The shared owner admits
a captured request using pure identity/shape/readiness projections, then invokes
one selected authenticated request. Its states remain validating, assessing,
issued request/control, and bounded terminal outcomes. Cancellation, identity or
scope invalidation, and shutdown before issue prevent the request. After issue
they retain the invocation until it settles, with shutdown taking precedence.
Exceptions after issue mean unknown settlement, never automatic retry. Terminal
context clears request and capability while retaining only safe identity and the
selected confirmation/unknown result. Consumer-bound response parsing enforces
operation identity before a confirmation can be exposed. A shared bounded HTTP
exchange supplies same-origin cookie credentials, disables caching/redirects,
checks the response media type and drains its native body. The current local
account ID travels as a correlation header: native Jazz request attribution must
verify the same account, and a mismatch refuses admission before acquisition.
The header never grants authority or replaces native authentication. Sharing
supports both native local-first/recovery-phrase identities and optional provider
identities. For local-first accounts, the worker reads `db.getDeviceAccountProof()`
per exchange and sends it only as an Authorization bearer header. Finance opts
into Jazz's native `withAttribution(request, { deviceAccounts: true })` verification;
the shared adapter defaults to refusing device accounts unless its host enables
them. Verification establishes identity, while the existing coherent domain
assessment authorizes each requested action. No proof enters ordinary actor state,
logs, navigation or replicated records.

The app's existing identity owner owns the sharing interaction and this
finite child; there is no new SDK session or component-owned write root. Review,
issuance, acceptance, removal, departure and authenticated status can use the same
finite lifetime, with Finance request/reply schemas and Clipper fixture bindings.
Private bearer input/output uses opaque transient custody at the worker boundary;
public app views and general route observations exclude it. DOM/clipboard effects
remain Window capabilities. Normal local Finance readiness does not depend on
this optional online administration workflow.

## Sharing interaction ownership

The fixed identity subtree owns one reusable Local First sharing interaction,
independent of financial read leases. Its observed facts are the current binding,
identity/generation and online state. Commands open management, review a private
link, issue a fixed bundle, accept the reviewed link, remove accepted access, leave
a workspace, copy a created link, check the original uncertain operation, close
or shut down. Only the consumer's authority binding owns domain authorization.

States are idle, managing, admitting/generating, operating, reviewed, issued,
copying, uncertain, succeeded, unavailable and closed. The existing finite
client operation owns each authenticated exchange. The interaction retains that
child through close, scope invalidation and shutdown, with shutdown taking
priority. Copying similarly drains its selected Window-only effect. A status
check uses the original operation ID and safe exact intent, excludes the code,
and cannot reissue a write. Network restoration never queues administration.

Bearer codes live in private transient handles; only a selected HTTP/clipboard
leaf reads them. Review retains the incoming handle for explicit acceptance.
Acceptance completion, unknown-write transition, scope replacement, dismissal
and shutdown release it. A late issued-link result during dismissal is released
rather than published. The public view contains safe subjects/expiry, available
actions and machine-selected caller message descriptors, never link/code handles
or raw native results. Finance's binding validates/correlates the transport reply
before converting it into these shared outcomes. The app's existing identity
shutdown barrier includes the sharing owner; no independent component write root,
SDK owner or session is introduced.

## Native editor deletion and attribution

Ordinary transaction deletion is a Finance feature attached to the existing
transaction editor and financial drain. Its statechart is idle → assessing →
operating (waiting/closing) → idle/closed. It validates the current exact record,
membership-bound delete grant and identity scope before selecting one native
`delete(...).wait({ tier: 'local' })` leaf. The expected tombstone does not cancel
an already issued write. Scope generations suppress stale feedback; shutdown
retains custody until local settlement. Linked transfers keep their existing
ordered unlink/delete owner. Confirmation and ordinary saved/unknown/error copy
reuse existing localized actions/messages.

Acceptance links a new membership to the verified recipient's existing profile
only when that serializable snapshot contains exactly one matching profile. It
can fill an existing null link without changing an existing non-null link. The
owner's native member/profile subscription publishes only the display name needed
for the access list, with the account identity as fallback. Selected membership
alone continues to withhold unrelated workspace profiles.

## Server administration ownership

Invitation issuance, revocation and voluntary departure use a shared Local First
administration composition. Its input is a validated operation/workspace identity,
request credentials and consumer request data. It validates identity, admits the
verified caller, then invokes the existing authority-required native transaction
owner for coherent reads, pure policy assessment, selected staging, commit and
confirmation. Finance supplies only its schema reads, policy and selected writes;
Clipper can bind the same composition without another resource lifecycle.

The composition states are `validating`, `admitting`, `transacting` and `done`.
The transaction uses Local First's existing `createDomainTransaction` and native
creation-transaction custody owner; it does not acquire/commit through a second
administration protocol. Its shared domain child reads one coherent snapshot,
selects one immutable policy plan, reports `PREPARED`, waits for `STAGE`, and
applies that plan. It never recomputes the policy in the write adapter.

Finance's effect-free policy chart explicitly routes evidence/intent recovery,
workspace publication, current membership, owner-only commands, subject/account/
offer scope and last-owner protection. Separate final states select account
revocation, membership removal (including departure), offer revocation, already
applied, unresolved and denied outcomes. The native stage leaf only iterates the
selected grant/member/offer/evidence batches. Clipper's isolated actual-schema
fixture uses the same shared admission/domain/transaction owners for its scoped
revocation and departure, with a small pure library policy guard.

Cancellation/shutdown during admission drains that admission and prevents native
transaction acquisition; during transaction work they forward to the existing
owner, which drains issued work or rolls back unissued staging. Output contains
only operation identity, bounded consumer receipt and confirmed/not-started/
rejected/unknown settlement. It never serializes credentials, native resources,
raw errors or coherent policy records. Terminal context clears credentials,
request and admission. Existing transaction custody retains unresolved writes;
status reconciliation must use the original operation identity, never blind retry.

## Invitation issuance ownership

Extend the existing shared administration owner with optional, state-owned
preparation after verified admission and before transaction acquisition. The
`choosingPreparation` state skips it for commands that need no generated data;
`preparing` invokes one credential-generation leaf and drains cancellation or
shutdown before proceeding. Generated material stays transient in the admitted
request lifetime and clears with the other terminal resources. Native receipt
custody and the existing transaction/domain owners remain the only write lifetime.

Finance issuance uses a fresh random bearer code, a digest-only persisted offer,
an opaque invitation ID and a trusted server deadline seven days from issuance.
The effect-free policy chart checks coherent current ownership, account parent
scope and account publication before selecting one offer/evidence plan. First
sharing does not copy definitions or rewrite financial references. Availability
already belongs to ordinary account creation, definition use and the reviewed
initial-data transition. Accepted access remains a later explicit signed-in
redemption. Recovering an issuance outcome does not generate a replacement offer
or a new code for an existing offer; missing evidence remains unresolved.

Classification selection stays in the existing worker form and persistence
owners. Admins can select readable workspace definitions; ordinary admin use
stages any selected missing availability link with the financial write.
Collaborators use their granted accounts' available definitions. Paired-transfer
assessment uses each endpoint's required system category without cloning it.
Native availability, definition kind, financial access and lifecycle checks remain
mandatory. There is no new catalog runtime, copy-plan actor or transaction owner.
The existing scoped-form and tag-management owners retain action admission,
selected staging, settlement and interruption; calculations use named pure helpers.

Archive/restore validates the shared definition/availability/history graph and
remaps destination relationships without importing live grants or sharing offers.
Archive is global to a definition and retains historical references. The earlier
PR's `deleted` category-retirement field remains compatibility data, not a silent
implementation of the newly approved unused-only permanent-deletion behavior.
Permanent category/tag deletion is deferred for the MVP under the product
amendment. Keep archive and introduce no replacement deletion protocol or UI.
DUI stays generic; Finance binds account access, required system categories and
financial integrity through the existing worker/native policy boundaries.

## Account-sharing plan: native Jazz

This is the current sharing plan; the create-and-switch architecture/evidence
below remains a record of existing behavior and does not qualify sharing. The
[amended spec](spec.md#current-sharing-delivery-scope-2026-12-11) and
[target data model](data-model.md#target-sharing-model-native-jazz-2026-12-11)
control scope. Follow the shared state/resource rules; model app decisions in
statecharts without reimplementing native Jazz transactions, permissions or keys.

1. **Use the qualified beta.9 baseline.** The coordinated upgrade and hosted CI
   qualification are complete; the SDK upgrade record owns evidence and remaining
   production release limits. Invitation-specific native qualification remains
   separate; old alpha evidence is historical.
2. **Implement the approved action/scope matrix (D34–43 and December 15 amendment).** Collaborators may
   view/add/edit/delete transactions, create/rename/archive categories and tags,
   and use the definitions available to each granted account. Permanent category/tag
   deletion is deferred for the MVP. Account-settings access is
   off by default, with explicit owner opt-in through a predefined bundle variant.
   Offers/revocation remain owner-controlled. There is no read-only sharing tier
   or existing read-only access to migrate. Broader workspace sharing UI, editable
   bundles, individual grants and delegation remain later increments.
3. **Keep the current encryption model for this release (D35).** Shared financial
   record E2EE is future scope with separate native space/key/query qualification.
   Preserve selected-account authorization and existing provider-secret protection.
4. **Prove the supported authority mapping.** Verify login identity at the backend;
   use attributed backend authority only with explicit server authorization. Within
   one native serializable transaction read/check the offer, current authority,
   membership/grants and evidence, then stage grant/consumption/evidence and await
   authority acceptance. Test additional-account offers to existing collaborators,
   conflicting acceptance, last-owner changes and lost-response reconciliation.
   No direct client mutation may bypass online administration or ownership rules.
5. **Extend Local First's existing owners.** Reuse invitation scope/cancellation,
   secret cleanup, settlement and workspace leases. Add bounded app policy inputs
   and scoped-offer/grant evidence; do not hide business decisions inside read/stage
   leaves or build a second authorization/transaction/selection service. Prefer
   native canRead/canInsert/canUpdate/canDelete advice through worker adapters for
   applicable UI actions; it is advisory and must not introduce remote preflight
   for ordinary offline edits. Privileged actions require server-owned checks.
6. **Migrate Finance policies and data safely.** Keep schemas/policy helpers native
   and app-owned. Align constitution/MVP, backups/restore, creator provenance,
   membership/grants, related-record reads, catalog scope and all mutation paths.
   Fix account-settings versus transaction-edit permission coupling. No reset or
   automatic access elevation is permitted. D43 confirms no existing read-only
   access needs migration; remove obsolete viewer/read options without inventing
   a legacy migration requirement. Preserve bank credential isolation.
7. **Apply the cross-app structure gate before delivery.** Update the shared
   [responsibility map](../../../../specs/003-shared-workspaces/spec.md#shared-structure-for-sharing-and-access-changes-2026-12-11)
   with exact public owners, Finance/Clipper bindings, removed duplicate code and
   product reasons for retained leaves. Exercise the same invitation/access owner
   against a Clipper library/document native binding in isolation. Clipper's current
   private-owner policies and identity-ID canonical library are not proof of future
   membership sharing; qualify explicit fixture-only extensions without migrating
   user data or shipping the feature. Keep affected actual Clipper web/extension
   worker/native regression coverage alongside Finance. A generic fixture alone
   cannot satisfy the gate, and adaptation must not require another workflow.
8. **Deliver and qualify the vertical slice.** Owner offers an account, recipient
   signs in/reviews/accepts, full authorized history appears, collaboration works,
   owner revokes or recipient leaves. Use the approved bundles and a copied,
   externally shared single-use link: the first signed-in holder explicitly
   accepting wins, within seven days of authority-confirmed issuance (D40–42).
   Product decisions are resolved; user-facing wording retains its review gate. Qualify
   the [sharing acceptance matrix](quickstart.md#sharing-qualification-target)
   including the mandatory Clipper-shaped binding of the same public workflow.

Keep D25's permanent pending-offer invalidation and D26's independent accepted
access. Revocation follows Jazz propagation, cached/offline limits and later
write rejection; it does not imply remote erasure. Unknown administration outcomes
retain their operation identity and require authenticated reconciliation, not
blind replay. Implementation and dependent tests remain separate from this spec
amendment; no sharing workflow or SDK upgrade is claimed as delivered.

## Account-settings permission separation (December 12)

The first Finance policy increment separates settings from transaction entry.
Add an optional native `sharingBundle` value on account grants with the fixed
`collaborator` and `collaboratorWithSettings` variants. Missing/null is settings
off, preserving stored rows without a backfill or elevation. Existing owner/admin
compatibility access remains until the accepted-ownership alignment; a member
needs an explicit matching write grant with the settings-enabled bundle.
Transaction-write predicates remain independent. Native account updates enforce
this rule; client advice does not authorize the write.

Keep the existing archive presentation/operation owners and their current
admission → persist → settle/drain states. Replace only their eligibility facts
with the settings predicate, including observed loss during an issued write.
Forward the bundle in existing worker observations/DTOs and preserve it in the
backup allowlist; old archives without it remain readable. No new editor,
settings role-management UI, invitation endpoint or live data migration is added
by this increment.

Native qualification passes default denial, explicit opt-in, wrong-account denial,
self-escalation refusal, membership loss, malformed read-grant denial and existing
owner/admin compatibility. Archive/worker-owner tests qualify observed opt-in and
withdrawal while an issued write drains. Backups retain the bundle as inert access
reference metadata, and archives missing it still validate. All 1,944 Finance
unit/native cases pass after integrating the shared-tag schema. Source/service-worker and test types plus native generated
artifact/migration-graph checks pass. All 69 native browser-worker checks pass
across Chromium, Firefox and WebKit. Changed files pass formatting; the full
Finance formatter still flags four untouched tracked files (also failing at HEAD)
and three ignored/generated Inlang files. This is not qualification of a live
user-store migration or completed sharing delivery.

## Finance native invitation binding

Bind Finance's real organizations, organizationMembers and accountMemberships to
Local First's existing invitation authority owner. Add private accountShareOffers
and accountShareRedemptions tables plus an optional membershipId on account grants.
New accepted grants bind to that exact membership, use a fixed collaborator bundle
and include transaction deletion. Existing owned-workspace data and legacy grants
remain intact; no schema reset or implicit access elevation is part of this step.
Private offer/evidence tables deny direct client reads and writes.

The same shared statechart owns request validation, verified admission, one native
serializable snapshot, secret verification, pure Finance assessment, selected
membership/grant/consumption/evidence staging, authority confirmation, recovery and
cleanup. Finance supplies native read/stage leaves and plain scoped facts only;
there is no Finance invitation chart. Status reads own non-secret evidence and
current access, independent of a private offer's presence. The shared server
adapter also owns the common code-digest comparison used by both bindings.

The binding assesses account/organization parent identity, publication of restored
workspaces, exact current membership/grant evidence and current accepted inviter
ownership. It preserves existing membership and unrelated account grants. Pending
offer invalidation remains an atomic requirement of the later ownership/revocation
transport; an invitation records its issuing owner-membership identity as well.
The first focused native checks cover successful account acceptance, an additional
account for the same member, settings opt-in, caller/secret refusal and status after
access removal. Broader Finance catalog privacy and server-only administration
alignment still precede exposing public issuance/acceptance routes or sharing UI.

## URL and presentation

Native SvelteKit file-based routes use `?workspace=<uuid>`; `/settings/workspace` is the single
chooser, rename and creation page. The URL is the only persisted selection, independently per tab.
`AppLink` and generic query utilities preserve configured parameters without custom route rewriting.
The drawer and settings page share `WorkspaceSelector` and the same selection command.
Switching preserves the page except transaction details/new-entry routes, which return to their
list and discard unfinished input. Account filters and pagination reset; submitted writes retain
their original scope. Account/login pages and workspace management require identity readiness but
remain available during workspace-catalog loading or failure.

Creation uses the shared form modal. While submitting, it keeps Close and a persistent screen-reader
progress region, without an extra visible preparation message or Cancel button. Status/alert nodes
survive feedback and success transitions. Creation does not select its result automatically. Equivalent editing-view observations preserve
the local name draft; entering a new editing session resets it.

## Actor ownership

```mermaid
flowchart TD
  App[Application readiness] --> Coordinator[Workspace readiness: database attachment]
  App --> SelectionAttachment[Selection attachment]
  SelectionAttachment --> SharedSelection[Shared workspace selection]
  App --> TransferOwner[Scoped transfer mutation owner]
  App --> Drain[Finite selection drain join]
  Integration[WorkspaceBootstrap: Jazz and browser adapters] -. observations .-> App
  App -. ordered facts and selection leases .-> Coordinator
  Coordinator --> Startup[Identity initialization owner]
  Coordinator --> Creation[Identity-bound creation owner]
  Coordinator --> Navigation[Navigation actor]
  Coordinator --> Resources[Selected-resource owner: one lease]
  Resources --> Integrity[Selected-binding integrity owner]
  Resources --> Bank[Bank supervisor]
  Bank --> Retention[Sync-log retention coordinator]
  Startup --> Initialization[Initialization workflow]
  Creation --> Operation[Creation operation]
  Operation --> Journal[IndexedDB journal resource owner]
  Operation --> Reconcile[Read-only journal reconciliation]
  Operation --> Persistence[Persistence owner]
  Persistence --> Preflight[Shared reconciliation machine]
  Persistence --> Transaction[Jazz transaction resource owner]
```

Integration binds subscriptions, browser effects and actor attachments. Pure presentation receives
data and callbacks. Shared selection consumes exact local membership facts independently from directory availability;
the coordinator and navigation consume its lease/status alongside Finance-specific permissions. Initialization, integrity and navigation reports carry request/generation correlation.
Creation exposes an identity-bound public view. Stale reports cannot enable a replacement selection,
including A → B → A. Exact database attachment identity prevents obsolete detach events from closing
a replacement owner.

Startup, creation, and navigation remain fixed identity-bound children. Each selected scope gets a
distinct resource owner that invokes bank/retention and integrity through work and drain. The
coordinator waits for its finite result before replacement, retains unresolved evidence, and never
restarts automatically after an unsolicited resource stop. Selection changes do not shut down
creation. Whole-coordinator shutdown drains the resource owner alongside the identity-bound children.
Public actor liveness only avoids dead-child sends; queued finite completion/error still determines
release. The application now supplies shared selection leases; the former native directory-based
selection verdict and temporary host lease issuance are removed. This handoff awaits runtime verification.
The [incremental adoption notes](../008-actor-orchestration/integration/local-first-workspace-selection-plan.md) record the reviewed
boundaries and focused verification.
The [orchestration spec](../008-actor-orchestration/spec.md) defines these responsibilities.

## Initialization

The following describes the historical initialization implementation. [013](../013-local-first-startup/spec.md), FR-004–006, supersedes remote provenance discovery as a prerequisite for unrelated local usability. Available local data and known permissions must permit ordinary work while provenance discovery waits. Empty replicas must not authorize replacement bootstrap. Offline bootstrap for a genuinely new identity requires supported provenance and a reviewed concurrency protocol (013 T010); that protocol is not implemented or verified here.

Local discovery accepts a profile's existing `initialWorkspaceId` marker without requiring access
to its original workspace. Otherwise, authoritative discovery is required before bootstrap.
Only no profiles plus no accessible workspaces permits first-use creation. An existing profile
without its marker reports `initializationMissing`; workspaces without a profile report
`profileMissing`. Duplicate profiles and unavailable authority are separate outcomes.
There is no legacy marker backfill, arbitrary workspace adoption, membership resurrection, or
category replenishment. The initialization marker remains provenance, never active selection.

## Creation and recovery

The operation validates the name, freezes IDs/defaults and records the attempt before Jazz writes.
Loading a journal invokes read-only reconciliation and never automatically replays creation.
Explicit creation/retry invokes persistence directly: validate payload → shared reconciliation →
matching/conflict/profile-unavailable result or transaction. This is one preflight read pass;
there is no separate duplicate hydration pass.

The transaction owns open → read → guarded eligibility → staging → commit → local settlement,
with rollback, cancellation and shutdown draining. Transaction-time reads remain necessary because
preflight data can change. Matching attempts return their existing workspace; inconsistent records
are not upserted over user changes. Bootstrap also creates its profile/initialization marker atomically.

`CreationResult` is a discriminated union: complete requires record/workspace and local settlement;
recovered requires its record; invalid/editing have no record; failures require diagnostics;
unresolved results require unresolved settlement. Interrupted outcomes preserve the available record
and actual settlement. UI reads a workspace only from a complete result.

## Selected-workspace integrity

Integrity checks profile/membership consistency, not categories. A suspected profile-link repair
requires authoritative confirmation and current owner/admin authority, then uses its own transaction
with reassessment and settlement. Attribution-only partial results remain finance-usable. Category
repair, blocked-partial branches and legacy backfill are absent. Required categories are created at
workspace creation; transaction forms retain their normal category validation.

## Shared selection application handoff

The application owns the selection attachment and transfer mutation owner as siblings for the
whole application lifetime. The existing coordinator continues to own startup, creation,
navigation, and selected bank/integrity resources. A finite drain join is an application child
for one library drain request; it never owns or recreates the two resource owners it waits for.

```mermaid
flowchart TD
  Application[Application readiness] --> Attachment[Selection attachment]
  Attachment --> Selection[Shared selection actor]
  Application --> Transfers[Transfer mutation owner]
  Application --> Join[Finite workspace drain join]
  Application --> Coordinator[Workspace coordinator]
  Coordinator --> Startup[Startup]
  Coordinator --> Creation[Creation]
  Coordinator --> Navigation[Navigation]
  Coordinator --> Resources[Selected bank and integrity resources]
  Selection -- invalidate and request drain --> Application
  Join -- exact drain command --> Transfers
  Join -- exact drain command --> Resources
  Resources -- finite output via coordinator and application --> Join
  Transfers -- correlated finite response --> Join
  Join -- combined outcome --> Application
  Application -- exact acknowledgement --> Selection
```

### Binding and observation protocol

Each coordinator attachment receives a fresh selection attachment token and increasing revision,
even if the SDK retains the same database client after recovery. The application waits for the
selection attachment's release and coordinator closure before installing another attachment.
The selection wrapper stays invoked across SDK retry/recovery; detach closes its current fixed
selection child, without stopping a child that is still requesting cleanup.

Bootstrap sends one typed readiness observation with its exact attachment identity to the
application. The application rejects old attachments, forwards accepted observations to the
coordinator, and supplies target-specific facts to shared selection. It is the single ordering
boundary; two unrelated Svelte effects must not independently drive old and new selection policy.
Use a fresh selection attempt on target changes and a monotonically increasing observation
generation within the attachment. Overflow fails closed; counters must not wrap.

The explicit URL target determines selection intent. Malformed or conflicting scope cannot select
another workspace. An unscoped management/identity route suspends selection and drains any old
lease without ending creation, startup, or navigation. No automatic first-workspace selection is
added. Available local membership for the exact user/workspace supplies target access independently
of directory loading, absence, or failure. Missing/loading membership is unknown, failed membership
observation is failed, mismatched membership is denied, and an unavailable session is unavailable.
Directory records remain chooser facts and never establish or revoke target authorization.

### Lease and transfer request protocol

On a current selected report, the application binds transfer scope using
`transferScopeForWorkspaceLease` for binding/workspace and an application-lifetime monotonic
generation, then publishes that exact lease to the coordinator. The generation cannot reset with
a new attachment: the long-lived transfer owner rejects generations older than its last binding. Equivalent
selected reports retain existing owners; they do not rebind/reset transfer outcome evidence.
The coordinator creates bank/integrity resources with the supplied lease after their existing
initialization prerequisites. It stops issuing temporary host leases. Its native directory-based
selection verdict is replaced by shared selection status, while membership and bank credential
permissions retain their existing domain checks.

Transfer eligibility must not depend on bank resource acquisition, profile initialization, or a
nonempty workspace directory. Both transfer integrations provide a scope-capture capability bound
to their original database dependency. The request actor captures the current lease when it is
created, before submitting or waiting. Creation and link/unlink/delete callers currently invoke
that request actor immediately from the operation transition; retain this ordering. If preparation
is later moved ahead of that invocation, capture must move to the original operation transition.
Validate the captured database, identity, and requested workspace against the published lease.
Copy the scope fields into the immutable request; do not look up scope again in the submit action.

The application accepts a request only while that exact lease remains published and its binding,
workspace, epoch, original database and identity are current. It rejects requests while invalidated,
draining, recovering, closing, or failed with an existing not-started operation result. Export/reuse
the transfer owner's rejection classification rather than duplicating its result union. Do not
attach the latest scope to an old request. Cancellation continues to reach the original owner.
Remove production `TRANSFER_SCOPE_CHANGED` forwarding only when both callers use scoped requests.

### Drain, recovery, and failure protocol

`WORKSPACE_SCOPE_INVALIDATED` immediately clears published capabilities and the coordinator lease.
This precedes the separately delivered drain request, so new transfer requests must already be
rejected in that interval. On `WORKSPACE_DRAIN_REQUESTED`, capture the old resource actor and start
one drain join. If it already completed independently, forward its actual saved finite output for
the same lease. No acquired resource means the join's resource leg is released; public actor status
alone never supplies that evidence. The coordinator forwards actual completion or a correlated
crash while retaining its own existing cleanup classification. Never stop the join to replace it.

The application acknowledges released evidence with `DRAINED`, known released failure with
`DRAIN_FAILED: released`, and uncertainty with `DRAIN_FAILED: unresolved`. A known released failure
requires explicit retry and fresh observations. An unresolved result enters an explicit cleanup
failure state; it cannot install another attachment, certify clean shutdown, retry the SDK, or
restore identity. Unexpected join/selection/transfer-owner errors take that same conservative path
and continue cleanup of surviving owners. Stale child errors and drain responses cannot affect a
replacement. Selection failure must be visible through existing readiness error presentation.

Retry and identity restoration wait for coordinator closure, selection attachment release, and
the finite join result before issuing their SDK operation. Whole-application shutdown drains
selection before terminating the transfer owner, so the owner remains available for its scoped
acknowledgement. Retain existing startup/observer cleanup and recovery/shutdown priority. These
barriers must be explicit machine states/guards, not a pair of mirrored completion booleans.

### Implementation and review sequence

The coordinated implementation batch touches application readiness, workspace readiness, Bootstrap,
the transfer request actor, both transfer integration components, and the owner's shared rejection
classification. A small typed observation adapter may be separate if needed; it must only map facts,
not become another owner or hide orchestration. No schema, localized string, CSS, or UI redesign is
part of this batch. Show the implementation before updating or running its tests.

After implementation review, update application/coordinator fixtures to speak the public
selection/lease/resource protocols. Verify local access with an empty/loading/failed directory,
transfers before bank initialization, equivalent observations, A -> B -> A stale requests, access
revocation between invalidation and drain request, both cleanup orders, independent completion,
unresolved outcomes, recovery with a retained client, attachment replacement, stale errors, and
shutdown while draining. Browser coverage must include workspace switching with held bank/transfer
work, ordinary transfer operations, creation surviving selection changes, and identity recovery.
The original 39 drain-join unit cases have been extended to 47 cases covering captured transfer
scope, absent/preclosed owners, and retained finite evidence. Application and caller verification
also covers the integrated handoff; the current results and qualification limits are recorded below.

## Completion status

Shared-selection adoption is wired into the application, coordinator, and both transfer integrations.
The application owns attachment replacement and exact drain acknowledgement; the coordinator consumes
shared leases and forwards actual finite resource outputs. Request actors capture scope at creation.
SDK retry/recovery waits for both coordinator closure and shared selection release. Unknown cleanup
enters an explicit failure state and cannot certify clean shutdown or issue another identity change.
A selected library lease that was invalidated before publication has no acquired transfer scope;
the join accepts that absence explicitly. Already-closed/crashed transfer owners contribute finite
release/unresolved evidence rather than receiving a command they can no longer acknowledge.

After implementation review, the shared selection handoff passes 191 focused unit cases across six
files, including 73 application cases. Coordinator fixtures run real shared selection and its public
lease/drain protocol; request and transaction fixtures capture the original scope. The application
now waits for the coordinator's actual finite onDone output, treating its terminal-entry closing
notice as informational. A closing notice alone cannot release an SDK retry/recovery barrier.
The join consumes preclosed resource evidence as input, avoiding a late send to an immediately
completed join. Full source/service-worker and browser-test types pass. The corrected final browser
run passes all 16 focused scenarios: identity recovery/sign-in, bank cancellation/retention,
workspace selector/filter/revocation/creation-survival, readiness/reload, transfer link/unlink/delete,
and offline/cross-currency transfer creation. The final server log has no stopped-actor warnings.
Five production cold-start/remote-boundary checks now pass: cold offline and unanswered remote
reads/saves, an already negotiated connection ceasing to answer, later authority rejection, and bank
history across cold restarts without provider fetches. Real held-write switching passes for bank
imports and transfers; held bank-write recovery passes. A cancellation after settled bank imports
now reports clean release, while unresolved settlement remains unresolved; two regressions cover it.
The focused bank/application/coordinator/join rerun passes 216 cases and source/browser types pass.

The transfer-recovery blocker is corrected locally by the user-approved acyclic insertion policy.
New manual transactions derive insertion authority from existing account/workspace facts, while
transfer insertion still validates both endpoints and both account grants. The factored account
predicate avoids the original stalled global wait. Marker updates and other read/update/delete
restrictions remain enforced. Authorized new manual orphan markers are explicitly an application
integrity boundary; provider inserts do not receive that exception. No schema migration or transaction
splitting is introduced. The real held-write recovery regression now passes with the rows retained,
alongside cross-currency creation, linking/unlinking and both deletion choices.

See the [adoption design](../008-actor-orchestration/integration/local-first-workspace-selection-plan.md) and
[permission investigation](../010-transfer-linking/transfer-creation-permission-investigation.md) for the approved
boundary and qualification. The 102-case full-policy suite, all 21 focused browser scenarios,
and source/service-worker/browser types pass. The stronger error-free recovery assertion also
passes with records retained. Refreshed green CI remains a merge gate.

Reviewed focused checks cover creation, recovery, offline behavior, isolation, URL/history scope,
authorization, stale reports, input/filter reset, accessible announcements and resource cleanup.
Latest cleanup increments passed their relevant unit/browser and static checks; this is not a claim
that a final full application/PWA suite was rerun after every increment. See validation commands in
[quickstart.md](quickstart.md).

Sharing/capability administration, invitations, ownership changes, departure, archive and account
merge are future work. Keep their approved decisions in the specification. Bank, generic-form, application/session and diagnostics follow-through are recorded in
[008 tasks](../008-actor-orchestration/tasks.md) and the [final ownership map](../008-actor-orchestration/architecture.md).
They were separately resumed by the user; completing the workspace feature alone did not authorize them.

## Workspace session recovery and automatic selection

Unscoped sign-in and finance entry no longer require a choice before navigation works.
The navigation chart keeps explicit scopes and legacy transaction ownership intact.
For multiple accessible workspaces it follows `resolvingDefault` (one local profile
read) -> `choosingDefault` (guarded preference/fallback) -> `navigating`. A sole
workspace needs no profile read. The fallback sorts stable workspace IDs; labels and
personal/business kind do not determine selection. Empty-catalog route intent survives
late arrival of one or several workspaces. Identity/route changes cancel preference
resolution, and navigation failure retains the existing retry path. Directory rows
choose a requested scope; the coordinator still establishes its authorization.

Extend the existing alpha.60 package patch so a joining browser tab supplies its fresh
self-signed proof to native peer admission. Match the retained runtime’s application,
claimed author and replica identity, and keep native signature/expiry verification.
Do not change persistence encodings, clear browser data, or bypass permissions. Patch
both the module and the shipped broker bundle used in production.

Implementation review precedes automated tests under AGENTS.md. Affected coverage:
`workspace-navigation.test.ts`, readiness/application-readiness navigation fixtures,
`tests/authentication.e2e.ts` (multiple-workspace sign-in), and navigation browser flows.
SDK regression coverage must retain a worker beyond its opening proof expiry, attach
with a fresh same-identity proof, and reject expired, mismatched-author and wrong-app
proofs. Run browser checks with disposable storage after approval; production reads
identified the failure but do not prove the patch correct.

Review checklist:

- [x] Prepare the credential-admission patch and automatic selection machine.
- [x] Preserve explicit scopes and existing authorization checks.
- [x] Review implementation before adding/running tests (user approved).
- [x] Update affected fixtures and add fresh/expired/mismatched-proof regressions.
- [x] Verify multi-workspace sign-in, partial discovery, linking/remapping and idempotent sync in disposable browser storage; verify expiry recovery against real native proof admission.
- [ ] Deploy and verify production recovery.

The same production recovery review also includes the reported missing SimpleFIN
discovery list after reconnection. `checkingDiscovery` rejects only an errors-only
response; `discovering` returns usable account summaries through the existing
`partial` result when provider errors accompany them. The parent already retains
partial discovery results and rebuilds mapping controls. Existing localized partial
status is reused; discovery does not import transactions or persist sync history.
Review impact: `bank-sync/operation.test.ts`, the parent `index.test.ts`, and
`tests/bank-sync.e2e.ts` need mixed accounts/errors and errors-only coverage after
implementation approval. The passkey-enabled user's live failure remains unverified;
the connected diagnostic browser lacks that passkey.

Validation on the current production base (`2cfba58`): 187 focused unit tests
passed, including real WASM signature/expiry admission and mismatched proof rejection.
Four Playwright flows passed: multi-workspace sign-in, partial discovery, normal
account creation/idempotent import, and existing-account linking/remapping.
Application/test type checks and focused formatting checks passed. No real bank
credential was decrypted or provider request initiated by the agent. The live
passkey-enabled browser still requires user verification after release.

The local production bundle also builds successfully. The Vercel deployment manifest
excludes local build/test artifacts and environment files via `.vercelignore`.
Production deployment and verification remain pending review.
