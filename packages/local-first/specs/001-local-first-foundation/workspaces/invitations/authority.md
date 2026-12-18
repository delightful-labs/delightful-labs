# Invitation authority: admission and native transaction boundary

## Beta.9 request-attribution continuation (December 12)

Use the public `Jazz.withAttribution(request)` entry for the existing shared
server adapter. `forReqUser` enforces the recipient's client policies and cannot
read private offers. `withAttribution` verifies the request, retains backend
authority and exposes the verified account through its scoped auth state. Device
accounts remain an explicit host opt-in via `{ deviceAccounts: true }`. Finance
enables that option for its supported local-first/recovery-phrase identities; an
external provider is optional. The worker reads `db.getDeviceAccountProof()` for
each request and sends it only as an Authorization bearer header. Native proof
verification establishes the caller; existing workspace/account policy still
authorizes each action. Missing/invalid proofs and identity mismatches fail closed.
The application owns authentication and the backend's lifetime;
the adapter creates no session and closes no host-owned database.

The existing resource owner retains the sequence: validate request → admit →
acquire serializable transaction → read coherent offer/policy facts → verify code
and decide eligibility → stage the selected batch → commit → authority wait.
Cancellation before commit drains the selected leaf then rolls back; an issued
commit retains its actual confirmed or unknown settlement and native custody.
Attribution is provenance, not grant authorization. Consumer policy must be
explicitly checked by the shared owner before staging, including current inviter
authority and acceptance of additional scope by an existing member. No endpoint
uses this adapter until that complete decision boundary is qualified.

First qualify the corrected adapter using the published `startTestJazz` harness
and its real authenticated bearer entry: deny private reads for `forReqUser`,
prove the same request's attributed transaction reads the private record, confirm
the write's native author, reject missing/invalid/unprovisioned callers and keep
independent request identities separate. These are native boundary checks, not
the Finance/Clipper cross-app acceptance gate or production sharing qualification.
The schema/matrix and encryption decisions remain separate from this adapter.

The alpha-era implementation and evidence below are historical. Their old method
names and exclusive transaction wording do not define the beta.9 implementation.

The corrected admission boundary passes 152 focused cases across client, owner,
adapter, private-policy and native request tests, including six new native cases.
The SDK test authenticator owns its opaque bearer registry; authentication is not
stubbed at the adapter. The attributed transaction reads the private offer while
`forReqUser` cannot, native edit provenance names each verified caller, missing/
invalid/unprovisioned callers are refused, and private changes roll back. This
does not qualify an external identity provider's token cryptography.

### Scoped-offer owner extension

Extend the existing authority contract with generic, consumer-typed policy facts
on its coherent observation and selected plan. They contain native resource scope,
accepted-grant identities and current inviter/authority evidence; Local First
defines no financial account, document, role matrix or mirrored permission cache.
An app's pure assessment returns two independent facts: whether the exact offered
access is currently accepted and whether a new grant is authorized, denied or
unavailable. The read leaf only acquires/projects the transaction snapshot; the
shared owner's assessment state invokes the pure consumer policy separately.

The owner sequence becomes read/correlate → verify code → assess offered access
and authority → reconcile existing operation evidence → inspect accepted access →
validate pending offer/revocation/expiry/consumption → admit a new grant → stage.
Existing accepted access and exact operation evidence do not depend on the
inviter's current authority. Evidence whose membership or scoped grant was removed
must not regrant access. An existing membership without the offered scope continues
through new-grant admission, retaining its ID and unrelated access. The selected
plan explicitly identifies `create` versus `existing` membership; native staging
inserts only the selected membership/grant/consumption/evidence batch, with no
eligibility reads or role replacement hidden in that leaf.

Acquisition, interruption priority, custody, rollback and authority confirmation
continue to use the existing owner. No second session/transaction/reconciliation
chart is introduced. Qualify new-member and existing-member acceptance, current
access despite lost inviter authority, stale evidence after grant loss, denied/
unavailable authority and interruption during assessment before app adoption.

Before code-free recovery, the extended owner passed 162 focused cases and all 1,394 Local First unit/native
cases. A fixture composed from Clipper's actual native library/document tables
passes eight additional scenarios, including additional scope for an existing
member, grant removal/replay refusal, single-use conflicts, membership phantoms
and cross-library parent denial. Public consumers and existing Finance/Clipper
worker checks pass. The [cross-app inventory](../../../../../../specs/003-shared-workspaces/implementation-inventory.md#invitation-authority-continuation-december-12)
records exact imports, evidence and remaining delivery gates. Finance's shipping
binding and HTTP endpoint remain unimplemented. The recovery increment below
adds code-free status to this same owner and qualifies its native fixture binding;
the earlier replay checks alone did not provide it.

> Historical alpha review: client (33), adapter (18), owner (71), and native permission (15) tests passed.
> These qualify distinct boundaries, not end-to-end invitation redemption. See
> [native storage](native-storage.md) and [remaining tasks](../../tasks.md). Earlier review gates
> below record the sequence of implementation and qualification.

## Code-free recovery (December 12)

The existing authority owner now accepts an explicit `status` request containing
only operation/invitation identity and fresh request credentials. The host still
owns one ready backend session; the same owner admits the verified caller, opens
one serializable read snapshot and drains/rolls back it before returning. No code,
secret verification, clock, ID generation, staging, commit or grant replay belongs
to this branch. The consumer's snapshot leaf receives the request purpose so its
status query can read only caller-scoped non-secret evidence and related current
membership/grant facts, without loading a private invitation or digest.

States after the shared read are `correlatingStatus` → the existing pure policy
assessment → `checkingStatusAccess` → the existing rollback/finish path. Validate
evidence against verified account, operation and invitation IDs before assessment.
Only exact recorded membership and scope/grant acceptance can return `accepted`
with workspace/membership IDs. Valid own evidence with ended access returns
`accessEnded`, without restoring access. No evidence returns `unresolved`, equally
for unknown IDs, another caller's evidence or pending/consumed/revoked offers; it
is not proof that a write never happened or authorization to retry. Malformed,
partial or unavailable observations return a sanitized failure, not a status.

The server-only result adds a bounded `reconciled` projection only after cleanup;
its `notStarted` settlement means this request issued no write, not that the
original acceptance did not occur. Cancellation/shutdown drain current reads and
cleanup and suppress this status projection. Failed cleanup retains actual native
custody under the existing unknown-settlement contract. Both paths clear request
credentials and snapshot/policy facts at completion. Native Clipper qualification covers no-code recovery, offer deletion, removed
and replaced grants, foreign caller/identity guesses and absent evidence without
mutation. Shared-owner tests also cover membership removal/replacement, invalid
and miscorrelated inputs, unauthenticated/unavailable admission, unavailable reads,
policy errors, cancellation/shutdown and failed cleanup. The 20 added owner cases
pass within all 1,414 Local First unit/native cases; Clipper's ten native sharing
cases pass. The packed public consumer also recovers through the same exported
owner without a code or second staged batch. This implementation does not introduce an HTTP endpoint or authorize client-side serialization of
server-only retained handles.

## First backend review scope

The client operation and 32 tests are committed as dabf818. This task adds authenticated admission
and native transaction leaves, before implementing the redemption resource owner. It does not add
an endpoint, schema, membership mutation, deployment or browser dependency on backend credentials.

Pinned evidence: Jazz 2.0.0-alpha.59, `backend/create-jazz-session.{d.ts,js}`,
`backend/create-jazz-context.js`, `runtime/db-access-context.js`, `runtime/db.d.ts` and
`runtime/client.d.ts`. The SDK's attributed database uses the verified request session as write
provenance and exposes it through getAuthState while retaining backend read authority. Therefore one
withAttributionForRequest call supplies both the verified account and the transaction database; do
not call forRequest separately and do not trust an account ID submitted by the client. Only public
SDK APIs are used; internal files above are inspection evidence, not imports.

Reference: [Jazz invite links](https://jazz.tools/docs/recipes/access-control/invite-links). Its
exclusive-transaction recipe is the native basis, not copied procedural orchestration. Our resource
owner must expose its read/decision/write/settlement steps as states. Runtime isolation, concurrent
redemption and exact pinned-SDK behavior still require approved qualification.

## Ownership tree and sequence

Host-owned ready backend session
-> per-request redemption owner
-> one attributed request scope (no new session)
-> one exclusive transaction owner
-> acquisition / read / decision / staging / commit / confirmation / rollback leaves.

Planned statechart:

```mermaid
stateDiagram-v2
 [*] --> validating
 validating --> admitting: valid envelope
 validating --> invalid
 admitting --> acquiring: verified caller
 admitting --> unauthenticated: rejected credential
 admitting --> unavailable: authority/auth service failed
 acquiring --> reading
 reading --> deciding
 deciding --> rollingBack: no mutation or interrupted
 deciding --> staging: eligible
 staging --> rollingBack: interrupted or staging failed
 staging --> committing
 committing --> confirming: receipt acquired
 committing --> unresolved: ambiguous issue failure
 confirming --> confirmed: authority accepted
 confirming --> unresolved: no definitive acceptance
 rollingBack --> notStarted: rollback confirmed
 rollingBack --> unresolved: rollback unconfirmed
```

Acquisition is drained on cancellation: retain the acquired handle, then roll it back. During reads
and staging, retain the resource until the leaf finishes; skip commit and roll back on interruption.
Once commit is invoked, drain it and confirmation without asserting cancellation undid the write.
The actual resource-owning machine must encode these transitions before any caller uses these leaves.
Raw actor.stop, aborting an HTTP response and locally staging a membership are not proof of rollback
or authority acceptance. A request that cannot return confirmation must cause the client to retain
unknown settlement, not an automatic replay.

## Implemented admission leaf

Capture only the incoming Authorization value into a fresh frozen request-header record before
awaiting SDK admission. The adapter never reads the body, invitation code, client-supplied principal,
URL or cookies. Supported input is a server Request/Headers surface with a bearer credential.
Delegate credential verification/admission once to the existing backend client. Missing, malformed,
expired or rejected credentials become unauthenticated; non-authentication errors become unavailable.
No raw exception or bearer is returned. A missing verified account on the attributed Db also fails
closed. This is one SDK admission effect plus boundary projection/error normalization, not a hidden
read/check/write workflow. Do not attach raw input/actor diagnostics to bearer-bearing request flows.

The host owns the ready backend client and shutdown. Per-request attributed scopes share the native
backend runtime; do not close the database or replace its session on request completion. Once
admitted, only the verified account ID and transaction capabilities cross this boundary. No request,
bearer or full database is returned; the transaction opening closure retains its attributed scope.
Release those capabilities when the future request owner finishes.

## Implemented transaction leaves

The attributed Db's beginExclusiveTransaction acquires the resource. commit issues exactly one
native commit and returns an opaque receipt envelope. confirm waits on ExclusiveWriteHandle.wait()
without a local/global tier argument: acceptance belongs to authority. rollback delegates exactly
one rollback request and returns the native boolean. None of these functions starts actors, reads
rows, decides eligibility or stages membership data. Read/schema/stage mappings remain server-side
app integration; the transaction owner will choose when to call each leaf.

The boolean rollback result must be checked by the owner. Rejected rollback or false cannot be
reported as a definite no-write result. A successful exclusive confirmation and ordinary local
persistence are different contracts; never substitute a local durability wait here.

## Next resource-owner contract and policy qualification

Read the invitation and membership/redemption evidence in one transaction. Classify the verified
caller's existing membership before creating another. Validate secret, revocation and single-use
status without exposing a protected workspace to an unrelated requester. Define expiry against a
trusted service clock with an explicit check-time rule, not the browser clock. Stage membership and
single-use consumption/evidence atomically; no role comes from the redemption body. Non-secret
operation evidence must support authenticated reconciliation after a lost reply, including after
membership removal; do not use an old idempotency record to silently restore access.

The next implementation must fix the exact schema/decision contract before writing storage effects.
Qualification must cover the pinned transaction read tier, concurrent redeemers, clock boundary,
revocation, caller attribution, missing/bad bearer, unavailable admission, unrelated identity denial,
replay after membership removal and commit/rollback uncertainty. A generic leaf adapter is not
proof of storage policy correctness or a completed invitation feature.

## Current review gate

Only this boundary is implemented. Static checks/package declarations may run before review;
implementation tests wait for review under AGENTS.md. Affected coverage after approval: one admission
per request, immutable credential capture, same-Db identity/transaction scope, no new session/close,
authentication versus availability classification, no credential/error leakage, and native receipt,
confirmation and rollback delegation. No native-policy or concurrency success is claimed yet.

## Static implementation review

The adapter and actor-free capability contract are implemented under
`backend/jazz/invitation-authority` and `workspace/invitations/authority-contracts`. Strict TypeScript,
focused lint/format checks, declaration packaging and strict publint pass. No implementation tests
were added or run for this unreviewed boundary. The previously verified client is unchanged.
The next cycle qualifies these leaves before composing the resource-owning redemption statechart.

Native source inspection also confirms explicit exclusive acquisition requires a created client;
the host must supply its ready backend client. Do not warm or create an unrelated user session,
perform an app-startup authority query, or copy an SDK transaction callback to bypass this boundary.

## Qualification after implementation review

The user instructed continuation after the admission/transaction implementation review. All 18
focused adapter tests pass. The native fixture uses a separate permissive notes schema, disposable
Jazz policy server and public SDK database/transaction objects; it does not define the future
invitation schema. It confirms an exclusive write at authority, observes its persisted value and
confirms rollback leaves no inserted record. Delegation preserves the native receipt, tierless wait,
false rollback, and acquisition/commit/confirmation/rollback errors for the resource owner.

Admission tests cover lazy construction, one verification per request, unchanged body input,
verified-database identity instead of a forged body ID, frozen credential capture, separate concurrent
request headers, missing/rejected/malformed/expired credentials, cross-copy SDK authentication
errors, unavailable admission, absent verified session and capture failure. No database shutdown or
transaction opening occurs during admission, and no credential or raw exception is in the result.

Request admission is stubbed at the native `withAttributionForRequest` method. This verifies adapter
projection/delegation, not actual bearer cryptography, registry admission or invitation authorization.
Those remain integration qualification tasks with the actual endpoint and invitation policy.
No production implementation change was needed for the approved adapter tests.

The built server-only public consumer constructs the adapter without side effects, invokes one
admission and checks its sanitized failure. Public consumer types/execution, strict source types,
focused lint/format, declaration packaging and strict publint pass. The consumer imports no direct
Jazz API; native imports remain in the backend adapter. No Finance/UI/localization changes or
ordinary startup network preflight are introduced. Next is the resource-owning redemption statechart
and the exact native invitation/membership/evidence mapping described above.
