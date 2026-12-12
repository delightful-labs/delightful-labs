# Workspace data model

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

### Account catalog boundary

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
