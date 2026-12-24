# Redemption transaction owner

## Cross-cutting architecture review (2026-12-13)

The review found duplicated transaction lifecycles and inconsistent read-only
completion. The consolidation below is implemented: invitation and administration
operations compose the same authority-operation and transaction owners. The
following findings describe the pre-refactor baseline; qualification is recorded
separately below.

### Findings before consolidation

| Responsibility                                                             | Current implementation                                                                                                                                       | Required consolidation                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Interaction, scope invalidation, uncertain-operation reconciliation        | Shared `sharing.ts` and `authority-client-operation.ts`                                                                                                      | Keep one owner and stable operation identity across apps.                                                                                                                                                                                 |
| Window clipboard reply                                                     | Finance imperative adapter; shared finite reply replacement under review                                                                                     | One finite Window workflow with host-native effects and scope observations.                                                                                                                                                               |
| HTTP validation, attribution and request drain                             | Shared `authority-request.ts` and Jazz authority adapter                                                                                                     | Keep existing native admission and request ownership.                                                                                                                                                                                     |
| Acquisition, issued work, commit, confirmation, rollback, retained custody | Invitation authority implements its own lifecycle; administration composes `domain-transaction.ts` / `creation-transaction.ts`; both use transaction custody | Compose one transaction lifetime with explicit successful no-write completion.                                                                                                                                                            |
| Invitation evidence, verification, expiry, consumption and replay          | Shared invitation owner, plus repeated record interpretation in Finance and Clipper adapters                                                                 | Shared invitation decisions and result interpretation, with native app snapshot mappings.                                                                                                                                                 |
| App access rules                                                           | Finance acceptance assessment, administration policy and local permission advice                                                                             | Named Finance rules with explicit inputs and reused definitions where the guarantees match. Native Jazz permissions remain authoritative for ordinary client operations; attributed backend writes require explicit server authorization. |
| Wire validation, correlation and projection                                | Canonical Finance Zod schema plus mixed client/server projection                                                                                             | Preserve one schema and exact operation/intent correlation; separate typed protocol projection from lifecycle and app policy.                                                                                                             |

Before consolidation, Finance's `server/account-sharing.ts` mixed native snapshot projection,
Finance eligibility, shared-record mapping, and write staging. It creates the shared
authority owner; it is not itself that owner. Clipper's fixture has different native
tables but repeats parts of record interpretation. Extracting these functions into
unrelated files would leave the same architecture and is not this review's target.

The previous common transaction contract modeled only `eligible` and `blocked`.
Invitation handling additionally needs a successful **no-write** result: review,
status and existing-access decisions must release a read transaction without
pretending to commit a mutation or treating success as a refusal. The current
workspace-creation-shaped attempt/result also carries fields such as `membershipId`
that are not generic operation identity. Administration currently fills that field
with its operation ID. Consolidation must address those semantics at the shared
contract rather than introduce more placeholder identities.
Administration status/already-applied decisions previously produced an empty write
plan and traveled through staging/commit; invitation review/status instead released
their read transaction. Consolidation removes that observable lifecycle difference.

### Common ownership model

```mermaid
flowchart TD
  interaction[Shared sharing interaction] --> client[Shared finite authority client]
  client --> http[Shared authenticated HTTP request owner]
  http --> operation[Authority operation admission and preparation]
  operation --> transaction[One shared transaction lifetime]
  transaction --> domain[Operation domain chart]
  domain --> invitation[Shared invitation decisions]
  domain --> administration[App administration decisions]
  invitation --> facts[App native snapshot and staging leaves]
  administration --> facts
  transaction --> custody[Existing native transaction custody]
```

The transaction lifetime owns acquire -> domain preparation -> selected completion:

1. **Read result:** release the transaction, then return the already-selected result.
2. **Refusal:** release the transaction, then return the already-selected refusal.
3. **Write plan:** stage the selected batch -> commit -> authority confirmation -> result.

Release failure and uncertain issued writes transfer to the existing identified
custodian before the HTTP response finishes. A read result is not a write receipt;
a staged/local write is not authority acceptance. Cancellation/shutdown before
issue drains current effects and releases the acquired resource. After issue it
retains the actual receipt and confirmation/uncertainty. These rules belong to one
lifetime owner, with the domain chart owning decisions and their order.

The domain chart may own multiple meaningful steps. Invitation verification,
service-time observation and membership-ID preparation stay selected native leaves,
not hidden inside one async assessment callback. The existing code-before-disclosure,
own-evidence-before-status, scope matching and exact-grant checks must retain their
order. App snapshots can perform related coherent native reads within the same
transaction; they do not become a second workflow or authorization layer.

Finance and Clipper supply native schemas/queries, scope-to-record mappings,
feature-specific access predicates and unconditional selected staging. They share
operation, invitation and settlement semantics. This does not introduce a universal
table schema, dynamic capability engine, query framework or second SDK lifecycle.
Ordinary local Finance work remains independent of this online administration path.

### Refactor sequence and acceptance evidence

1. Define the shared operation identity, three-way domain preparation result and
   settlement/release contracts. Keep existing public workspace-creation behavior
   behind its compatibility adapter; retain data and caller correlation.
2. Extend/consolidate the existing transaction owner around those contracts,
   preserving native custody. Add successful no-write release without encoding it
   as `blocked` or performing an empty commit to simulate success.
3. Express invitation verification/replay/expiry/consumption as a domain chart
   composed into that owner. Use the same admission/preparation composition for
   administration. Replace and remove the superseded invitation transaction
   lifecycle once qualified; do not maintain two active alternatives.
4. Reduce app server bindings to named native reads, app assessment and selected
   staging. Reuse canonical row/schema types and existing app rules. Only share a
   rule when its authority and legacy/evidence guarantees are actually identical.
5. Bind both Finance and the existing native Clipper fixture to the same public
   owners and protocol projections in the same change. Keep production Clipper
   sharing outside the currently approved MVP scope.
6. Run existing shared lifecycle and native app tests against the replacement:
   read/review/status without mutation, exact replay and removed access, single-use
   races, interruption at acquisition/read/stage/commit/confirmation, failed release,
   retained unknown writes, private catalog boundaries and bearer exclusion. Run
   packed consumers and both app/browser qualifications. Passing leaf tests alone
   does not complete this architectural refactor.

### Implemented composition and qualification

- `authority-operation.ts` owns admission, optional offer preparation and interruption.
  Invitation and administration factories bind their domain children to that owner.
- `creation-transaction.ts` contains one transaction implementation, composed by
  `domain-transaction.ts`. Its domain preparation protocol selects `observed`,
  `blocked` or `eligible`. Successful observation requires confirmed release;
  administration returns `notStarted` without staging or committing an empty plan.
- Generic operation identity replaces placeholder membership IDs in authority work.
  The existing workspace-creation factory retains its original identity defaults
  and callback signatures through a thin adapter to the same implementation.
- `TransactionDomainInput.call` records the actual native promise in existing
  custody. It must surround issued transaction I/O; retaining the promise waiting
  for an actor report can wait forever after that actor stops. Native read/stage
  producers in both apps use this contract. Related parallel reads use the public
  `transactions/snapshot` drain before reporting any query failure.
- Unknown confirmation follows the existing retain-after-issue policy. It does
  not initiate rollback or retry. The transaction owner transfers custody before
  its bounded result reaches the HTTP host. The old explicit handoff field remains
  accepted by the transport projector for existing callers; new owners do not
  return native handles.
- `invitation-domain.ts` owns correlation, verification, evidence, membership,
  revocation, service time, expiry, consumption, review and selected staging.
  Missing native records are an explicit observation; apps no longer fabricate
  all-null policy records to represent absence.
- Finance's server binding supplies named native snapshot/staging functions.
  `domain/account-sharing-policy.ts` supplies its pure assessment, reusing the
  ordinary account-write and sharing-owner rules where their guarantees match.
  Exact-operation reconciliation still requires the exact current grant.
  Workspace publication uses one shared Finance predicate.
- Finance and Clipper use the same native consumption-marker interpretation and
  public invitation-reply projector. App Zod schemas retain role validation;
  the shared projector owns exact operation/invitation/intent correlation.
  Clipboard reply is a finite Window-owned shared machine with native host effects.

The full shared suite passes 1,498 cases and Finance passes 1,989, including native
sharing and existing transaction consumers. Source/test types and the packed
consumer suite pass. Native cleanup regressions hold reads/staging pending, stop
the owner, and prove the retained native receipt settles without an actor report.
Clipper's full verification passes: 1,014 unit/native cases, 40 component cases,
four native convergence cases, web/extension types and production build. The
Finance two-session native sharing browser scenario passes (24.2 seconds), covering
issue/copy/review/accept, private catalog boundaries, collaborator edits/deletion,
access removal, settings opt-in and departure. All 22 Clipper account-browser
cases pass from a cold Vite prebundle (58.2 seconds), including offline saves,
complete browser restart and synchronization to a restored identity. The first
run used a generated prebundle from before the shared API change; inspection
confirmed it lacked the new native-call hook. Refreshing only that isolated
checkout's generated cache resolved the failure without changing app behavior,
assertions or timeouts.

### Named-function reuse review (2026-12-13)

The follow-up review covered the hand-written feature diff, its native bindings,
worker/Window callers and Svelte presentation. Repeated behavior now has named
implementations at its existing ownership boundary:

- Shared domain preparation reporting and stage-input construction are defined
  once in `domain-transaction.ts`; invitation and administration use both.
- Invitation observation/decision/status receipts share named constructors.
  Secret release and transient-resource reset share one action in `sharing.ts`.
- Shared invariant narrowing preserves deliberately nullable transaction records;
  the invitation domain explicitly uses non-null narrowing. Finance reuses its
  existing domain invariant function rather than defining policy-local copies.
- Finance Window and worker command correlation use `sameWorkerCommandScope`.
  The worker's `commandForms` applies the common scope/binding check. Financial
  activation checks remain additional requirements at their existing owners.
- Transfer paths reuse the native `readAccountAccess` snapshot and
  `canWriteAccounts`; the snapshot reuses `organizationMembershipQuery` and the
  shared related-read drain. Direct aggregate invocation preserves native query
  issuance order. Check insert/update share `checkRecordValues`, and workspace
  creation callers share the no-write failure projection.
- Category/tag lists share row presentation and approved-label composition.
  Category editability and tag deletability remain separate explicit capabilities.
  The existing invitation-code schema is reused for issued receipts too.
- Clipper preview/publish share a finite publication-input child, admission and
  result projection. Their existing held-cancellation tests prove that both
  parents wait for native body release before continuing or responding.

Native Jazz permission declarations, generated artifacts and literal chart event
wiring retain their native forms. Different permission, scope and capability
semantics are not collapsed into a configurable permission engine. Full shared,
Finance and Clipper suites, source/consumer types, packed consumers, formatting,
and the two-session Finance sharing browser scenario pass after this extraction.

These results qualify the pinned Jazz 2.0.0-beta.9 / XState 6.0.0-beta.1 boundary.
They do not activate production Clipper sharing or change its domain schema.

### Svelte boundary review (2026-12-13)

The follow-up review covered the changed sharing/invitation presentation and its
account, classification and transaction bindings in PR #65, including the DUI
controls they consume. It did not review every unchanged screen in either app.
Application workflows and storage authority remain in their existing worker-owned
XState/Jazz owners. Simple disclosure/draft state and native DOM effects stay in
Svelte; no new controller, dialog implementation, copy or dependency was added.

- The invitation route combined several worker facts to choose sign-in, offline
  and loading feedback. The existing worker view projection now selects a typed
  descriptor; the route and sharing dialog reuse `sharingMessageText` to format it.
- Sharing and transaction-delete dialogs were unmounted on close before the native
  dialog could restore focus. Their owners now keep them mounted across ordinary
  closure and drive the existing DUI Dialog through its `open` prop. The real
  browser scenario reproduced the sharing focus failure and now checks opener
  focus after Escape/Close and transaction Cancel. A proposed DOM-flush handoff
  did not fix the failure and was removed.
- Manual copying relied on `autofocus`, which the real browser scenario showed
  did not reliably focus a field added to an already-open dialog. A Svelte
  attachment owns the initial native focus; the existing focus callback selects
  its contents. Closing still clears the private Window value and removes the
  field. The bearer stays outside worker views and live announcements.
- DUI TagManager's delete confirmation did not honor a row becoming read-only.
  It now derives the selected row from current inputs and reuses `canDelete`
  for the row control, confirmation and callback admission. Browser regressions
  cover row/list protection, withdrawn deletion eligibility and row removal while
  confirmation is open. Native Jazz remains the authority independently of UI.
- Account actions derive one selected row instead of repeating lookups and
  clearing a dependency inside its own effect. Sharing's focus derivation uses
  explicit Svelte derived branches; transaction catalogs use a named type inferred
  from their canonical schema instead of an inline dynamic-import type expression.

The expanded native sharing browser scenario passes with real authenticated
sessions: Escape/Close return focus, settings opt-in resets on reopening,
transaction Cancel returns focus, clipboard rejection exposes a focused read-only
manual link, and closing removes it. Its existing history/catalog isolation,
editing/deletion, access removal, settings opt-in and departure checks remain.
Trace/screenshots remain disabled for the private invitation-link fixture.

Follow-up qualification: Finance's full unit/native suite (1,990 tests),
application/service-worker and browser-test types pass; DUI's 131 unit tests and
seven TagManager browser cases pass; Local First library types and 29 shared
sharing/clipboard tests pass; Clipper web/extension types and 40 component cases
pass. Shared library builds/strict packaging, workspace peer links, guidance,
touched-file formatting and whitespace checks pass. The native sharing browser
scenario passes in 24.5 seconds (33.1 seconds including its fixture build/start).
These local checks do not claim a new hosted CI or production acceptance result.

### Final PR review (2026-12-13)

Reviewed the hand-written PR boundaries again: request attribution and reply
correlation, native permissions and membership binding, invitation replay/removal,
catalog copying, backup/restore references, transaction custody and cancellation,
consumer integration and the previously qualified Svelte bindings.

- Found and reproduced a deletion-admission mismatch: the transaction-delete
  owner discarded grants with a null membership reference even though native
  permissions and `canDeleteAccount` deliberately preserve those existing grants.
  The owner now delegates directly to that canonical guard. Write/delete/settings
  eligibility share `matchesGrantMembership`; missing deletion permission still
  denies deletion, and a different non-null membership reference remains rejected.
- Native regressions cover deletion with accepted and legacy grants through held
  local durability/tombstone/shutdown, plus rejection of stale membership-bound
  grants before a write. The legacy case failed before the fix and passes after it.
- The creator-removal fixture now includes production initialization metadata.
  The native check observes removal before attempting to reuse the original
  membership ID, and also checks a fresh ID; neither restores access.
- Removed the remaining nested conditional expressions introduced by the PR in
  category update projection, administration evidence and HTTP validation routing.
  Selected write payloads use named functions; native statechart ordering is
  unchanged. No permission declaration, schema, dependency or product copy changed.

Qualification passes: Finance's 1,992 unit/native tests; Local First's 1,498 tests;
15 native Clipper sharing cases; Finance application/service-worker/browser-test
types; Local First library types and packed consumers; Clipper web/extension types;
generated Finance schema consistency; shared library builds/strict packaging,
formatting/lint, guidance, workspace links and whitespace checks. The complete
sharing browser scenario passes in 24.1 seconds (32.6 including fixture startup).
All hosted CI passed at the preceding `800528b3` head; the follow-up commit's
hosted qualification remains tracked separately on PR #65.

### Classification label ownership correction (historical boundary)

The [shared localization rule](../../../../../../.agents/guidance/localization.md#ownership-and-translation)
supersedes the render-time translation boundary below. This checkpoint moved
keys into machine metadata but did not complete machine-side translation;
The subsequent [runtime conversion](../../../../../../specs/005-code-quality-jazz-adoption/spec.md#machine-owned-localization-boundary)
qualifies the new boundary; the checkpoint below remains historical.

Classification control-label definitions belong to the classification machine,
not a presentation-side label registry. This supersedes the earlier reuse
review's label-helper approach. The running state's typed metadata now owns
the noun/action/filter keys and projects them through the validated worker view.
`WorkerClassification.svelte` only translates those selected keys at render time;
CategoryList and TagList receive the resulting DUI labels. The redundant
`management-presentation.ts` module is removed. Existing wording and catalogs
are unchanged, and no translated strings or callbacks cross the worker boundary.

Qualification: all 1,992 Finance tests, application/service-worker/browser-test
types, nine component browser cases and the complete native sharing browser flow
pass. The browser flow exercises category and tag management through the actual
machine metadata; the isolated count-formatting fixture supplies its own labels.

> Original redemption-owner qualification: client (33), adapter (18), owner (71), and native permission (15) tests pass.
> These qualify distinct boundaries, not end-to-end invitation redemption. See
> [native storage](native-storage.md) and [remaining tasks](../../tasks.md). Earlier review gates
> below record the sequence of implementation and qualification.

## Scope and storage mapping

Compose the reviewed admission/transaction boundary into one finite server-owned statechart. No
HTTP endpoint, native table/permission definition or UI is introduced in this review. Native storage
mapping is deliberately app-owned; the exact normalized record and staging contracts below are the
required adapter interface, not an assertion that any local query is authoritative.

The input has credentials plus operationId, invitationId and transient code. There is no body user ID,
role, membership ID or workspace ID to trust. Admission supplies the verified account and its
attributed transaction access. A supplied `read` leaf reads the invitation, that account's current
membership and the authenticated operation evidence in the same exclusive transaction, returning
one coherent authority observation or `unavailable`. If the pinned SDK cannot provide that snapshot,
return unavailable and do not authorize from local absence. Read-tier/completeness qualification is
still mandatory when implementing the native mapping; a complete-looking array is not proof.

Normalized invitation record: id, workspaceId, codeDigest, expiresAt (service epoch milliseconds or
null), revoked, role, and consumed (accountId/operationId/membershipId or null). Membership: id,
workspaceId, accountId. Operation evidence: operationId, invitationId, workspaceId, accountId,
membershipId. Evidence is looked up by verified account and operation ID; foreign or mismatched
records fail closed. Missing records are represented explicitly as null. `role` is an opaque native
app value and is never supplied by the redemption body.

The code comparison leaf checks the supplied code against the private digest using the server's
chosen cryptographic mechanism. It makes no membership decision or storage call. Codes must have
sufficient random entropy; do not use a low-entropy password with an unkeyed digest. Issuance/hash
format and the constant-time native verifier are separate adapter work. No invitation code is
returned, logged, put in a query/path or written into operation evidence.

A trusted service clock is sampled after verification. Expiry means `now >= expiresAt` at this
eligibility check; this is not a claim about authority commit time. Check that all clock/expiry
values are finite. The stage leaf writes exactly the prepared membership, consumed invitation
marker and non-secret operation evidence together in this transaction. It does no querying or
eligibility branching. A single-use tombstone retains digest/consumption for authenticated replay
and status; do not delete the only evidence needed to distinguish used/revoked from absent.

## Decision order and ownership

```mermaid
stateDiagram-v2
 [*] --> validating
 validating --> admitting: valid request
 admitting --> acquiring: authenticated
 acquiring --> reading
 reading --> correlating
 correlating --> verifyingCode: consistent records
 verifyingCode --> checkingEvidence: matching code
 checkingEvidence --> alreadyJoined: same operation and current membership
 checkingEvidence --> denied: prior grant no longer exists
 checkingEvidence --> checkingMembership: no operation evidence
 checkingMembership --> alreadyMember: membership exists
 checkingMembership --> checkingRevocation: no membership
 checkingRevocation --> checkingExpiry: not revoked
 checkingExpiry --> checkingConsumption: unexpired
 checkingConsumption --> preparing: unused
 preparing --> staging
 staging --> committing
 committing --> confirming
 confirming --> finishing
```

Refusals and already-member decisions do not mutate data; roll back the read transaction before
finishing. Those decisions rely on the supplied coherent authority observation, not on a local
persistence receipt. The accepted write path reports joined only after exclusive confirmation.
A repeated accepted operation returns joined only while its exact membership still exists. An old
receipt never recreates access after removal. A current membership can return alreadyMember even
when this invite later expires or is revoked; it grants no new membership or role. For a nonmember,
revocation, expiry and consumption are checked before preparing IDs or staging writes.

The statechart owns one transaction through every path. Control is parallel with work. Cancellation
and shutdown drain admission/acquisition; an acquired handle is retained before checking interruption.
Reads, verification, preparation and staging finish before rollback. Before commit, rollback must
return true to report definite notStarted settlement. After commit invocation, interruption drains
commit/confirmation and preserves actual confirmation or uncertainty. Shutdown outranks cancellation.
There is no automatic retry or background invocation from ordinary app startup.

Unknown commit/confirmation and failed/false rollback return a server-only `retained` resource
handoff (verified account, transaction, optional write receipt, and confirm/rollback capabilities). This transfers ownership to the host; it must
retain and reconcile those resources or clean up its backend owner. Do not discard them on HTTP
response completion or serialize them to a client. A client transport returns only a confirmed
decision; every unresolved server operation remains a transport failure/unknown client settlement.
No promise that a failed rollback released the transaction is made. This handoff avoids leaking
an active handle by clearing it from the finishing actor without an identified next owner.

## Effects and failure boundaries

Each invoked promise executes one leaf: admit, acquire, read one related snapshot, verify one code,
sample clock, generate one membership ID, stage one already-decided batch, issue commit, confirm,
or rollback. A reused effect envelope catches raw exceptions before they become normal actor error
data; unexpected actor failures also have explicit fallback paths. No exception text is in the
public result. The admission result and transaction output must be retained even if interruption
arrives while a promise is pending. Entry/exit actions perform no asynchronous effects.

Terminal actions clear credentials, code/request, admitted capabilities, private records, plan,
transaction and receipt references from context after preparing the result/handoff. Hosts must also
release input objects and never attach raw-input/snapshot inspectors to this secret-bearing owner.
Reference cleanup is not guaranteed memory erasure. The host owns the ready backend session and
is the receiver of any unresolved resource handoff; this operation never replaces/closes it.

## Review and qualification

Implement the contract and statechart first; no tests for this new owner before review. Then cover
every decision, interruption during each effect, stale/mismatched evidence, removal/replay, expiry
boundary, one atomic stage/commit, true/false/failed rollback, commit/confirmation uncertainty and
resource transfer/secret cleanup. Native schema mapping, real bearer admission, denied private reads,
concurrent redemption and exact exclusive read-set semantics remain subsequent integration tasks.
Neither the previous permissive notes fixture nor these generic contracts prove invitation policy.

## Original implementation review status (historical)

Implemented the normalized records/plan/result contracts and `workspace/invitations/authority-workflow`.
The workflow accepts native admission and transaction capabilities without creating an SDK session.
It copies the input body fields on initialization, drops credentials after admission, and drops the
code after verification. Terminal cleanup removes remaining private snapshot/role/capability refs;
unknown settlement instead explicitly hands native resources and confirm/rollback access to the
host. The handoff excludes open/commit capabilities, so it does not offer implicit replay. Its
verified account plus public operation identity supports host-owned status reconciliation.

Recursive effect audit: each promise invokes one capability through a shared exception envelope.
Decision ordering is in guarded states, including matching evidence, removed membership, expiry and
consumption. Stage receives a prepared plan; it cannot select a role from the body. No native schema
query, HTTP transport, transaction callback or global retry loop is hidden in this owner.

Strict TypeScript, focused lint/format, declaration packaging and strict publint pass. No tests were
added/run for this new owner before review. The existing 32 client and 18 adapter tests are separate
prior evidence, not evidence for this new statechart or invitation policy. After review, qualify the
owner, then bind and qualify the native storage mapping before exposing an endpoint.

## Original post-review qualification (historical)

The owner and subsequent simplifications were reviewed and committed before adding these tests.
The focused machine run passes 104 tests: 71 authority-owner tests and 33 client tests. Owner
coverage includes policy ordering, correlated evidence and removed membership, expiry boundaries,
interruption during every asynchronous effect, shutdown priority, rollback failures, uncertain
commit/confirmation, retained-resource transfer and terminal secret-reference cleanup. The client
suite now includes a regression proving caller mutation cannot change the captured redemption
request or its reported operation identity.

An independent package consumer imports the public authority workflow and contracts, executes a
synthetic confirmed redemption, and checks the staged account, role, operation identity and cleanup.
Strict source and consumer TypeScript, declaration packaging, consumer runtime, focused lint/format
and strict publint pass. These checks required no further production-code changes.

The consumer and owner tests use synthetic capabilities. They do not qualify native invitation
permissions, real bearer verification, concurrent redemption, or exclusive read completeness.
The earlier native transaction adapter tests remain separate evidence. Next, bind and qualify the
native storage mapping and security boundaries before exposing an HTTP endpoint or UI. Invitation
redemption remains an explicit operation; it adds no network dependency to ordinary app startup.

## Current client sharing composition (2026-12-12)

The finite client lifetime is now `createAuthorityClientOperation`, with the
existing invitation factory preserving its public command/output protocol through
a thin invoked adapter. Its generic output wraps safe identity separately from
completion; no app invents another issued-request lifecycle. A shared bounded
HTTP leaf and verified account-correlation header qualify transport admission.

`createSharingMachine` composes this owner for an identity-lifetime interaction.
It supports management, authenticated read-only review, explicit acceptance,
issuance, copying, accepted-access removal, workspace departure and status lookup.
The app supplies opaque fixed bundles, native-authority reply projection, current
scope assessment, Window clipboard and caller message descriptors. It supplies
no database schema or dynamic capability policy to the library.

Idle/managing/reviewed/issued/uncertain/succeeded/unavailable states expose safe
subjects, expiry, available actions and selected feedback. Generating/operating/
copying own issued work. Close and scope replacement hide the public view
immediately and drain an issued operation; shutdown keeps priority and joins that
drain before terminal closure. Status retains the original operation ID and exact
non-secret intent, never resubmits an acceptance code and never queues a write.

Transient invitation handles keep codes outside actor input/context/inspection
payloads and general app views. Only a selected transport/clipboard leaf may read
a handle. Review retains it until explicit acceptance; unknown acceptance, normal
completion, scope replacement, dismissal and shutdown release it. A late issued
link during a drain is released before the owner acknowledges closure.
Finance now attaches the owner to its identity shutdown barrier and consumes the
shared dialog with private native bearer/clipboard transport. Its
[application qualification](../../../../../../apps/finance/specs/006-multiple-workspaces/quickstart.md)
records actual owner/recipient browser evidence and the remaining regression/CI
gates. This does not ship sharing in Clipper's private production libraries.
