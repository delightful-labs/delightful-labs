# Reconnect existing SimpleFIN accounts

The reconnect button must find existing accounts after workspace restore or
credential replacement without creating accounts or fetching transactions.
Restore remaps workspace/account IDs, invalidating the generated-ID-only lookup.

Keep the existing reconnect child as operation owner, scoped to the admitted user,
workspace and connection. Its states remain identifying → reading → checking →
writing → advance, ending in complete or failed. Cancellation during reads ends
without writes; cancellation during writes drains the existing transaction child.

Read workspace accounts, links and existing SimpleFIN transaction provenance as
one related snapshot. Pure checking collects account IDs from the generated ID,
exact provider links and exact imported external identities. Require exactly one
candidate identity, an available unarchived account with matching currency, a
unique discovered provider, and no conflicting links. Skip already-current links;
allow the existing write child to rebind an old connection's exact provider link.
When no identity evidence exists, fall back to an exact account-name match in the
same workspace with matching currency. Require one active local account and one
discovered provider with that name/currency, so discovery order cannot decide a
match. User requested this additional matching method on 2026-12-15. Never use a
name match to override conflicting or unavailable identity evidence. Do not guess
from balances or partial provider identities. Multiple matches,
including conflicting evidence for absent accounts, are ambiguous and skipped.
Preserve existing authorization and transaction-time mapping checks, local
settlement, interruption and cleanup ownership. No credential or schema changes.

Review scope: reconnect machine and pure provenance parser. Existing reconnect
unit tests need updated snapshot fixtures and cases for restored accounts,
renames, repeated transactions, conflicting evidence, malformed provenance,
wrong workspace/source/currency, old/current links and cancellation. Cover exact
name fallback, duplicate local/provider names, archived accounts, currency
mismatches, link conflicts and identity precedence. Extend the
bank-sync browser scenario to restore a workspace before reconnecting, asserting
unchanged accounts/transactions and no extra provider requests. The user approved
implementation testing on 2026-12-15 ("do tests").
See verification.md for completed checks and browser results.
