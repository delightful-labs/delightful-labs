# State-machine duplication and extraction candidates

**Reviewed**: 2026-11-24  
**Baseline**: `455b1ca4dec38b6413d191e8596117538ce958b4`  
**Method**: Source and actor-tree review; no implementation or behavioral tests

The strongest confirmed repetition is in Finance. Similar state names alone do
not establish a shared responsibility. Extract the owner of a meaningful operation
and its complete lifetime, not isolated cancellation flags or arbitrary snippets.
Prefer existing shared actors before creating another lifecycle implementation.

## A1 / R04 — Financial transaction ownership

The following evidence describes the review baseline under
`apps/finance/src/lib/machines`. The [implementation record](transaction-ownership.md)
tracks the completed first pair; [bank mapping](bank-mapping-ownership.md) is also
qualified. Transfer create/link and R14–R16 are now implemented; see the
[combined review](overnight-review.md). Baseline evidence:

- `transactions/check-create-persistence.ts`, committing/settling/rollingBack
  beginning around line 227.
- `transactions/independent-transaction-persistence.ts`, the equivalent lifecycle
  beginning around line 596.
- `bank-sync/account-write-transaction.ts`, which separately declares open,
  commit, local settlement, rollback, interruption, and terminal settlement.
- Transfer creation/linking also own related transaction lifecycles and should be
  assessed after the first two consumers establish the required shared contract.

`persistence/jazz-transaction-actors.ts` shares individual native leaf actors but
does not share the lifecycle chart. Reusing open/commit functions still leaves
duplicate cancellation, rejection, rollback, and unknown-settlement decisions.

**Recommendation**: adapt the first pair to Local First's existing
`machines/workspaces/domain-transaction.ts` and transaction owner, adding a narrow
contract extension only if required. Assess bank mapping and transfer creation/
linking for adoption afterward. Do not force workflows with partial multi-write
success into a single-transaction contract. Keep domain assessment/mutations,
atomic rechecks, write tracking, and financial failure mapping in Finance.

Acceptance: interrupt before/during acquisition, before commit, after issued
commit, and during settlement; preserve known rejection versus unknown outcome,
rollback failure, exact resource custody, scope identity, and shutdown precedence.

## A2 / R14 — Four transfer mutation execution branches

`apps/finance/src/lib/machines/transfers/internal-transfer-mutation-owner.ts`
repeats execution scaffolding in `running.work.creating` (line 589), `linking`
(643), `unlinking` (697), and `deleting` (751). Each invokes the selected domain
operation, wraps output with request/operation identity, handles failure, queues
new requests under the same admission rule, forwards cancellation to the current
child, removes canceled queued requests, and handles legacy scope replacement.

**Recommendation**: one Finance-owned invocation boundary for a selected transfer
mutation, with a typed operation input/output union and a shared execution/drain
lifetime. Keep queue admission, bound scope, drain requests, and dispatch policy
in the existing mutation owner. Keep the four actual financial operations as
distinct children. Evaluate the existing Local First `createOwnedOperation`
contract for the child-custody part; do not create a second universal dispatcher.

Common queue/admission handlers may also move to the nearest semantically common
ancestor. Confirm XState handler selection and parallel-region priorities before
hoisting them: reducing lines must not change which region consumes an event.

Acceptance: all four typed results, child error, queued cancellation, active
cancellation, fresh/stale scope commands, late completion, unresolved drain,
repeated drain request, and shutdown while another request is queued. Retain
one result recipient and one exact request ID through every branch.

## A3 / R15 — Nested transfer lifecycles inside transaction editing

`apps/finance/src/lib/machines/transactions/transaction-edit.ts` repeats
`operating.active`, `operating.replacing`, and `operating.closing` under link
(line 914), unlink (1197), and deletion (1485). The regions repeat active-child
shutdown forwarding, waiting for completion/error, suppressing obsolete results
after scope replacement, clearing request fields, and shutdown taking precedence
over replacement. Their target paths differ, but the lifetime policy is alike.

**Recommendation**: a reusable Finance operation-lifecycle child, instantiated
for link/unlink/delete. It owns active execution, replacement intent, close intent,
and waiting for actual settlement. Return typed completion including interruption
reason and the actual operation outcome/settlement. Parent regions keep domain
eligibility, confirmation, result interpretation, presentation metadata, and
operation-specific success events/navigation. Reuse the existing mutation-request
protocol rather than issuing a second request to the mutation owner.

Coordinate A2 and A3: they are different levels of ownership. A2 owns queued
financial execution; A3 owns the editor attachment's interest in that request.
Do not add a generic actor at both levels that redundantly claims native custody.
Do not reduce `replacing` and `closing` to one stopped flag: their parent outcomes
are different and precedence must remain observable.

Acceptance: scope A → B → A rejects an old A result; shutdown after replacement
wins; success after detachment cannot publish old feedback; native financial work
still drains; operation failure never strands the parent waiting for an already
failed child. Preserve deletion's distinct recovery and navigation behavior.

## A4 / R16 — Issued-write identification, tracking, and local settlement

`apps/finance/src/lib/machines/transfers/internal-transfer.ts` repeats
`identifyingClearWrite` → `settlingClearWrite` for unlink (around lines 634/661)
and delete (1217/1247), and repeats the identify/track/settle sequence for final
relationship/record deletion. Transfer create/link also identify and settle writes.
The two high-level unlink/delete charts share marker-clear preparation, but their
final writes and recovery outputs differ.

**Recommendation**: first extract a Finance-issued-write settlement actor taking
the exact already-issued handle and tracking identity. It owns obtaining the
transaction ID, reporting it through the existing tracking contract, and waiting
for local durability, with explicit failure output. It must retain issued work
through interruption; stopping an async wait cannot undo the write.
Failure to acquire/report the ID must not discard custody or skip a still-required
settlement observation; distinguish tracking failure from durability failure.

Keep the parent decision to issue the write, the interruption check between clear
and delete, the destructive selection, and `recoveryRequired`/phase mapping in the
domain chart. Parent output must retain whether an earlier phase was already
locally durable. Do not replace this multi-stage behavior with a generic promise
that clears markers, deletes rows, and reports a boolean.

After that extraction, reassess whether a full shared marker-clear child removes
additional meaningful logic. It is a secondary candidate, not an additional
mandatory abstraction. Current Jazz support may also permit revisiting the staged
unlink sequence, but a structural deduplication must not silently alter its
financial/permission semantics.

Acceptance: transaction-ID acquisition failure, tracking callback failure, local
settlement failure, interruption after issue, late receipt, and successful clear
followed by failed final deletion. No second write is issued merely to retry
tracking or settlement, and local persistence never implies remote acceptance.

## Already shared: preserve these owners

- Finance `machines/forms/scoped-form-readiness.ts` directly re-exports Local
  First's readiness actor; the other scoped-form adapters delegate to shared
  factories. Similar filenames here are not independent statecharts to merge.
- Clipper library, reader experience, annotations, and image queue already use
  `machines/storage/sync-owner.ts`, which owns receipt watchers. Per-feature status
  projections are not four separate remote-acceptance implementations.
- Clipper annotation/image/storage operations already use Local First's owned
  operation and domain transaction primitives. Improve those public contracts
  when needed rather than copying their charts into a new app supervisor.
- Shared workspace lifecycle work has its own existing specification. Coordinate
  it there; this review does not create another workspace extraction project.

## Extraction order and limits

Recommended order: A1's first transaction pair; A2's four execution branches;
A3's nested editor lifecycles; then A4 if its phase ownership still duplicates
after those changes. A4 can also precede A1 if the implementation design makes
it a needed primitive. Keep each review focused and verify the complete affected
actor tree. Savings overlap; do not add their line counts as independent totals.

Do not introduce a shared cancellation actor merely to remove repeated
`active/cancelling/closing` nodes. A separate actor would need reports and
coordination that may cost more than those declarations. Use ordinary pure
helpers or supported state configuration composition for small repeated
calculations; reserve actors for independent responsibilities and lifetimes.

The proposed boundaries follow [XState v6 invocation ownership](https://stately.ai/docs/xstate/v6/invoke)
and the pinned installed documentation. Leaving an invoking state stops its child,
so graceful-drain states must continue owning the invocation until the existing
operation reports its actual terminal result. The overnight implementation now shares the A2 execution, A3 attachment and A4
issued-write owners. A1 transfer create/link use the existing DLF transaction
owner; unlink/delete retain explicit multi-write recovery. Current qualification
and remaining browser gates are recorded in [the combined review](overnight-review.md).
