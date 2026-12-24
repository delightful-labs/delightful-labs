# Workspace data model

The [December 15 shared-definition proposal](#shared-definitions-and-account-availability-proposal-2026-12-15)
replaces the earlier account-owned classification target. It is design work, not
the schema currently implemented on PR #65. Product behavior is owned by
[the specification amendment](spec.md#shared-categorytag-definitions-amendment-2026-12-15).

## Jazz entities

- **Organization**: UUID, name, kind, defaultCurrency and ownerId. Names are trimmed/nonblank and may
  repeat. Existing personal/business enum values are storage compatibility values, not access or
  selection policy. `ownerId` is not the future multiple-owner set.
- **Organization member**: attempt-stable ID, organizationId, userId, profileId, owner role and all-account
  access for creation. Active membership/account scope remains necessary independently of URL selection.
- **Profile**: one existing login profile reused across additional workspaces. Creation never replaces
  its name/avatar. Optional `initialWorkspaceId` records initialization provenance, not a home workspace.
- **Category**: attempt-stable ID derived from workspace ID and stable seed kind/key; localized name,
  kind and isSystem. `src/lib/domain/workspace-defaults.ts` is the authoritative starter definition.
  Required and optional starters are seeded only on creation; later default edits do not rewrite or
  replenish existing catalogs. Workspace integrity does not check or repair categories.

## Initialization marker

First-use bootstrap writes profile, marker, organization, membership and categories in one local
transaction. Startup can accept a warm marker even when its original workspace is inaccessible.
Absent marker requires authoritative discovery; only no profiles/no accessible workspaces allows
bootstrap. Existing profiles without markers are unavailable, not backfilled or re-adopted. Losing
membership never authorizes recreation of a workspace or membership.

## Device-local creation journal

IndexedDB stores one pending slot keyed by app ID, server URL and authenticated user. Its frozen,
validated payload contains workspace/member/category IDs, the existing profile reference, name,
currency, kind, complete category seeds and identity/environment binding. It contains no transaction
input or provider credential. Lifecycle belongs in actor states, not a persisted phase flag.

The journal is written before Jazz creation. Atomic compare-and-write rejects a different competing
tab payload. Retry reloads the slot; Create another clears only the matching completed attempt and
permits a new ID. Reload reconciles without replaying writes. Retries retain original IDs/defaults.

## Reconciliation and atomicity

A single preflight checks profile, workspace, membership and categories. Matching records return the
existing workspace, absent records permit the same attempt, and inconsistent records yield conflict.
Reconciliation tolerates later display-name/category edits and optional-starter removal without
reseeding. Required creation records and authority relationships still have to match.

Transaction reads repeat atomic eligibility checks after acquisition; preflight is not a write lock.
One commit creates the complete new workspace, including the profile/marker only during bootstrap.
Stable IDs do not authorize blind inserts over existing records, imply global serialization, or prove
remote acceptance. Failed/unknown settlement never silently generates a replacement attempt.

## Target sharing model: native Jazz (2026-12-11)

This section describes the next design, not existing schema or an approved data
migration. [Current scope](spec.md#current-sharing-delivery-scope-2026-12-11) governs
which administration features ship first. Preserve all existing workspace/account
IDs, money, history, files and provider provenance.

| Responsibility                   | Native representation and invariant                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace membership             | App-owned membership relation to the authenticated Jazz account. Membership alone grants no selected-account finance access.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Ownership                        | Accepted owner memberships or a reviewed ownership relation; several owners are possible. Pending offers are not owners. Qualify last-owner protection in a serializable transaction and remove creator-based re-entry. Existing ownerId requires an additive compatibility plan and must not remain a competing authority source.                                                                                                                                                                                                                                                                                                                      |
| Fixed role bundles               | App-defined native role values/policy helpers plus explicit account scope implement the reviewed action matrix. The initial collaborator bundle includes view/add/edit/delete for transactions in granted accounts, including other authors' transactions (D34), and category/tag creation, renaming and deletion throughout each granted account's catalog (D36, D38–39). Account-settings access is off by default and requires explicit owner opt-in through a predefined bundle variant (D37); access administration remains owner-only. No editable role-definition tables or arbitrary individual capability-grant tables are required initially. |
| Selected-account grants          | Explicit organization/account/recipient relationships; acceptance adds the offered scope without replacing unrelated grants or an existing membership. Native policies check membership and scope together.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Supporting records               | Relation-backed read policies expose only required transaction categories/tags, authorized entry catalogs, attribution and attachments. Separate private fields into separately protected rows where whole-row visibility would disclose unrelated data.                                                                                                                                                                                                                                                                                                                                                                                                |
| Invitations and ownership offers | Private app-owned offer records with offered scope/bundle, inviter identity, seven-day validity from authority-confirmed issuance, revocation, code digest and single-use consumption evidence. Owners copy links for external sharing; the first signed-in holder explicitly accepting wins (D40–42). Codes are transient URL-fragment/request material, not ordinary replicated business data.                                                                                                                                                                                                                                                        |
| Authority-loss invalidation      | Native authority-transaction updates must durably invalidate affected pending offers, or use a reviewed monotonic authority binding. Loss/restoration must not revive an offer. Accepted grants never require the inviter to remain authorized.                                                                                                                                                                                                                                                                                                                                                                                                         |
| Redemption evidence              | Non-secret, authenticated-recipient/operation-scoped evidence written atomically with grants and consumption. Return only bounded status projections; do not expose private digests or transaction handles.                                                                                                                                                                                                                                                                                                                                                                                                                                             |

Use supported native serializable transactions for acceptance and concurrent
ownership/access administration. All participating checks and writes must share
the transaction's coherent authority observation; qualify absence and conflicts.
Native IDs and optimistic completion are not uniqueness or acceptance guarantees.
No new application transaction service or general permission cache is mandated.

The initial sharing release keeps the current encryption model (D35). E2EE of
shared finance records is a separately scoped future decision. If selected, use native encrypted
spaces/membership/key lifecycle and validate account-level separation; a workspace
key must not become a path to decrypt ungranted accounts. E2EE membership is not
Finance's action permission model. It does not replace the existing connecting-user,
passkey-protected provider-credential boundary. Schema/query/device compatibility
must be established before an encryption migration is specified.

### Native administration implementation boundary

`accountShareActions` holds private actor/operation/workspace-scoped evidence for
account revocation, workspace departure, member removal and offer revocation.
It records exact command scope for authenticated reconciliation. Reusing an
operation identity with changed intent is denied; missing evidence stays
unresolved and does not authorize automatic replay. These rows, private offers
and redemption evidence are excluded from financial archive exports.

`organizations.initialMembershipId` is immutable bootstrap provenance, populated
by current private creation and restore staging. Only that original membership
ID may be inserted by the client; live grants, member removal and role changes
are backend administration. Native deleted IDs cannot be reused, so creator
provenance cannot restore a removed owner's access. The additive migration gives
existing workspaces a null reservation while preserving their current accepted
memberships. Older client versions must update before creating new workspaces;
new creation and restore owners set the reservation without rewriting stored
creation journal payloads. Restore regenerates this destination reference rather
than importing authority from an archive. Self-owned profile linkage remains an
ordinary local edit; native policy keeps its role, scope and identity unchanged.

The pinned beta.9 core permission compiler does not support the attempted
negative membership predicate with a correlated `id != checkedRow.id`; the
immutable reference uses supported native equality instead. No SDK patch or
second ownership service is introduced.

## Shared definitions and account availability proposal (2026-12-15)

### Recommended representation

Keep the workspace as the tenancy boundary. Keep categories/tags as ordinary
shared definitions and transactions/assignments as their existing ID references.
Add two concrete native relationship tables rather than a generic catalog entity:

```text
categories
  id, organizationId, name, kind, isSystem, archivedAt
  deleted                           existing retirement compatibility
  initialAvailabilityId?            immutable first-link reservation; see below

tags
  id, organizationId, name, kind, categoryId?, archivedAt
  initialAvailabilityId?            immutable first-link reservation; see below

accountCategories
  id, organizationId, accountId, categoryId

accountTags
  id, organizationId, accountId, tagId
```

Each foreign UUID has an explicit `s.rel`; accounts expose reverse relations to
the two link tables. Definitions also expose their reverse availability and
history relations. Current domain models have no `catalogAccountId`, account
`catalogScope`, name identity, per-account name override, copied definition or
stored workspace union. Native storage temporarily retains the old nullable scope
columns as immutable migration provenance so an additive deployment cannot lose
unused account associations. New inserts leave them null; app views and v3
exports omit them. Remove them only after an authorized backfill is confirmed.
Do not add an availability flag or unlink workflow for the MVP. The owner
authorized additive checkbox selection in the existing sharing dialog on
2026-12-23; see the spec amendment. A future withdrawal of availability must not
erase historical references.

Link rows keep account IDs out of the shared definition. Read rules filter the
links themselves by account access, so sharing a definition does not disclose
other accounts that reference it. Workspace views deduplicate definitions by ID;
counts/aggregates are over the caller's readable transactions only.

Independent UUID links can be inserted concurrently without replacing a complete
account list. Duplicate observed links for the same account/definition are one
logical availability in projection; do not promise global uniqueness from local
name checks or introduce a lock/registry to enforce it. Reuse observed links when
locally known; never equate an incomplete local result with authoritative absence.

### Why an immutable first-link reference is proposed

This is an additional schema cost, not a user-facing ownership concept. A rule
that permits a link merely because its target category becomes readable through
that same link must not grant access to a guessed private definition. The tested
rule requiring existing target readability correctly refuses that attack, but
also refuses atomic creation of a new definition with its first link.

For a new definition, generate its ID and one availability-link UUID together.
Store the link UUID in `initialAvailabilityId`; insert that exact link with the
current writable account in the same transaction. Native link insertion requires:

1. A writable, matching-workspace account and a matching-workspace definition.
2. Either workspace-admin authority to reuse a definition, or a definition whose
   immutable `initialAvailabilityId` equals the new link's ID. Using an entry
   already available to the account reuses its observed link; it does not require
   another insertion. A collaborator's history-only read is not admin reuse.

Definition insertion still requires authorized workspace/account-write scope;
ordinary collaborator creation requires a non-null first-link reservation. Update
policies keep organization, kind/system identity and the reservation immutable.
Link endpoints are immutable. An existing first-link ID cannot be used to retarget
the definition to another account. The field contains no account ID and does not
confer enduring creator privileges. Legacy/admin-seeded definitions may have a
null reservation and be linked through existing admin authority.

This follows the immutable relationship-provenance pattern already used by
`organizations.initialMembershipId`; it introduces no extra actor, creation
service or second access system. The native prototype qualifies this candidate,
not an approved production schema. Do not add it without reviewing this design.
An arbitrary authorized client can still insert an unlinked definition; application
creation always writes definition and link atomically. Such an unlinked row grants
no collaborator read access and cannot confer account access. The policy is not
claimed to enforce an orphan-free database against arbitrary clients.

### Native permission design

Reuse the existing active-membership, membership-bound grant, account-write,
settings and restore predicates. Availability editing is classification work,
not permission to change account settings. The following are intended grants:

| Resource/operation            | Native rule                                                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Definition read               | Workspace admin, or availability in a readable account, or support for readable history/a readable tag.                                                                         |
| Definition create             | Authorized writer in the same workspace; normal creation atomically includes the first link. Preserve system-category/bootstrap restrictions.                                   |
| Definition rename/archive     | Workspace admin or availability through a writable account, with immutable identity/scope fields. The shared edit is intentionally visible wherever the definition is used.     |
| Availability read             | Read access to that matching account; no reverse exposure of unrelated account IDs.                                                                                             |
| Availability insert           | Account transaction-write scope, matching workspace/entry kind, and workspace-admin reuse or the immutable first-link rule.                                                     |
| Availability update/delete    | Denied in the MVP; no per-account withdrawal workflow is introduced.                                                                                                            |
| Transaction/assignment writes | Existing financial access plus valid same-workspace/kind references and new-selection eligibility; issue missing selected availability with use in the same native transaction. |
| Permanent definition delete   | Deferred for the MVP. Deny direct deletion; provide archive without a permanent-deletion UI or server operation.                                                                |

History-only/supporting read access does not itself grant management or arbitrary
republication. An admin can select any readable workspace definition and add the
selected link with its financial write. Collaborators continue to use their
authorized available entries; this amendment adds no workspace-wide discovery
for collaborators and no new cross-account availability-management control.

An archived definition remains readable through history. Existing archived
selections may be retained when editing an existing transaction according to the
current entry policy; they must not become new selections. A tag's category must
match workspace and kind. A readable tag can confer supporting-category read
without making that category selectable or granting financial access elsewhere.
Guard tag-parent changes too; availability must not authorize a guessed parent.

Implement these with named pure native policy helpers. The prototype used
explicit relation joins for correlated membership/grant checks; nested `exists`
closures and certain inherited compositions failed compiler validation. Joined
equalities must use one left-side source in each join. Preserve the real Finance
grant/member binding in integration; the prototype's smaller member/grant model
is not a replacement access policy.

### Alternatives and decision rationale

| Storage option                        | Assessment                                                                                                                                                                                                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ordinary UUID arrays on accounts      | Supported native relations, but a column is replaced as a whole and offers no per-link visibility boundary. Do not add custom merge handling.                                                                                                                  |
| UUID arrays with native `g-set` merge | Concurrent additions union correctly, verified on beta.9. They cannot remove existing membership; not a full implementation of the future availability distinction. This corrects the earlier blanket statement that arrays cannot merge concurrent additions. |
| Account-ID arrays on definitions      | Exposes the referencing-account IDs on a shared readable row and has the same merge/removal concerns.                                                                                                                                                          |
| Separate relationship rows            | Recommended: native relations, per-association write/read scope, independent additions and a representation that can later support reviewed withdrawal. Requires the explicit creation bootstrap described above.                                              |
| Shared collection entity              | Adds a second sharing/permission unit and coupled list changes without a current product requirement.                                                                                                                                                          |

### Migration and implementation boundary

Preserve any already-explicit availability, including unused entries created in
an older isolated account. Initial used-entry seeding applies where no explicit
account association exists; it must not withdraw known user-created availability.
The [concrete handoff](plan.md#existing-data-transition-before-cutover) separates
row initialization from native schema lenses and records the cutover gates.

The ordinary pre-sharing workspace data requires no definition copies. Preserve
IDs and references; establish links from each account's used categories, active
tag assignments, supporting parent categories and required system categories.
Retain archived/retired history, but do not publish unused workspace entries or
inactive unassignment records. New accounts link the workspace's required system
definitions; they do not clone them. Admin reuse supplies optional starters later.

Do not silently merge IDs by name. If any isolated copies from the earlier PR
have actually been written, their later edits may differ. Inventory those records
before choosing a compatibility migration; never collapse them on matching names,
rewrite financial history speculatively, or reset user data. Old/new-client lens
and write compatibility must be qualified before removing old fields or enabling
the new policy. Financial backup export/restore must retain/remap definitions,
availability and historical references without restoring sharing authority.

Reuse existing financial/creation transaction owners for read, assess, selected
staging, local persistence and settlement. Creating a new definition/link or
reusing one with a transaction is one native atomic write. Local-first reads and
optimistic offline writes remain usable; full browser restart/reconciliation and
authority rejection need full-app qualification, not a new background repair actor.
Bootstrap/migration must never treat an empty partial replica as missing data.

The redesign retires `account-catalog-policy.ts`'s copy plan, the first-sharing
read/copy/remap staging in `server/account-catalog.ts`, and scope-mode branching in
classification/persistence/access. First sharing grants access to already-linked
data. Shared invitation, HTTP, transaction and uncertain-settlement owners remain
shared; this Finance data model does not justify a generic collection framework
in Local First. Continue using `delightful-tags` name/ID/lifecycle rules and DUI
controls in Finance and Clipper; Finance supplies its account/category relations.

Native findings and implementation acceptance gates are in
[research.md](research.md#shared-definition-permission-validation-2026-12-15).

### Historical preview: account catalog boundary (retired)

The following records an earlier agent-created preview. The owner authorized
retiring its data compatibility; these scope fields and unpublished migrations
are removed. The shared-definition model above is the active implementation.

Categories and tags carry a nullable `catalogAccountId`; null retains the private
workspace catalog, and an account UUID identifies that account's complete catalog.
Accounts carry nullable `catalogScope: 'account'` to distinguish an isolated entry
catalog from the existing workspace catalog. Client settings edits cannot change
this operational scope. Scope is native data, not a synchronized UI selection.

Categories also have native `deleted: false` by default. Deletion retires a
non-system category with an archive timestamp while retaining its identity for
historical transactions and tags. Retired categories are absent from management
and entry choices and cannot be edited or restored. Native client physical
deletion is denied. Beta.9 permits dangling category references and cannot
compile negative-existence protection, so this avoids both data loss and an
online-only deletion workaround. Backups and first-sharing copies retain these
historical records; legacy archives without the field decode as undeleted.

Native reads permit an account catalog through that same account's read access.
Private workspace catalog reads require whole-workspace access; historical
supporting categories/tags may additionally inherit readable transaction access.
Creating/managing scoped entries requires account transaction-write access and
matching organization/account parents, independently of optional account settings.
After isolation, new transaction/category/tag references must use that account's
catalog; an owner cannot accidentally attach a hidden workspace entry instead.
Existing null-scope accounts and their transactions keep their current references.

Financial archives preserve these non-secret scope fields and remap catalog
account references during restore. Private invitation/action evidence remains
excluded. The owner approved first-sharing initialization from entries used by the account's
history plus required system categories; unused workspace entries remain private.
Only active tag assignments select workspace tags and their supporting categories
for copying. Native unassignment retains a link with `assigned = false`; that
retained link must not grant access to a private workspace tag. Inactive links in
an authorized account catalog remain readable for reassignment.
Adding nullable scope fields alone performs no copying, reset, active grant or
automatic access elevation. Tag assignments additionally carry a nullable account
reference so the pinned native policy compiler can validate both transaction and
tag scope through supported direct predicates; old null assignments remain valid
only for an account still using the workspace catalog.
