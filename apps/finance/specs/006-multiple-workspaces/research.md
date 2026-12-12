# Workspace research: retained SDK findings

For the current account-sharing investigation, see [the December 2026 findings](#account-sharing-investigation-december-2026)
below. The alpha.59/v5 findings in this first section are historical.

Version boundary: installed `jazz-tools@2.0.0-alpha.59` and `xstate@5.33.2`.
These findings came from installed executable JavaScript/declarations and application code.
Recheck the installed source when upgrading. Product decisions belong in [spec.md](spec.md),
current implementation in [plan.md](plan.md); superseded implementation proposals are omitted.

## Jazz constraints

Paths below are relative to `node_modules/jazz-tools/`.

- `dist/classic-api.js`: Classic Group/invite exports are throwing removal stubs. Their presence
  in exports does not establish a usable v2 invitation API. Future sharing needs its own admission design.
- `dist/permissions/index.js`: table select/insert/update/delete rules compile to row policies;
  updates have old/new conditions. Membership and account grants are authorization inputs, not URL
  selection. Policy compilation alone does not prove server acceptance or every revocation transition.
- `dist/runtime/client.js`: `LocalFirst` includes cached/pending data. `Remote` waits for authority
  and excludes pending local writes. `LocalFirstUnlessEmpty` may wait for remote data while connected
  or connecting, but can return an empty local result offline, unconfigured or after connection failure.
  Empty local data cannot establish first use or globally complete workspace membership.
- `dist/runtime/db.js` and `dist/runtime/client.js`: explicit transaction handles support keeping one
  transaction across machine-owned read/check/stage/commit/rollback states. Preserve transaction-time
  invariant checks. Ordinary mergeable transactions do not establish globally serialized last-owner
  or uniqueness rules across clients.
- The write handle has separate local/global waits. Local settlement is durability, not server-approved
  sharing. Stopping an actor or losing connectivity does not undo an issued write. Future online-only
  access administration needs an actual authoritative protocol, not merely a global wait after local
  application.
- Caller-supplied insert IDs support stable attempts; they do not establish safe blind replay or upsert
  idempotency. Journal first, reconcile IDs/relationships, and preserve subsequent user edits.
- `dist/svelte/query-subscription.svelte.js`: changing a dynamic query can mark it loading while
  retaining its prior current value. Bindings/readiness must be checked before using retained rows to
  render or authorize another workspace.

## XState constraints

Fixed children are invoked under compound owners spanning work and draining. Promise actors perform
leaf I/O; statecharts own sequential decisions, acquisition and cleanup. Stopping a promise observer
can discard its eventual result without cancelling its side effect. Keep actual transaction/journal
settlement with the resource owner. Correlate reports by binding and generation, not matching workspace
UUID alone. Use public reports and presentation selectors rather than copied private child snapshots.
The repository's [XState memory](../../.specify/memory/xstate.md) is the practical design reference.

## Boundaries still requiring research before future sharing

- Identity lookup, verification, invitation redemption, expiry and replay prevention in v2.
- Effective capabilities and narrow selected-account supporting-record visibility under row policies.
- Authoritative uniqueness, multiple-owner and last-owner rules under concurrent clients.
- Online access administration with truthful unknown outcomes and no promised offline queue.
- Revocation propagation and cached visibility on disconnected devices; no offline erasure guarantee.

Creator bootstrap and outsider-denial browser checks exercise specific current policies, not all of
those future transitions. No trusted v2 invitation primitive, global serialization guarantee, or
remote cache-erasure mechanism was established by this research.

## Account-sharing investigation, December 2026

Source baseline: fetched `origin/main`, `1cca00ce`, reviewed 2026-12-11.
Research findings below informed the approved native-Jazz/staged-sharing amendment
in [spec D33](spec.md#d33-approved--native-jazz-alignment-and-staged-sharing-2026-12-11).
They are not implementation or native qualification; the amended spec/plan take
precedence over earlier proposals. Current manifests pin Jazz `2.0.0-beta.7` and XState
`6.0.0-beta.1`; older invitation qualification records target alpha.59. No runtime
tests, migration, publication or production-data operation was performed here.

### Product requirements already decided

[Spec FR-015–037 and decisions D13–32](spec.md) already establish the direction:

- Share account means active workspace membership plus explicitly scoped account
  grants. Keep the account in its existing organization. Share workspace is a
  separate broader offer. Shared implementation across apps does not imply shared
  databases, membership or cross-app disclosure.
- Account sharing includes full history and future transactions, view/add/edit
  access including editing other authors' entries, and original attribution.
  Do not offer a read-only sharing tier. Delete, catalog management, inviting,
  delegation and revocation are independent scoped capabilities.
- Roles are live additive capability bundles; individual grants add capabilities.
  Accepted access survives the inviter's departure. Pending offers permanently
  lose validity when required inviter authority is lost, even if later restored.
- Explicit acceptance uses the recipient's login identity. Access administration
  requires authoritative online confirmation; ordinary financial work stays local
  first. Multiple accepted owners and concurrent last-owner protection are required.
- Selected-account privacy covers direct queries, related data and aggregates.
  Expose only the minimal workspace identity and necessary categories, tags,
  attribution and attachments. Entry catalogs need an explicitly authorized set.
- The [constitution](../../.specify/memory/constitution.md) and MVP FR-058 require
  reconciliation with these future rules before sharing is enabled. Existing
  fixed roles, viewer rules and single-owner storage are not that reconciliation.
  Provider credentials stay private to their connecting user; sharing finance
  records does not authorize credential/key distribution.

### Current implementation and concrete gaps

| Area | Evidence on main | Consequence |
| --- | --- | --- |
| Workspace foundation | Root `specs/003-shared-workspaces/spec.md`; Finance `worker-identity-controls.ts` uses shared startup; `worker-forms.ts` uses shared resource owner | Reuse initialization, selection, leases, invalidation and draining. The earlier extraction plan is substantially delivered. |
| Client invitations | Local First public `workspace/invitations/contracts` and `workflow` exports | Reuse operation correlation, secret cleanup, cancellation and unknown-settlement handling. Finance has no invitation consumer or endpoint under `src`. |
| Authority invitations | Local First `contracts/workspace-invitation-authority.ts` and `machines/workspaces/invitation-authority.ts` | Existing model carries a role, membership and consumption/evidence. It has no current inviter-authority evidence, scoped offer or capability/delegation decision. Extend the existing owner through reviewed contracts; do not hide these decisions inside storage leaves. |
| Existing-member redemption | Authority machine returns `alreadyMember` for an existing workspace membership before staging a grant | Sharing a second account with an existing collaborator must still add the offered scope. Membership existence is not evidence that this offer was accepted. Reconcile by recipient and operation/offer evidence. |
| Backend admission | `backend/jazz/invitation-authority.ts` calls `forReqUser` and opens a serializable transaction | Current documented `forReqUser` enforces caller permissions; private invitations/evidence and new memberships are deliberately unavailable to invitees. Qualify verified identity plus a narrowly controlled attributed backend authority boundary. Never loosen client policies to make redemption work. |
| Finance authorization | `domain/organization-permissions.ts` and `permissions.ts` branch on owner/admin/member/viewer; `schema/accounts.ts` stores read/write plus canDelete | Replace fixed-role feature decisions with effective scoped capabilities and matching enforced policies. Separate transaction edit from account-settings edit: current account updates reuse account-write authority. |
| Privacy | Category/tag and batch-template reads admit organization members; profile reads admit shared-workspace profiles | Selected-account collaboration currently exposes more than FR-015 permits. Audit every table, relation, search and aggregate, not just accounts/transactions. Row policies cannot redact individual profile/workspace columns; split sensitive fields where needed. |
| Ownership | `schema/identity.ts` has `organizations.ownerId`; membership insertion allows that identity to bootstrap owner access; admins can update/delete memberships | Design accepted ownership and last-owner enforcement, and retire creator-based re-entry authority. Removing an owner must not leave a bootstrap path that restores their access. Preserve historical creator provenance separately. |

### Recommended reusable boundary

Local First should own shared offer/access lifecycle behavior: issuance,
acceptance, expiry/cancellation, authenticated reconciliation, membership/grant
change orchestration, truthful settlement and invalidation of selected resources.
Reuse its existing invitation, transaction custody and workspace owners.

Define neutral subject/workspace/resource scope and operation identifiers, with
app-defined typed capability identifiers and role bundles. Use native Jazz declarative policies and permission advice through thin adapters
where applicable. Capabilities describe the app action/scope matrix; do not build
a parallel JavaScript authorization engine by default. The approved first release
uses fixed bundles and owner-initiated account offers, with editable bundles,
individual capability grants and delegation deferred. First prove the exact native
policy query shapes, then choose small supported schema/policy bindings.
Do not introduce a universal schema or new authorization dependency by default.

Finance retains financial schemas, account and transaction capability definitions,
related-record visibility, catalog-entry scope, transfer rules, attribution,
provider-secret isolation, routing and financial resource cleanup. DUI owns
generic controls; Local First can own reusable sharing presentation contracts;
Finance supplies account terminology and scope choices. A thin HTTP host binds
the existing Finance backend/session to the shared authority statechart.

Proposed storage responsibilities, subject to policy qualification: accepted
memberships and ownership, fixed role assignments and account scope grants, private
invitation/ownership offers, and immutable redemption operation evidence. Store
only code digests in private invitation records; keep bearer codes transient.
Use authenticated status projection for uncertain responses instead of automatic
replay. An existing membership must not short-circuit a new scoped grant.

Authority loss needs durable invalidation or an equivalent monotonic authority
revision binding. Checking only the inviter's current permissions at acceptance
would incorrectly revive an offer after loss and restoration. Accepted recipient
grants must not depend on the inviter's future membership.

### Native API research and qualification boundary

The current [Jazz invitation recipe](https://jazz.tools/docs/recipes/access-control/invite-links)
uses private invitation rows and an authenticated backend serializable transaction
to check and consume an invitation with its membership write. Its attributed
backend uses backend privileges while preserving the verified caller as author.
This is the supported architectural starting point, not a complete Finance design:
the recipe does not implement Finance's scopes, permanent offer invalidation,
explicit acceptance UI or ownership invariants.

[Device-account documentation](https://jazz.tools/docs/setup/auth/device-accounts)
distinguishes permission-scoped `forReqUser` from privileged `withAttribution`.
Sharing should follow the already-approved login-identity requirement; do not
silently admit transient device identities to privileged sharing operations.
[Declarative permissions](https://jazz.tools/docs/schemas/policies) enforce row
access server-side and require separate tables for different column visibility.
The exact beta.7 published APIs, existing repository patch and native permission
behavior must be checked before implementation; no new SDK patch is proposed.

Local First's retained `workspaces/invitations/native-storage.md` explicitly leaves
coherent authority reads, full redemption and concurrent consumption unqualified.
Its old machine/mock counts and alpha.59 policy checks do not establish beta.7
end-to-end behavior. Qualify current supported APIs with independent identities
and authority sessions before claiming readiness.

### Work to start, in dependency order

1. **Capability and privacy design.** Amend the existing feature's data model and
   contracts with exact capability names, initial live role bundles, grant and
   delegation authority, ownership rules and a table-by-table read/write matrix.
   Align the constitution/MVP. Specify entry category/tag availability and minimal
   author/workspace identity. Preserve existing data and restore isolation.
2. **Authority feasibility slice.** Review a shared statechart and native adapter
   against beta.7. Prove authenticated privileged admission, complete transactional
   reads, atomic membership/grant/offer/evidence updates, conflict handling and
   authenticated status reconciliation. Test single-use races, duplicate offers
   and existing-member account additions. Keep this disposable until qualified.
3. **Finance policy and migration slice.** Implement accepted ownership and scoped
   capabilities with additive migration of existing owners/roles/grants. Prevent
   direct client administration from bypassing online confirmation and last-owner
   rules. Preserve account IDs, finance history, backups and credential privacy.
4. **Shared workflow slice.** Extend the current invitation owner for scoped
   offers/current authority, issuance/revocation and existing-member grants. Model
   cancellation, identity replacement, authoritative refusal and unknown settlement.
   Reuse current workspace lease invalidation; do not create a second selector.
5. **Finance vertical slice.** Share account → review offer → sign in/explicitly
   accept → selected account appears → add/edit transactions → revoke/leave.
   UI follows verified permissions. Recommend owner-initiated offers first; keep
   delegation controls out of the first UI while enforcing the full policy model.
6. **Reuse and release qualification.** Exercise the same shared public workflows
   in a non-finance fixture and preserve both real consumers' startup/resource
   behavior. Prove direct-query privacy including files, catalogs, attribution,
   search and balances; forged grants; transfer boundaries; concurrent owner
   removals; inviter loss/restoration; late results; lost responses; offline edits
   and reconnect rejection. Do not promise deletion of previously downloaded data.

Outstanding product choices: exact initial fixed bundles and protected owner powers;
future delegation and editable-role administration (deferred from the first sharing release); invitation delivery (link/email), intended
recipient binding, expiry and decline behavior; entry catalog allocation; and
rejoining/in-flight-write behavior. Link-based single-use expiring offers are a
reasonable first proposal, not a newly approved requirement. No new product copy
or visual direction is selected by this report. Current delivery scope is recorded
in spec D33; proposals in this investigation do not override that amendment.

### Latest published Jazz follow-up

Checked the live npm registry and published beta.7/beta.9 package contents on
2026-12-11. The registry's `latest` tag is **2.0.0-beta.9**, published
2026-12-09T17:45:41.508Z. Beta.8 was published December 7; the repo's beta.7
was published December 1. Search-engine npm snippets were stale (beta.5), so
the live registry was used for version selection. Packages were downloaded and
extracted only under `/private/tmp`; no dependency was installed or upgraded.

Relevant upstream changes:

- [Beta.8](https://github.com/garden-co/jazz/releases/tag/v2.0.0-beta.8)
  fixes encrypted-space key delivery when adding a member in the space-creation
  transaction, and prevents one undeliverable member from blocking the rest.
  It also improves Vercel handover reliability, startup and browser download size.
- [Beta.9](https://github.com/garden-co/jazz/releases/tag/v2.0.0-beta.9)
  fixes multi-tab writes to latest-only tables and delayed Vercel handovers.
  These matter to concurrent account administration and Finance's Vercel host,
  although they do not themselves prove Finance's native sharing invariants.
- Native encrypted-space membership and key rotation already existed in beta.7.
  Beta.9 improves that implementation and diagnostics: its published encryption
  declarations add `DeliveryOutcome.failures`, `undeliverable-member` reports,
  a rotation-timeout code and partial device-removal outcomes. Evaluate these
  native APIs before designing any custom key-distribution machinery.
- Native cursor pagination and backend history truncation arrived in beta.8.
  Pagination can help long shared histories later; truncation is retention tooling,
  not member revocation or erasure of copies already downloaded. Neither is needed
  to start sharing.

Published declaration comparison: beta.7 and beta.9 have byte-identical
`dist/runtime/db.d.ts`, `dist/permissions/dsl.d.ts` and
`dist/permissions/types.d.ts`. Backend declarations retain the same
`forReqUser`, `withAttribution` and serializable transaction boundary; the main
new backend operation is `truncateHistory`. No turnkey scoped capability model,
Finance invitation administration or last-owner protection was found in these
changes. The application-specific policy work above therefore remains necessary.

Important design option: if end-to-end encryption is desired, investigate native
account-sized encryption spaces before fixing schema boundaries. A single
workspace-wide key would undermine selected-account cryptographic separation:
all space members receive the keys, even when extra row predicates restrict sync.
Do not equate encrypted-space membership with Finance collaboration capabilities.
Native membership-management permissions also need review against Finance's
separate edit, invite and delegation powers. New-member key delivery can require
an existing key-holding device online, and the backend cannot rotate keys.
See [sharing and keys](https://jazz.tools/docs/e2ee/sharing-and-keys) and
[encryption limits](https://jazz.tools/docs/e2ee/limits). Encryption remains a
separate scope decision; this does not authorize replacing the approved
passkey-protected provider-credential design with shared space keys.

Revised recommendation: **qualify beta.9 as the sharing baseline before building
new SDK integration**, while retaining the capability/privacy design as the first
product deliverable. Do not build around old alpha limitations or implement key
delivery/rotation that Jazz already provides. Check our existing beta.7 patch
against upstream before an upgrade: beta.9's published context declarations still
lack our `browserWorkerHost` addition, so release compatibility notes alone do
not qualify our dedicated-worker/extension topology. No new patch is proposed.

Upstream says beta.7→8→9 needs no application API changes, but using cursor queries
requires upgrading servers/replicas first, and history truncation prevents rollback
to beta.7. Beta.9 retains a known Node E2EE `keys.deliver()` wait-until-reconnect
issue. Qualification should cover our patched worker topology, independent-user
authorization/concurrency, multi-tab writes, Vercel handover and any chosen E2EE
device/key lifecycle. This follow-up is source/release research, not runtime proof.
