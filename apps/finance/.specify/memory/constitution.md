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

An organization is the tenancy boundary; a financial account is a ledger, not an identity or tenant. Scope business data to organizations and enforce access through Jazz permissions. Org owners/admins can access all org accounts. For members/viewers, `accountAccessMode` is authoritative: `all` grants access to all org accounts, while `selected` grants access only to explicitly granted accounts; no grants in `selected` mode means no account access. Members can write accounts they can access according to their grants; viewers are read-only. Account grants do not grant access without active organization membership. SimpleFIN Access URLs are provider credentials owned by the connecting user and scoped to an organization, not ordinary shared organization data. Persist or replicate them only as ciphertext protected by that user's passkey; keep passkeys and usable decryption keys out of application replicas. The same signed-in user may unlock the encrypted credential on their own compatible devices using the same synced passkey. Bind credentials to the user, organization, and connection; organization membership alone must not grant decryption access. Passkey possession does not replace application identity, membership, or account authorization checks. Local-first provider operations run on the client, directly or through a stateless CORS relay that does not retain credentials. Sharing credentials with other organization members requires a separately approved encrypted key-distribution, recovery, and revocation design; ordinary Jazz role permissions alone are not secret storage.

### V. Accessible, Internationalized UI

Finance uses SvelteKit, Svelte 5, DUI and Paraglide. Follow the repo-level
[accessibility](../../../../.agents/guidance/accessibility.md),
[localization](../../../../.agents/guidance/localization.md) and
[state/Worker ownership](../../../../.agents/guidance/state-machines.md) rules.
Keep Finance wireframe-like until the owner approves a visual direction.
Finance-specific catalog conventions remain in [localization.md](../../../../.agents/guidance/localization/finance.md).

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

**Version**: 2.4.1 | **Ratified**: 2026-10-11 | **Last Amended**: 2026-12-01

The patch revision consolidates engineering guidance at the repo level; money,
tenancy, provider, privacy and compatibility requirements are unchanged.
