# R04 bank mapping adoption

Status: bank adoption and shared error preservation implemented and qualified. The design below was recorded before implementation. The user
requested committing the completed R13/first-consumer work and continuing through
tests. Those batches are committed as `ab01525f` and `7c176488`.

## Actor tree and ownership

The existing bank operation/account-write tree retains admission, passkey and
credential authorization, preliminary queries, scope replacement and link ID
allocation. Its finite transaction child becomes a database-bound factory,
matching the parent factory's admitted dependency. Input contains the selected
request and allocated link ID, rather than passing the same database again.

The bank adapter invokes the public Local First domain-transaction owner and
forwards CANCEL/SHUTDOWN. Local First owns acquisition, commit, local durability,
rollback, exact native custody and shutdown precedence. Reuse Finance's existing
native lifecycle capability and database-lifetime detached-receipt store; do not
add another lifecycle chart or receipt registry.

The bank domain child owns transaction-local provider-link/destination reads,
duplicate-link and occupied-destination refusal, account tenancy/archive/currency
eligibility, unchanged creation, selected account creation, and selected link
insert/update. It reports preparation before staging. Its interruption region
allows issued reads/writes to drain and prevents subsequent work. Account staging
and link staging remain separate so cancellation after account insertion can
stop before issuing the link. Eligibility rechecks remain in the same transaction
as writes; no schema, policy, provider credential or UI change is selected.

## Outcomes and deliberate corrections

- An already satisfied create reports blocked preparation with the bank-owned
  unchanged reason. Only confirmed cleanup produces unchanged/rolledBack.
- Domain refusals retain mapping/account_already_linked errors; native read/stage
  errors retain the exact error through shared failure output.
- No acquisition is notStarted. Confirmed pre-commit cleanup is rolledBack.
  Successful local receipt is locallyPersisted. Unknown commit/local-receipt
  failure remains unresolved even if rollback returns true: the old chart's
  rolledBack assertion did not prove the issued write was rejected.
- The bank protocol retains its existing four settlement values. An explicit
  native rejection with confirmed cleanup maps to rolledBack; unconfirmed cleanup
  maps to unresolved while retaining the exact rejection error. Local First's
  internal result still separates rejection from cleanup evidence. Parent bank
  Result success/failure and resource-release contracts are unchanged.
- Drain both related destination reads before releasing the transaction, including
  when one rejects. The previous Promise.all could reject before its peer drained.
- A forced stop/crash transfers actual receipts to Finance's database-lifetime
  custody without replay, rather than losing the bank chart's private handles.

## Affected coverage and qualification plan

Update transaction tests and mapping fixtures to observe native capability calls,
not the old private opening/committing/settling state paths. Preserve full result,
write order, unchanged, refusal, priority and no-commit assertions. Keep the real
bank parent chain and lock/credential lifetime tests. Add related-read rejection
and interruption drain cases, unknown settlement with confirmed rollback, native
rejection, forced-stop custody where observable, and actual full-policy Jazz
create/remap/unchanged/atomic-failure coverage. Inspect installed SDK and pinned
XState docs; use only supported APIs and strict types.

Run targeted bank/native tests, canonical Finance types, full unit suite and
relevant production browser bank/offline tests, plus final touched-file formatting
and whitespace checks. A targeted bank assertion exposed that shared failed-rollback mapping replaced
the original operation error. Preserve it and keep cleanup error solely in the
existing rollback evidence; add eight shared boundary cases and requalify Local
First and Clipper. No public contract extension is needed. Finish
checks/builds before browser campaigns and preserve user listeners/data in the
isolated review worktree. Do not add retries, timeouts or weaken assertions.

## Completed implementation and qualification

The database-bound factory replaces repeated database input at invocation. Finance
exports its existing lifecycle capability for both consumer families; the same
WeakMap custody store is reused. The bank adapter retains its existing
unchanged/rolledBack/unresolved protocol. The domain child contains no native
acquisition/commit/settlement/rollback chart.

An existing bank assertion exposed original-error loss during failed shared
rollback. The assertion was preserved. The shared mapper now retains the original
operation error and records the cleanup error in the existing rollback evidence,
with no public contract extension.

All checks use Node `24.22.2`, pnpm `10.28.0`, pinned XState `6.0.0-beta.1` and
Jazz `2.0.0-beta.1` in the isolated review checkout. Shared libraries were built
and synchronized before consumer campaigns; checks/builds and browser servers
were sequential within each app, with distinct available ports and disposable
authorities/profiles. No retry, timeout increase, exclusion, schema, permission,
catalog, dependency, deployment or user-data change is included.

- Local First: all 60 targeted transaction cases, including eight new original-
  failure/cleanup cases. Complete verify passed: 1,376 unit/model cases, strict
  format/lint/types, package/publint, packed consumers, 60 account-store cases and
  Storybook build. Root library build/synchronization passed.
- Finance: zero canonical type errors/warnings and all 1,861 unit/native cases
  across 142 files. The 48 focused bank cases cover outcomes, exact issued-receipt
  custody, ordered writes, related-read rejection/draining, interruption priority
  and real parent mapping/lock behavior. Three full-policy native Jazz cases
  verify accepted create/unchanged/remap with global receipt confirmation,
  staged-account rollback after synthetic link failure, and local completion
  followed by actual permission rejection after connection revocation. The last
  case checks the exact original handle and absence of both rows after rejection.
- Finance browser: all 49 bank-sync/bank-sync-offline/transaction-edit/offline-access
  cases passed, including the owner/admin/member/grant/viewer matrix. Canonical
  production build, all 19 PWA/cold-start/emitted-worker cases and all seven
  stalled-connection/startup cases passed. Saved transaction/transfer details,
  retained offline edits, live grants, native later rejection and bank history
  remain qualified across full browser restarts.
- Clipper: complete verify passed (vendor/format/lint, web/extension/service-worker
  types, 1,028 unit/native cases, 34 component cases and production build). All 71
  general browser cases, 32 worker browser cases, six handover cases, 12 packaged-
  extension cases, two fake-data cases and 12 two-build production-offline cases
  passed. Offline tests
  include linked/existing/expired identities, worker termination, retained edits,
  two full offline browser restarts and reconciliation to another profile.

Unit rejection selection uses the supplied classifier seam; actual permission
rejection is exercised using the native receipt above. Ordinary bank saves still
wait only for local persistence; no global wait or online requirement was added.
Forced-stop custody coverage observes an issued commit/local receipt, its exact
acquired native transaction and absence of replay. It does not establish automatic
reclamation of every forcibly stopped domain preparation read; no new cleanup
service or inferred native rollback safety is introduced here.

## Reproduction and next step

From each owning directory, with the environment above:

- Workspace: `pnpm build:libraries`.
- Local First: `pnpm verify`.
- Finance: `pnpm test:unit --run`, `pnpm check`, then
  `FINANCE_E2E_PORT=5190 pnpm exec playwright test tests/bank-sync.e2e.ts tests/bank-sync-offline.e2e.ts tests/transaction-edit.e2e.ts tests/offline-access.e2e.ts`.
- Finance production/offline:
  `FINANCE_PREVIEW=true FINANCE_EPHEMERAL_JAZZ=true PUBLIC_JAZZ_SERVER_URL=same-origin pnpm build`,
  `FINANCE_EPHEMERAL_JAZZ=true PUBLIC_JAZZ_SERVER_URL=same-origin pnpm test:pwa`, then
  `FINANCE_EPHEMERAL_JAZZ=true pnpm test:startup`.
- Clipper: `pnpm verify`, `pnpm test:e2e`, `pnpm test:worker`,
  `pnpm test:extension`, `pnpm test:offline`, then `pnpm test:fake-data`.

This completes the bank mapping R04 batch. R16 issued-write identification/tracking
is next, before transfer transaction adoption and R14/R15 execution/editor
consolidation. Partial multi-write recovery remains Finance-owned. No commit of
this continuation is included; the user-authorized preceding commits are recorded
above.
