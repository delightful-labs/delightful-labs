# Transaction loading feedback

## Problem and ownership

The application can report `ready` while the selected transaction subscription is
still pending. `TransactionEditEntry` used application readiness plus an absent
initial transaction to render `transactions.unavailable`, bypassing the form's
`loading` decision and producing contradictory feedback.

The existing worker-owned transaction availability machine remains the sole
readiness owner. Its input is the scoped `TransactionEntryObservation`; initial
facts and subsequent `OBSERVE` events carry session, workspace, transaction identity,
query loading/failure and locally observed records. Its lifetime remains the
scoped form's lifetime, with existing invalidation and shutdown ownership.

## Change

- Preserve session/workspace checks and failure-before-loading precedence.
- Preserve `loading` until the selected query and supporting observations resolve.
- After loading and failure checks, select `transactionUnavailable` when an actual
  transaction ID is selected and its record is absent. This takes precedence over
  edit permissions and account/category requirements, including a viewer without
  grants or a selected workspace with no accounts.
- Keep malformed or incompatible record references in `unavailableReference`.
- Translate the new outcome using the existing `transactions.unavailable` message
  through form feedback. Remove the page's independent unavailable paragraph.
- Continue reassessing observations so a later locally available record can enable
  the form. An empty observation is not a claim of permanent global absence.

No new effects, subscriptions, dependencies, translation strings or persisted data
are introduced. The worker schema derives reasons from `TRANSACTION_ENTRY_REASON`.

## Verification

- Transaction availability tests cover pending observations with no record or a
  null record, resolved absence, failure precedence, and creation without a
  selected transaction.
- Worker integration tests render the actual transaction page from the real
  application/form machine's view while the application is ready. Loading excludes
  the unavailable message, resolved empty detail renders it once, a later record
  enables editing, and read failure renders failure feedback without absence.
- The existing A → B → A test retains its stale-report, stale-command and
  subscription-cleanup checks, using `transactionUnavailable` for resolved absence.
- The three focused suites passed all 158 tests, including missing transactions
  when accounts, membership, grants or categories are absent.
- Temporarily restoring the old page paragraph made the rendering regression fail
  on the premature unavailable message. The fixed page was restored afterward.

- Both failing transaction browser cases reproduced before correcting the guard
  order. All six transaction detail browser scenarios then passed, including
  workspace isolation, missing IDs and viewer/member access.
- The separate cold-offline CI trace showed navigation trying to close a dialog
  that had already received Close but had not finished disappearing. The startup
  test now awaits dialog closure before invoking the navigation helper.
