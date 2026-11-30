# Duplication review: reduced implementation scope

The original review branch bundled 36,591 added lines across unrelated refactors,
schema conversions, migration snapshots, copied test backends and investigation
tools. The owner rejected that scope on November 30. This revision retains three
code-removal changes. The prior implementation and research remain traceable at
commit `868994ec`; they are not accepted or completed work in this revision.

## Included changes

### R17: reuse the existing account store

Clipper's web and extension workers use Local First's existing IndexedDB account
store, the same implementation Finance uses. A small Clipper binding owns the
database name and endpoint/environment key. Remove the custom localStorage
channel, scoped store, write custody and their superseded test fixtures.

The existing application/session owner still owns startup and shutdown. The
extension closes its session before awaiting account-store closure; failure must
not acknowledge closure. Web local-first startup and extension confirmed-sign-in
admission remain distinct. No storage fallback, dual writes or legacy selection
import is added. Existing profiles may need recovery/sign-in once; their stored
account data is not deleted.

### R03: remove the unused note-revision workflow

The reader already uses native Jazz annotation text. Remove the unused custom
note persistence chart, revision mutation/eligibility helpers and their redundant
validators. Preserve historical schema declarations and rows. Verify native note
editing, removal/re-add, permissions and offline settlement through the active
annotation path. This requires no schema migration or generated binding change.

### R04: share the first pair of financial transaction lifecycles

Check saves and independent-transaction saves invoke the existing Local First
domain transaction owner. One Finance adapter owns input validation, financial
result mapping and interruption priority (`CANCEL < INVALIDATE < SHUTDOWN`). Its
domain children own financial reads, eligibility and selected atomic writes.

Local First owns acquisition, staging admission, commit, local receipt, rollback
and detached native custody. Add only the compatible rejection predicate,
rollback evidence and typed domain-interruption hook needed by these consumers.
Existing STAGE-only consumers keep their protocol. Unknown writes remain unknown;
neither actor cancellation nor rollback proves an issued write failed. Retained
receipts follow the admitted database lifetime; no automatic replay is added.

The adapter's running state has parallel control and flow regions. Flow validates,
operates and selects the terminal outcome; control records cancellation, scope
replacement or shutdown while issued work drains. Four explicit final outcomes
share one pure result construction that clears the request. There is no new
Worker host, registry, supervisor or backend abstraction.

## Remaining review work

These items need a smaller design and measurable simplification before another
implementation. They are not included merely because the earlier branch tested
them. Do not copy generated SDK backends or accumulate unreleased migration
snapshots to implement a refactor.

| Item                                            | Disposition                                                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| R01 dialog events                               | Deferred; keep separate from persistence work.                                                          |
| R02 library projections                         | Deferred; demonstrate reduced repeated computation with a focused change.                               |
| R03 note revisions                              | Included: delete the unused active runtime.                                                             |
| R04 financial ownership                         | Included for Check and independent transactions only; bank and transfer adoption deferred.              |
| R05 overview filters                            | Deferred; one owner is the goal, without another synchronization layer.                                 |
| R06 native UI resources                         | Deferred; prove reuse saves complexity across the actual consumers.                                     |
| R07 money formatting                            | Deferred; consolidate existing implementations without changing public behavior.                        |
| R08 Clipper exports                             | Deferred; use a focused package-boundary change.                                                        |
| R09 native schema fields                        | Deferred; specify data compatibility and total migration cost first.                                    |
| R10 canonical validators/types                  | Deferred; compose existing contracts without a validation framework.                                    |
| R11 native enforcement                          | Deferred; separate correctness/behavior changes from refactoring.                                       |
| R12 native preferences/organization/tags/resume | Deferred; replacement must remove custom work rather than maintain two models and conversion workflows. |
| R13 indexes                                     | Retain current indexes; no speculative additions or committed benchmark framework.                      |
| R14 transfer execution                          | Deferred until the shared transaction boundary is accepted.                                             |
| R15 editor attachment                           | Deferred with transfer execution.                                                                       |
| R16 issued-write observation                    | Deferred; preserve the existing exact-write settlement behavior.                                        |
| R17 account store                               | Included: consume the existing shared implementation.                                                   |
| R18 Worker host                                 | Removed; the proposed shared host added more infrastructure than it eliminated.                         |

## Verification for this revision

Run against the reduced tree, rather than citing the superseded broad campaign:

- Rebuild shared packages and check injected consumer links.
- Run Local First checks, unit/model tests, public/packed consumers and native
  IndexedDB account-store tests.
- Run Finance checks and unit/native tests, including transaction-local eligibility,
  interruptions, known rejection, unresolved receipts and rollback failure.
- Run Clipper checks, unit/component tests, production build, Worker/handover and
  extension tests; exercise account restart and annotation offline persistence.
- Check root guidance, tooling, whitespace and the final diff against main.

Fresh November 30 results for the reduced implementation:

| Area        | Result                                                                                                                                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local First | Full `pnpm verify`: checks, 1,368 unit/model cases, public/packed consumers, 60 native IndexedDB cases and Storybook build passed.                                                                                                          |
| Finance     | Types/generated freshness, all 1,852 unit/native cases, 55 affected browser scenarios, 69 Worker-binding cases, production build, 19 PWA cases and 7 stalled/offline startup cases passed.                                                  |
| Clipper     | Full `pnpm verify`: checks, 997 unit/native cases, 34 component cases and production build passed. All 71 web scenarios, 32 Worker cases, 6 native handovers, 12 packaged-extension cases and 12 two-build production-offline cases passed. |
| Workspace   | Shared builds, injected links, all six guidance contexts, 23 tooling cases and whitespace checks passed.                                                                                                                                    |

The first cold Clipper account scenario caught a late Vite discovery of
`delightful-local-first/worker/host-close`. One explicit prebundle entry fixes the
reload; the unchanged scenario passed with an empty optimizer cache, then all 71
web cases passed. No assertion or timeout was changed. The first campaign was
interrupted after the initial failure caused authority-restart cascading failures.

Finance's whole-project format check flags six unchanged/generated files; all
changed Finance files pass. No unrelated formatting or ignore rule is added.
The earlier known intermittent annotation remove/re-add failure was reproduced
on unchanged main; its cause is unconfirmed and this revision does not claim to
fix it.
