# Workspace research: retained SDK findings

For the current account-sharing investigation, see [the December 2026 findings](#account-sharing-investigation-december-2026)
below and the [December 15 shared-definition validation](#shared-definition-permission-validation-2026-12-15).
The alpha.59/v5 findings in this first section are historical.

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

| Area                       | Evidence on main                                                                                                                                            | Consequence                                                                                                                                                                                                                                                                                               |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace foundation       | Root `specs/003-shared-workspaces/spec.md`; Finance `worker-identity-controls.ts` uses shared startup; `worker-forms.ts` uses shared resource owner         | Reuse initialization, selection, leases, invalidation and draining. The earlier extraction plan is substantially delivered.                                                                                                                                                                               |
| Client invitations         | Local First public `workspace/invitations/contracts` and `workflow` exports                                                                                 | Reuse operation correlation, secret cleanup, cancellation and unknown-settlement handling. Finance has no invitation consumer or endpoint under `src`.                                                                                                                                                    |
| Authority invitations      | Local First `contracts/workspace-invitation-authority.ts` and `machines/workspaces/invitation-authority.ts`                                                 | Existing model carries a role, membership and consumption/evidence. It has no current inviter-authority evidence, scoped offer or capability/delegation decision. Extend the existing owner through reviewed contracts; do not hide these decisions inside storage leaves.                                |
| Existing-member redemption | Authority machine returns `alreadyMember` for an existing workspace membership before staging a grant                                                       | Sharing a second account with an existing collaborator must still add the offered scope. Membership existence is not evidence that this offer was accepted. Reconcile by recipient and operation/offer evidence.                                                                                          |
| Backend admission          | `backend/jazz/invitation-authority.ts` calls `forReqUser` and opens a serializable transaction                                                              | Current documented `forReqUser` enforces caller permissions; private invitations/evidence and new memberships are deliberately unavailable to invitees. Qualify verified identity plus a narrowly controlled attributed backend authority boundary. Never loosen client policies to make redemption work. |
| Finance authorization      | `domain/organization-permissions.ts` and `permissions.ts` branch on owner/admin/member/viewer; `schema/accounts.ts` stores read/write plus canDelete        | Replace fixed-role feature decisions with effective scoped capabilities and matching enforced policies. Separate transaction edit from account-settings edit: current account updates reuse account-write authority.                                                                                      |
| Privacy                    | Category/tag and batch-template reads admit organization members; profile reads admit shared-workspace profiles                                             | Selected-account collaboration currently exposes more than FR-015 permits. Audit every table, relation, search and aggregate, not just accounts/transactions. Row policies cannot redact individual profile/workspace columns; split sensitive fields where needed.                                       |
| Ownership                  | `schema/identity.ts` has `organizations.ownerId`; membership insertion allows that identity to bootstrap owner access; admins can update/delete memberships | Design accepted ownership and last-owner enforcement, and retire creator-based re-entry authority. Removing an owner must not leave a bootstrap path that restores their access. Preserve historical creator provenance separately.                                                                       |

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
The December 16 clarification includes native local-first/recovery-phrase accounts
in the login-identity requirement; AT Protocol sign-in is optional. Beta.10 exposes
`db.getDeviceAccountProof()` and the explicit `withAttribution` device-account
option. Finance enables that supported path while retaining native verification,
exact caller correlation and all domain authorization. An unproved account ID
or arbitrary bearer remains insufficient for privileged sharing operations.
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

## Shared-definition permission validation (2026-12-15)

Product authority is the [shared-definition amendment](spec.md#shared-categorytag-definitions-amendment-2026-12-15).
The [data-model proposal](data-model.md#shared-definitions-and-account-availability-proposal-2026-12-15)
is a recommendation for review, not a changed application schema. No implementation,
manifest, lockfile, existing test or user data was changed during this research.

### Versions, sources and proof boundary

The isolated checkout pins `jazz-tools`/`jazz-napi` **2.0.0-beta.9**. The npm
registry's `latest` tag returned **2.0.0-beta.10** during this investigation.
Published beta.10 SDK, NAPI wrapper and matching Darwin ARM64 engine were extracted
into temporary storage, not installed into the workspace. A temporary Node resolver
selected those published SDK/native artifacts and reused unchanged supporting
packages from the isolated installation. This is Node-native research, not an SDK
upgrade or qualification of beta.10's browser/worker/extension packaging.

Sources checked:

- [Native relations](https://jazz.tools/docs/schemas/relationships) and
  [array/reverse-relation choices](https://jazz.tools/docs/schemas/defining-tables#arrays-or-reverse-relations).
- [Permission inheritance and share-based rules](https://jazz.tools/docs/schemas/policies),
  checked against the installed `dist/permissions/{dsl,types,relation}.d.ts` and
  the Rust loader used by `testPermissions`.
- [Native merge strategies](https://jazz.tools/docs/reference/internals#merge-strategies),
  checked against `dist/dsl.d.ts` and an executed grow-only UUID-array example.
- Published package metadata from the [npm registry](https://registry.npmjs.org/jazz-tools).
  Manifests remain the authority for the application's installed version.

A disposable `startTestJazz` authority used the proposed workspace/member/account,
grant, category/tag, availability and transaction/assignment relationships.
Authenticated `forReqUser` sessions represented an admin, a selected-account
collaborator and an unrelated-workspace user. Setup used system-only seeding;
client assertions waited for authority acceptance/rejection, not optimistic local
results. Servers were stopped after each probe. Authoring used the SDK schema DSL;
research inspected its serialized schema/permission representation before loading
it through the native test compiler. No internal SDK import is proposed for app code.

The probe deliberately has a smaller membership/grant policy than Finance. Its
success does not qualify the full restore/access bundles, financial predicates,
old-client migration, browser persistence, offline restart or permission withdrawal
from downloaded caches. Those are implementation gates below.

### Native findings

The relation recommendation passed 22 positive compilation/runtime checks per
version, against both beta.9 and beta.10. The matrix includes:

| Area                     | Observed native result                                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Admin visibility         | Admin reads unused definitions throughout its own workspace, not a foreign workspace.                                                |
| Collaborator visibility  | Only available definitions, readable history and required supporting data are returned.                                              |
| Link visibility          | A readable shared definition does not reveal another account's availability rows.                                                    |
| Shared edits             | Collaborator rename/archive changes the same definition observed by the admin/private account.                                       |
| Historical references    | Archiving retains the transaction reference; a history-only read does not grant entry management or republication into availability. |
| Guessed IDs              | A private definition cannot authorize its own newly inserted availability link; cross-workspace links are rejected.                  |
| Creation                 | Definition plus its reserved first availability link commits atomically for a collaborator.                                          |
| Creation reference       | Replacing an existing definition's immutable reservation is rejected.                                                                |
| Tags                     | Tag plus first link commits; shared tag rename/archive works; an unauthorized parent change is rejected.                             |
| Supporting parent        | An admin's shared tag-parent change permits supporting-category read without adding that category to account selection.              |
| Independent associations | Simultaneous admin links to the same definition retain both account associations.                                                    |
| Admin reuse              | A link to an existing workspace definition makes that definition visible in the selected shared account.                             |
| Revocation               | Removing grants removes fresh collaborator reads of definitions and links; no cache-erasure claim is made.                           |

#### Creation must not grant access through a guessed reference

The initial straightforward rule required target readability before allowing a
link. It refused guessed private IDs, but the native authority also rejected a new
definition plus first link. Simply removing that target-authorization check would
permit a writer to publish a private definition by linking its known/guessed UUID.

The qualified candidate reserves one link UUID on the new definition. Only that
initial link, or an admin's authorized reuse, can establish availability. The
reservation and link endpoints are immutable; there is no enduring creator-read
exception. This uses the same relationship-provenance principle as the existing
workspace initial-membership reservation. Application creation includes the two
rows in its existing atomic write. Native writer authorization can still admit an
unlinked definition, which grants no collaborator read access; the proof does not
claim arbitrary-client orphan prevention.

Some compact policy expressions were not valid in the pinned native compiler:

- An inherited composition failed reference-target validation for an expanded
  workspace/account correlation.
- A nested `exists` callback could not reference a column belonging to an enclosing
  `exists`; the DSL permits its own row and the checked row.
- A join whose equality list drew from two left-side sources was rejected.

Explicit native relation joins, each using one left-side source, compiled and
passed the observed checks. Use shared named policy helpers and the real Finance
membership-bound grants; do not introduce a JavaScript permissions evaluator or
copy the reduced fixture's access rules into production.

#### Ordinary arrays are not the only native array option

The earlier discussion treated arrays as whole-value conflict handling without
mentioning Jazz's native `g-set` merge. That was incomplete. A separate beta.9
native probe verified both behaviors of a UUID-array column with that merge:

1. Two independently issued additions converge to the union of both IDs.
2. Updating the array to `[]` does not remove the existing IDs.

Therefore no custom array merge is needed for an append-only set. Grow-only arrays
remain a real alternative, but do not represent future removal of availability.
Link records are recommended for their per-association permissions/privacy,
independent mutations and future removal capability, not because Jazz lacks all
array-merging support. Account-ID arrays on readable definitions would also expose
other account associations. None of these choices requires a generic catalog layer.

#### Unused-only permanent deletion remains a native gap

Both beta.9 and published beta.10 rejected each attempted form of the client
policy needed to prove absence of transaction references:

- `not(exists.transactions({ categoryId: category.id }))`;
- negation of an explicit relation query filtered by that category ID;
- negation of the category's reverse transaction relation.

The native loader reported `core schema policies do not support Exists ... yet`
(or `ExistsRel` for the query form). The three rejections are findings, not passing
delete qualification. The proof keeps direct client deletion denied. The tag case
also needs authoritative assignment-reference checks; a local list of observed
assignments is not proof that no hidden account refers to a shared tag.

**Owner decision approved:** defer permanent category/tag deletion for the MVP;
retain archive. Direct client deletion stays denied and there is no permanent-
deletion UI, online deletion operation, reference counter or extra deletion owner
in this scope. This resolves the question raised by the native checks. Transaction
deletion remains in scope under its existing financial authorization.

An online authoritative deletion operation was an alternative considered during
research, not selected MVP work. Any later deletion design must retain the approved
unused-only restriction and qualify native concurrency/reference behavior. This
research does not authorize that implementation or a native-history purge.

### Historical preview schema-upgrade finding (December 15)

The owner subsequently confirmed that agent-created preview builds require no
data preservation. Those unpublished migrations and provenance fields are retired;
production migrations remain intact. The finding below explains the earlier
preview-only compatibility code and is not a requirement to retain it.

A disposable redeploy of the complete prior Finance app confirmed that original
`catalogScope`/`catalogAccountId` associations cannot be recovered through old
queries after the columns are dropped. Backwards defaults are compatibility
values, not retained association metadata. A native storage-only history snapshot
also omits relations needed to compile the old permissions; the upgrade fixture
therefore retains the full prior app/migration lineage and frozen permissions.

The earlier preview migration therefore retained these columns as immutable provenance
until the explicit backfill is confirmed. New writes leave them null and current
application views omit them. Capture a coherent source with
`captureAccountAvailabilitySource`, derive stable availability IDs, and apply the
explicit transaction operation during the authorized cutover. Drop the old
columns only in a later reviewed migration after confirmation. The actual-schema qualification preserves unused explicitly
scoped entries, separate same-name IDs, transaction identity/money, private-account
visibility and shared editing, and checks idempotent replay. No user store was
opened or migrated. Production execution remains a separate authorization.

### Implementation qualification still required

The following are acceptance gates for the actual Finance schema, native policies
and existing worker owners. Current passing evidence is in [quickstart.md](quickstart.md);
the miniature research matrix alone is not full application qualification:

- Admin/global visibility versus selected-account definition, link and aggregate
  privacy, with actual membership-bound grants, restore publication and lifecycle.
- Definition/first-link creation, parent-kind/workspace checks, immutable references,
  guessed IDs, missing grants and normal same-account reuse.
- Admin reuse with financial writes; shared rename/archive; scoped selectors,
  history-only references and preserved original author/record IDs.
- Offline create/use, full browser restart, reconciliation and authority rejection
  using existing native session ownership, without remote preflight or blind replay.
- Current data and older schema/backup compatibility. Backfill used definitions,
  supporting parents and system links without cloning names, changing transaction
  references, exposing inactive assignments or reseeding private unused entries.
- Any already-written isolated copies from the previous PR. Inventory before
  deciding how differing edits are retained; no name-based merge or data reset.
- Denied category/tag deletion and absent permanent-deletion controls; shared
  archive preserves historical references. Existing transaction deletion remains
  covered independently.
- Existing end-to-end sharing, revocation, departure, default settings restriction,
  Finance/Clipper shared lifecycle and `delightful-tags` consumer qualification.

Do not present the miniature native proof or the old copy-model CI as full-app
qualification of this proposal. No production migration or SDK upgrade is authorized
by this record.

### Jazz beta.10 upgrade (December 15)

The registry's latest release is `2.0.0-beta.10`, published December 14.
[Upstream release notes](https://github.com/garden-co/jazz/releases/tag/v2.0.0-beta.10)
identify one beta.9 fix: serverless suspension no longer consumes the backend
connection's handshake/heartbeat time, and dead links recover promptly on the next
request. This matters to Finance's sharing authority on Vercel. It introduces no
new schema or permission API and does not alter the availability design.

Finance, Clipper web/extension and Local First use one exact beta.10 pin. The
already-qualified worker-host and extension-origin patch remains necessary; its
module changes apply unchanged. Its generated broker is rebuilt from beta.10's
patched modules using upstream's ESM/browser/ES2022 and minification settings,
with matching full/plain beta.10 WASM assets. No new SDK behavior is patched.

Linux CI also exposed native-core shutdown failures while large query-plan
diagnostics were being forwarded through bounded stderr pipes. Dev/sharing/PWA
servers retain stderr in artifact files. Startup's core runs inside a Playwright
worker. The pinned 1.64 runner's `PW_RUNNER_DEBUG=1` inherits stderr rather than
piping it or replacing its JavaScript writer; the startup script redirects it to
a regular artifact file. Inspection of the pinned runner confirms these are the
flag's only two uses; it does not enable browser debugging or change scheduling.
A disposable descriptor-level test verifies both the file type and retained raw
writes. Startup's screenshot/trace output has its own subdirectory so Playwright's
cleanup cannot unlink the already-open log. Reporter paths are absolute because
relative report paths resolve against the config directory, not the app root.
This is version-qualified test tooling, not an SDK patch or application logger.
Finance's backup unit file and single-file restore suite use Vitest's thread pool
and regular stderr files. The remaining unit files retain their usual fork pool;
CI runs both selections, covering the complete suite. The thread pool is limited
to these single-file fixtures to preserve isolation between concurrent native
cores. A lost backup core otherwise cascades into export failures and cancellation
timeouts.
Query thresholds,
financial/access assertions, worker counts, retries and timeouts are unchanged.
The frozen alpha.59 archives remain separate compatibility evidence; the recovery
fixture explicitly projects a v1 archive from the canonical payload builder.
