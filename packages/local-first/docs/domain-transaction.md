# Domain transaction composition

The `transactions/workflow` subpath exposes `createDomainTransaction` for a
consumer whose read/check/stage decisions belong to a domain chart. It composes
that chart with the existing DLF transaction owner. It opens one transaction;
it does not copy or replace acquisition, commit, local persistence, rollback or
detached custody.

## Public contracts

Import `createDomainTransaction` from `delightful-local-first/transactions/workflow`
and its types from `delightful-local-first/transactions/contracts`.

The factory has four primary type parameters: `Draft`, `Resource`, `Write`, `Receipt`.
An optional fifth concrete child type supports typed domain interruption forwarding.
Consumers supply:

- A typed domain spawn capability receiving the acquired resource, original
  attempt and preparation-report port, and returning the actual domain child.
- A lifecycle capability with `open`, `commit`, `persistLocal`, `rollback` and
  `retainDetached`. These remain native leaves of the existing transaction owner.
- An optional lifecycle `isRejected(error)` predicate classifies explicit native
  commit/local-receipt rejection. Without it, existing unresolved behavior is preserved.

The operation input contains `attempt`. Its output preserves that original
attempt and the existing settlement union, with the consumer's receipt replacing
workspace-specific result data. `TransactionAttempt` is an alias of the existing
attempt contract, including its stable operation/workspace/membership identities;
this extraction does not migrate identities or change legacy workspace APIs.
A receipt must be an actual value, not `undefined`; it represents staged output,
not remote acceptance.

Results optionally carry `rollback` evidence (`confirmed` or `unconfirmed` with
the error). This distinguishes no acquisition from confirmed cleanup without
changing the settlement variants. Unknown commit/receipt failures stay unresolved
even after confirmed rollback; known rejection stays rejected if rollback fails.
A blocked reason survives unconfirmed cleanup as a failed result reason. Original
read/stage/commit/receipt errors survive cleanup failure; the separate rollback
evidence carries the cleanup error.

## Ownership and protocol

```mermaid
flowchart TD
    Caller[Consumer operation owner] --> Public[Domain transaction lifecycle]
    Public --> Controller[Private domain controller]
    Controller --> Native[Existing DLF transaction owner]
    Controller --> Domain[Consumer domain child]
    Native -. READ and STAGE requests .-> Controller
    Domain -. PREPARED and completion receipt .-> Controller
```

Only `CANCEL` and `SHUTDOWN` are public lifecycle commands. Native read/stage
request and reply messages are private to the controller. The domain receives a
`PREPARED` report capability and accepts `STAGE`; it must perform the selected
mutation before it completes with a receipt. Existing consumer charts may use
self-only `STAGED` acknowledgment to preserve queued-effect ordering.

An optional third argument, `{ interruptDomain(child, event) }`, forwards CANCEL/
SHUTDOWN to a concrete child that supports them. It is a command forwarding leaf,
not a second transaction owner. Existing STAGE-only children are unchanged and
receive no new commands. The controller retains the typed forwarding port only
while that domain is owned. Consumers can drain an issued read and stop before
their next domain step; DLF still chooses rollback/commit/settlement.

The controller spawns the selected domain after native acquisition and read
admission. Its `reading` state waits for preparation assessment; `awaitingStage`
waits for DLF's stage permission; `staging` waits for the domain result. Domain
failure rejects the pending read or stage promise, allowing DLF to select
rollback/settlement. Exiting the controller's domain-processing state stops the
domain child and releases its reference; the native owner continues through
commit/settlement. No domain facts are attached to a native transaction handle.

Cancellation and shutdown go to the existing transaction owner and wait for its
actual result; they do not forcibly stop an issued write. Native detached custody
stays with DLF's existing owner. Domain eligibility, mutation choice, scope policy
and remote-receipt interpretation remain consumer-owned. The generic modules have
no Jazz, Clipper, schema, route or localization imports.

## Extraction review and qualification

This first implementation preserves Clipper's existing bridge statechart and
ordering, parameterizes its native resource and receipt, and exposes it through
DLF. Clipper's local resource defaults and native adapter remain in Clipper.
The existing workspace creation export is unchanged.

After implementation review and approval, the domain-free protocol tests cover
admitted/blocked reads, mutation-before-completion, read/stage failure,
cancellation during acquisition/read/stage/commit, rollback failure, unknown
commit/local-persistence outcomes, and forced-stop custody of an issued commit.
They preserve exact
original attempt and receipt identities. A generated interruption campaign uses
an independent behavioral model, seed `20261110`, and 150 runs.

The workspace transaction and scoped-form regression selection passes 247 tests
across ten files. Strict library checks, package generation with strict publint,
and the complete package-consumer command also pass. The new public consumer
fixture exercises the runtime export and checks that read/stage requests remain
outside the public actor protocol. Formatting, lint and whitespace checks pass.

The reviewed merged DLF uses Jazz alpha.59; Clipper pins an adapted alpha.60
artifact. This generic source extraction does not upgrade either backend adapter.
Clipper's initial compatible archive overlaid only the two new bridge modules and exports
onto its existing alpha.60 package, preserving all native adapter bytes. Its
existing recovery-view patch applies separately at installation. Clipper's full
663-test unit/native integration suite, web
and extension type checks, vendor verification and production build pass against
that archive. Clipper's pnpm commands use its managed Node `24.22.2`; DLF's local
checks use Node `25.2.1`, supported by DLF. Against the installed artifact,
Clipper's six worker browser tests, 12 packaged-extension tests and eight
production offline tests also pass. The offline suite includes linked, existing
and expired-credential accounts across complete browser restarts, persisted
offline edits and reconnection. This qualifies the extraction's current consumer
paths; it does not complete the broader workflow-hardening specification or
establish remote durability for arbitrary consumers. The subsequent compatible
artifact also includes the qualified owned-operation supervisor; see
[consumer adoption](owned-operation.md#consumer-adoption) for its source pin,
ten caller migrations and final 673-test consumer qualification.

## Private staging acknowledgement

The public `TransactionDomainChild` protocol requires only `STAGE`. A child's
post-mutation `STAGED` acknowledgement belongs in `schemas.internalEvents`. Queue
the selected mutation first, then native self-delivery with `enq.sendTo(self, ...)`;
a thrown mutation must prevent acknowledgement and receipt/commit. The package
consumer checks that a private-acknowledgement child composes with the bridge and
that application code cannot send that acknowledgement. Transaction settlement
and custody remain unchanged.

## Finance adoption on the current beta contracts

The R04 first-consumer batch composes Finance Check and independent-transaction
persistence with this public owner on XState `6.0.0-beta.1`, Jazz `2.0.0-beta.1`
and Node `24.22.2`. The earlier alpha qualification above remains historical.
Finance retains canonical validation, interruption priority, financial eligibility
and mutations; DLF owns the sole acquisition/commit/receipt/rollback lifetime.

The additive rejection predicate, rollback evidence and typed interruption hook
are qualified by 1,368 shared unit/model cases, strict types, package/publint,
packed consumer checks and 60 account-store cases. Existing STAGE-only consumers
remain valid without interruption forwarding. Finance's 1,852 unit/native cases,
270 production browser cases, nine presentation cases, 69 native worker-binding
cases, 19 PWA/cold-start cases and seven stalled-connection/startup cases pass. Clipper's full static/unit/component/build,
browser, worker/handover, packaged-extension and two-build production-offline
campaigns also pass against the shared package.

See the [ownership and qualification record](../../../specs/005-code-quality-jazz-adoption/transaction-ownership.md)
for actor ownership, native evidence, remaining bank mapping adoption and the
issued-write tracking contract needed before transfer adoption. Partial multi-write
recovery remains Finance-owned.

Finance's bank mapping follow-up uses the same native owner with bank-specific
unchanged/rolledBack/unresolved result adaptation. Its required original-error
preservation correction is qualified by eight added phase/cleanup cases and the
complete 1,376-case shared suite. See the
[bank ownership record](../../../specs/005-code-quality-jazz-adoption/bank-mapping-ownership.md)
for native policy evidence and final consumer qualification.

## Owned issued-write observers

`DomainTransactionOptions.observeWrite` optionally spawns a state-owned observer
for the exact committed handle, staged receipt and original attempt. Use it when observation has
its own identification, reporting and local-wait states. Do not manually start
an actor from `persistLocal`. Without this option, the existing native persistence
leaf remains the path used by default consumers.

The observer returns `TransactionWriteObservation`: tracking evidence and local
settlement are independent. Confirmed local durability completes the native
transaction normally; failed metadata reporting appears separately in the domain
result's optional `observation.error`. Unresolved native settlement still follows
the original rejection/rollback/custody policy. A crashed observer rejects the
pending persistence request instead of stranding the native owner. The observer
owns its issued native observations through shutdown/forced stop as required by
its host integration; the generic owner does not infer native cancellation.

The workspace persistence capability receives `(write, attempt)` so the domain
controller can route its private observation request through the admitted owner.
Existing one-argument implementations remain valid and can ignore the additional
identity. Domain lifecycle leaves retain their existing one-argument contract.
The public packed consumer covers this observer path, while its original
STAGE-only and private-acknowledgement checks remain in place.

Native write failures optionally carry their actual `phase` (`commit` or
`localPersistence`). Cleanup failure preserves that phase alongside the original
error. Consumers need not infer a native failure stage from missing metadata or
private child paths; no phase is invented for pre-commit cleanup uncertainty.

Backends whose issued work cannot safely be rolled back may select the immutable
`cleanupAfterIssue: 'retain'` lifecycle policy. Commit and local receipt errors
then finish with their actual settlement evidence and hand off exact native
custody. Read/stage errors and pre-issue interruption still roll back. Omission
preserves the existing rollback cleanup policy; confirmed cleanup never proves
an uncertain commit did not persist.
