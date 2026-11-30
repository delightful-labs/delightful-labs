# R04 shared financial transaction ownership

Status: first Finance consumer batch implemented, qualified and committed as
`7c176488`; R13 research is committed as `ab01525f`. Bank mapping adoption is
also qualified in the [bank follow-up](bank-mapping-ownership.md). The actor
tree below was recorded before the first implementation. The user authorized
continuing implementation through tests. The first batch includes no production
schema, SDK/dependency, copy or deployment change.

## Actor tree and ownership

Finance's existing caller/save owner invokes a thin Finance persistence adapter.
That adapter validates the canonical input before acquisition and owns its
existing CANCEL < INVALIDATE < SHUTDOWN precedence and form-result mapping.
It invokes the public DLF domain transaction, which retains the existing DLF
transaction owner plus one Finance domain child. DLF exclusively owns acquisition,
read/stage admission, commit, local receipt, rollback and detached native custody.
The Finance domain child owns Check create/edit selection, transaction/tag reads,
transfer eligibility, Check-account move assessment, planning and selected writes.
No financial schema/policy or partial multi-write recovery moves into DLF.

The first consumers are Check persistence and independent-transaction persistence.
Bank-account mapping and transfer create/link are assessed after this pair; R14–R16
remain subsequent tasks. Clipper keeps its current domain protocol and lifecycle.

## Narrow compatible contract extensions

- Optional lifecycle `isRejected(error)` classifies a known commit/local-receipt
  rejection; absence preserves current unresolved behavior. Unknown commit/receipt
  failures remain unresolved even if rollback returns true. Failed rollback must
  not erase a known rejection.
- Optional output rollback evidence distinguishes confirmed cleanup from no
  acquisition, and preserves unconfirmed cleanup separately from write rejection.
  Existing settlement variants remain; callers may ignore the additive fact.
  A blocked domain reason survives failed rollback for Finance's recovery mapping.
- An optional typed domain-interruption hook forwards CANCEL/SHUTDOWN to a child
  that supports them, using an inferred concrete child type. Existing STAGE-only
  children need no new commands. This lets Finance drain an issued preparation
  read and stop before the next selected read or mutation. DLF remains the only
  transaction lifetime owner. No flags are written onto native handles.

Finance maps INVALIDATE to DLF CANCEL while retaining scopeChanged in the adapter
state; SHUTDOWN wins over earlier cancellation/invalidation. Once commit is
issued, all interruptions wait for its exact receipt. Before commit, an acquired
transaction is rolled back only after issued domain work drains. Stopped/crashed
or unresolved owners transfer the actual acquisition/pending/commit receipts to
Finance's database-lifetime custody, without replay or inferred rollback safety.

## Qualification plan

Exercise validation/refusal before opening, acquire/read/stage/commit/local-wait
interruption, shutdown precedence, read/stage failure, explicit rejection,
rollback false/error, unknown issue/settlement, forced-stop custody, scope identity
and atomic Check/tag/transfer-eligibility behavior. Preserve existing result IDs
and form settlements. Replace old private actor-path test seams with controlled
native capability observations, not weaker assertions. Run shared owner/model,
package/packed consumer, Finance native/domain/browser/offline and Clipper consumer
qualification appropriate to the changed shared contract. Build/sync before
servers; preserve user ports/data and use the isolated review worktree.

## Implementation and remaining adoption

The shared lifecycle accepts an optional native rejection predicate and returns
additive rollback evidence. Failed rollback preserves a known rejection and its
separate cleanup error; blocked domain reasons survive unconfirmed cleanup.
The optional interruption hook retains a typed command port while the concrete
domain child is owned. Default STAGE-only consumers receive no new commands.
Native-owner failure has an unresolved terminal path; domain-error handling checks
actor and session identity so it cannot consume another invocation's failure.

Finance's common adapter validates before acquisition, maps its original
interruption priority and FormSettlement, and keeps detached receipts in a
WeakMap keyed by the admitted database, following Finance's existing workspace
custody lifetime. The underlying native transaction/chart is exclusively DLF's.
The legacy shared attempt contract still includes membershipId; Finance uses its
stable operation ID for that unused correlation field, not a membership lookup
or claim about a financial account's membership identity.

The Check chart selects create/update and stages only the Check. The independent
transaction chart owns related edit/transfer reads, Check-account move eligibility,
tag selection assessment, planning and its selected atomic writes. Archived and
ambiguous tag eligibility are explicit chart decisions before ID allocation.
The existing Check/tag/ledger fields, caller IDs and recovery reasons are retained.

The first-consumer batch is deliberately the pair identified by R04's original
review. The expanded actor review's remaining adopters were traced:

- Bank mapping (`bank-sync/account-write-transaction.ts`) is the next compatible
  single-transaction adopter. It also has a meaningful unchanged result and
  provider/destination checks plus ordered create-account/link mutations. Keep
  those in a bank domain child and map unchanged/rolledBack/unresolved through
  a bank-specific adapter; the form adapter must not convert unchanged to failure.
  The shared owner, rollback evidence and interruption hook now support that
  adoption without another native transaction chart. See the [bank follow-up](bank-mapping-ownership.md)
  for its implementation and qualification.
- Transfer create/link additionally identify each exact issued write, report its
  native transaction ID through trackWrite, then await local durability. Those
  are separate fallible steps, not a persistence leaf to combine in one promise.
  R16's issued-write actor must preserve custody even if identification/tracking
  fails before those workflows adopt the shared owner. Marker-clear/final-delete
  partial success remains Finance-owned. R14/R15 then consolidate their execution
  and editor attachment lifetimes against the resulting operation contracts.

R04 is not advertised as removing every bank/transfer transaction chart in this
batch. The first pair establishes the shared contract and removes their duplicate
commit/settlement/rollback charts; the remaining adoption work stays explicit.

## Completed qualification

- Local First final verify: strict format/lint/types, 1,368 unit/model cases,
  package/publint, complete packed consumer checks, 60 account-store cases and
  Storybook build all passed. Its shared-owner targeted selection passes 52 cases.
- Finance: all 1,852 unit/native cases passed against the final packaged shared
  source; canonical type checking reports
  zero errors/warnings. Three new native cases exercise actual scoped Jazz
  Check/ledger/tag receipts, interrupted transaction-local reads, and a lost local
  acknowledgement after an actual persisted write with no replay. Synthetic
  acknowledgement loss is an explicit test seam, not a native rejection claim.
- Finance production browser campaign: 270 application/authentication/permission/
  workspace cases and nine presentation cases passed. This includes Check-account
  moves, tag-only edits, imported offline edits, archived-tag rejection without
  partial data, scope replacement and permission withdrawal.
- Existing persistence tests retain their full result assertions. Tests that
  previously replaced private opening/staging actors now inject interruption
  through the native capability boundary. They observe native calls directly,
  since grandchildren's internal snapshots no longer belong to the parent form.
- Clipper: vendor, format, lint, web/extension/service-worker types, 1,028
  unit/native cases, 34 component cases and production build passed. All 71 browser
  cases across 11 isolated backend scopes, 32 worker browser cases, six handover
  cases, 12 packaged-extension cases and two fake-data cases passed. The production
  offline campaign passed all 12 cases against two builds, including linked/local/
  expired-credential identities, worker termination, two full offline browser
  restarts, retained annotation edits and reconciliation to another profile.
- Finance browser-test TypeScript and all 69 native worker-binding cases passed.
  The canonical same-origin production build and all 19 PWA/cold-start/emitted-
  worker cases passed, including offline expense/income detail and transfer
  reopening after full browser/database-worker exit.

- Finance's final seven production startup cases passed: full cold/offline
  restarts with retained local edits, opened-but-unanswered and later-stalled
  connections, live grants, native server rejection after local success and bank
  history recovery. No retries, timeout increases or exclusions were added.

All campaigns ran sequentially within each app in the isolated review checkout
with Node `24.22.2`, pnpm `10.28.0` and disposable authorities/profiles. Shared
libraries were built/synchronized before consumer qualification. User listeners
and data were preserved. No application schema, catalog, dependency or deployment
change is included; R13's research artifacts remain preserved.

Reproduction commands from their owning directories:

- Workspace: `pnpm build:libraries`.
- Local First: `pnpm verify`.
- Finance: `pnpm test:unit --run`, `pnpm check`,
  `FINANCE_E2E_PORT=5190 pnpm test:e2e`, `pnpm test:worker-bindings`,
  `FINANCE_PREVIEW=true FINANCE_EPHEMERAL_JAZZ=true PUBLIC_JAZZ_SERVER_URL=same-origin pnpm build`,
  `FINANCE_EPHEMERAL_JAZZ=true PUBLIC_JAZZ_SERVER_URL=same-origin pnpm test:pwa`,
  then `FINANCE_EPHEMERAL_JAZZ=true pnpm test:startup`.
- Clipper: `pnpm verify`, `pnpm test:e2e`, `pnpm test:worker`,
  `pnpm test:extension`, `pnpm test:fake-data`, then `pnpm test:offline`.

The bank-specific adopter is implemented in the linked follow-up; consumer
qualification is complete in the [bank record](bank-mapping-ownership.md). R16
must precede transfer transaction adoption so issued-write identification/tracking remains explicit;
R14/R15 then consolidate transfer execution/editor lifetimes. This batch is
complete without claiming those remaining items are complete.

## Overnight completion of remaining adoption

Bank mapping, transfer create/link, typed transfer execution and editor attachments
are now implemented. R16 observes exact issued writes under the shared native
owner. A narrow observer capability and immutable retain-after-issue policy
preserve financial custody without copying a second transaction lifecycle.
Unlink/delete intentionally retain their multi-write recovery charts while sharing
every issued-write observation. Earlier "remaining adopter" notes above describe
the original first-consumer batch. The [combined review](overnight-review.md)
owns the final actor tree, qualification and retained decisions.
