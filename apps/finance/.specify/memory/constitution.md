# Delightful Finance Constitution

## Core Principles

### I. Local-First Finance

Jazz is the durable application data and authorization layer. Reads and writes must remain useful offline; local writes are optimistic and synchronize when connectivity returns. Do not make ordinary finance workflows depend on a network round trip.
Locally available records and locally known permissions determine ordinary finance usability, even when a remote connection opens but does not answer. Keep local availability, remote freshness, local persistence, and remote acceptance distinct. Missing or partial local data does not prove global absence and must not trigger replacement, access restoration, or destructive repair. Observed identity, membership, grant, and workspace changes must invalidate affected capabilities. Previously approved online-only access administration and explicit provider operations retain their own requirements.

### II. Safe, Explicit TypeScript

The repo-level [type/dependency rules](../../../../.agents/guidance/dependencies.md)
are mandatory. Finance has no weaker type-safety or SDK-patching exception.

### III. Financial Integrity

Represent money as integer `amountMinor` plus an ISO 4217 `currency`; never use floating-point amounts. MVP entry is USD, but persisted records retain currency. Transactions reference financial accounts by `accountId`, carry `organizationId`, and use a non-negative amount with an explicit kind. Keep user-assigned `bookedOn` distinct from Jazz audit timestamps.

### IV. Organization-Based Access

An organization is the tenancy boundary; a financial account is a ledger, not an identity or tenant. Scope business data to organizations and enforce access through native Jazz declarative permissions over app-owned membership/grant relationships. Account grants require active membership; selected scope with no grants means no account access. Accepted owners retain access to every account. Selected-account collaboration exposes only granted accounts, their full transaction history and necessary supporting data, plus an explicitly authorized entry catalog and minimal workspace identity; it does not expose unrelated catalogs, members, profiles, bank metadata or hidden-account aggregates.

Current owner/admin/member/viewer and read/write grant storage is a compatibility baseline, not the target sharing model. Preserve data while aligning it with the approved action/scope matrix (spec 006 D34–43 and its December 15 shared-definition amendment). The owner confirms there is no existing read-only access to migrate; do not offer a read-only sharing tier or invent a legacy migration gate. The first sharing release uses fixed application-defined role bundles and owner-initiated account offers/revocation. Collaborators may view/add/edit/delete transactions, including other authors' entries, and create/manage the categories and tags available to their granted accounts. Definitions are shared within the workspace: their approved edits/archival affect other referencing accounts without granting access to those accounts or their financial data. Historical/supporting reads and current selection availability remain distinct. Permanent category/tag deletion is deferred for the MVP; archive preserves history. Any later deletion scope must retain the approved no-transaction-reference restriction. Account-settings access is off by default, with explicit owner opt-in through a predefined bundle variant; access administration remains owner-only. Editable live role bundles, arbitrary individual capability grants, collaborator invitations and sharing delegation are later increments under spec 006. Their eventual permissions combine additively without explicit denial overrides. A standalone capability engine, universal schema or dynamic permission platform is not required.

Invitations use owner-copied links for external sharing, require explicit acceptance under a signed-in recipient's identity, and are single-use: the first valid accepting holder wins. They expire seven days after authority-confirmed issuance or earlier on consumption, revocation or required inviter-authority loss (spec 006 D40–42). Sharing and access administration require connectivity and authority-confirmed native transactions, with no offered offline queue; ordinary financial work remains local-first. Use private invitation records and an authenticated backend with explicit server authorization; attributed backend access does not apply client policies. Native serializable transactions must enforce coherent acceptance and concurrent ownership/access invariants. Pending offers confer no access and remain invalid after required inviter authority is lost and restored. Accepted grants do not depend on the inviter's continuing authority. Support multiple accepted owners with last-owner protection, explicit ownership acceptance and removal without creator re-entry. Native permission advice may inform presentation but is not authority acceptance or a requirement for remote preflight. Revocation follows synchronization/observation and cannot erase cached or copied offline data.

The first sharing release keeps the current encryption model (spec 006 D35); E2EE of shared financial records is separate future scope. If later selected, prefer native Jazz spaces, membership, delivery and rotation with privacy-appropriate account boundaries; encryption membership is not a substitute for action permissions. This decision does not authorize provider credential sharing or replace its passkey protection.

SimpleFIN Access URLs are provider credentials owned by the connecting user and scoped to an organization, not ordinary shared organization data. Persist or replicate them only as ciphertext protected by that user's passkey; keep passkeys and usable decryption keys out of application replicas. The same signed-in user may unlock the encrypted credential on their own compatible devices using the same synced passkey. Bind credentials to the user, organization, and connection; organization membership alone must not grant decryption access. Passkey possession does not replace application identity, membership, or account authorization checks. Local-first provider operations run on the client, directly or through a stateless CORS relay that does not retain credentials. Sharing credentials with other organization members requires a separately approved encrypted key-distribution, recovery, and revocation design; ordinary Jazz role permissions alone are not secret storage.

### V. Accessible, Internationalized UI

Finance uses SvelteKit, Svelte 5, DUI and Paraglide. Follow the repo-level
[accessibility](../../../../.agents/guidance/accessibility.md),
[localization](../../../../.agents/guidance/localization.md) and
[state/Worker ownership](../../../../.agents/guidance/state-machines.md) rules.
Keep Finance wireframe-like until the owner approves a visual direction.

### VI. Provider Secrets and Imports

SimpleFIN is optional, bring-your-own-key, and initiated by the user. Never persist, log, or replicate setup tokens. Before claiming a one-use token, verify that the selected passkey can encrypt and subsequently decrypt a harmless sample using WebAuthn PRF; successful passkey creation or sign-in alone is insufficient. Encrypt the claimed Access URL before persistence, and replicate only ciphertext and non-secret unlock metadata through Jazz. The password manager separately manages passkey synchronization. Require passkey user verification for each explicit credential-using operation; keep decrypted credentials and usable keys transient and release them when the operation ends or the user leaves or changes identity/organization. Never persist decrypted credentials or usable decryption keys, expose them in ordinary UI, or include them in logs or navigation URLs. Do not silently downgrade to plaintext storage on incompatible devices.

Transaction fetching occurs only after an authorized user explicitly presses Sync now and completes passkey verification. Startup, reload, network reconnection, timers, ordinary data changes, connection setup, and failed attempts must not fetch or retry transactions. Account discovery is a separate explicit, passkey-unlocked operation that must not fetch transactions. Claiming and fetching are client-initiated operations; a stateless relay may be used only where browser CORS requires it and must not retain or log tokens, Access URLs, or provider responses. Imported transactions carry provider provenance and a stable external identity for idempotency, including repeated imports from different devices.

Initial lost-passkey recovery is reconnection using a new setup token and passkey, preserving imported finance data. Do not promise old-credential recovery through application sign-in, a newly created passkey, or password-manager account recovery. Disconnecting prevents new requests as devices observe the change; invalidating a credential already decrypted or copied requires provider-side revocation. Encrypted storage does not protect a credential from malicious application code while unlocked or from a relay handling the request. Verify compatibility on actual supported devices and distinguish locally synced passkeys from phone/QR flows before declaring cross-device support. Sharing with other organization members, additional recovery methods, and backup passkey enrollment remain subject to separate approved designs.

### VII. Additive, Queryable Domain Design

Keep provider/check-specific data in dedicated related tables when it needs to be queried; avoid sparse columns and generic JSON blobs. Evolve Jazz schemas through additive fluid migrations where practical. Keep the schema and permissions ready for grants, attachments, batches, and SimpleFIN before their full UI ships.

### VIII. Tested Application Code

The repo-level [testing rules](../../../../.agents/guidance/testing.md) are mandatory,
including native financial/access, offline and browser coverage. Current task-specific
implementation/testing authorization retains the scope recorded in the conversation.

### IX. Explicit State and Actor Ownership

The repo-level [state/resource rules](../../../../.agents/guidance/state-machines.md)
are mandatory. [Finance boundaries](xstate.md) retain bank credentials/drains,
financial eligibility, staged recovery and routing; they do not redefine generic
actor, transition, error, observation or shutdown practice.

## Technology Constraints

The [app manifest](../../package.json) owns versions; repo guidance owns generic
framework, styling, localization and workflow practice. Finance's installable
shell/service worker caches public shells/assets only: keep Jazz data, auth and
sync out of runtime HTTP caching. Workbox and native wrappers remain deferred.

## Development Workflow and Quality

Use the active project feature and keep requirements/checklists aligned. Resolve
consequential business ambiguity before dependent implementation. Shared
[scope/approval](../../../../.agents/guidance/scope.md),
[testing](../../../../.agents/guidance/testing.md),
[tooling](../../../../.agents/guidance/dependencies.md) and
[review/release](../../../../.agents/guidance/releases.md) rules own the workflow.
Do not duplicate Jazz audit timestamps with application-created timestamp fields.

## Governance

This constitution governs implementation and supersedes conflicting project conventions. Amend it when a deliberate architectural decision changes, and update dependent specs/plans in the same change. Each feature plan must state how it complies with the principles above.

**Version**: 2.5.2 | **Ratified**: 2026-10-11 | **Last Amended**: 2026-12-12

The patch revisions record the approved initial sharing decisions (D34–43):
collaborator transaction/catalog powers, optional account settings, account-scoped
catalog availability, copied single-use seven-day invitation links, current
encryption and confirmation that no read-only access migration is needed.
The native authorization, selected-account privacy, ownership and provider-secret
requirements remain in force.

This minor revision aligns the target sharing model with native Jazz authorization
and transactions and stages fixed bundles/owner-initiated sharing before advanced
role and delegation administration. Existing implementation is not claimed to meet
that target. Money and provider-secret requirements remain unchanged.
