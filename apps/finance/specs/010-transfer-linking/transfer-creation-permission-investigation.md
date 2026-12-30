# Paired transfer authorization investigation

The transfer recovery regression was caused by two independent permission issues, not the
application drain barrier. Experiments use the real full Finance policy on the pinned
`jazz-tools@2.0.0-alpha.59`, in a disposable isolated checkout.

## Evidence

A new policy regression creates both marked transaction endpoints and their transfer in one
mergeable transaction and waits for global acceptance. Older transfer policy tests seeded these
rows through the trusted fixture before testing subsequent operations, so did not exercise this
creation authorization graph.

| Policy shape                                                                                                                    | Actual result                                                           |
| ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Two nested account-write predicates and mutual new-row reference checks                                                         | Global wait does not finish within the existing deadline                |
| Factored transfer account-write predicate, retaining both reference directions                                                  | Authority explicitly rejects the new pair                               |
| Factored account predicate, removing only transfer endpoint validation (diagnostic only)                                        | Accepted                                                                |
| Factored account predicate, removing only endpoint-to-transfer insertion validation (diagnostic only)                           | Accepted                                                                |
| Equivalent distributed boolean expressions                                                                                      | Still rejected                                                          |
| Equivalent joined endpoint query                                                                                                | SDK rejects policy publication for unsupported nested outer correlation |
| Factored account predicate, direct manual-insert authorization, retaining transfer endpoint validation and marker-update checks | Accepted                                                                |
| Direct manual-insert authorization, retaining the original nested transfer account predicate                                    | Global wait still does not finish within the existing deadline          |

The original browser recovery regression reaches SDK readiness with the factored account predicate,
but the authority rejects and rolls back the transfer. That is not a fix: retaining the rows is part
of the regression and remains asserted. The initial browser linking checks observed optimistic local completion. PR #40 CI later exposed
a separate rejection when linking existing provider endpoints; see the follow-up below.

[Jazz's permission documentation](https://jazz.tools/docs/auth/permissions) explicitly disallows
new rows granting one another access in a cycle. A transaction may reference its own authorized
writes, but authorization must ultimately be grounded in existing records or independently
admissible new records. Write order does not resolve the cycle. The existing account and workspace
membership facts are suitable roots; the new transfer and its new endpoints are not independent roots.

## Approved acyclic insertion boundary

1. Use the existing `canWriteTransferAccounts` expression for transfer insertion. It checks
   owner/admin or all-account member rights, or selected-member write grants to both endpoint
   accounts. Retain complete endpoint-fact validation; the existing-row follow-up below adds an
   acyclic marker alternative.
2. Continue requiring `canWriteTransaction` for every new transaction. This retains account/workspace
   write access, category/account tenancy, currency/archive checks, and check-reference validation.
3. Permit new manual transactions under those direct checks, including their forward transfer
   marker. Unmarked insertion and the existing relationship-based insertion path remain available.
4. Keep all marker-update, existing financial-fact immutability, read, delete and complete-transfer
   validation unchanged. Keep the three-row operation atomic and locally settled; no remote preflight,
   exclusive transaction, timeout increase, SDK shutdown bypass, or data migration is introduced.

The implemented insertion guard is:

```ts
allOf([
	canWriteTransaction(transaction),
	anyOf([
		transactionHasNoTransfer(),
		{ source: TRANSACTION_SOURCE.MANUAL },
		transactionTransferRelationshipExists(transaction)
	])
])
```

This is a real integrity-policy change: a manually constructed standalone manual transaction with
an orphan transfer marker is no longer denied at insertion solely because its transfer is
absent. It still requires ordinary account authorization, and creating an actual transfer row
still requires full endpoint facts and write access to both accounts. Finance's existing
transaction statechart validates and stages a complete pair; observed malformed/conflicting links
remain integrity errors. The user explicitly selected this smaller fix. It does not preserve the old marker-reference
insertion guarantee. No account-access or complete-transfer fact check was removed.

If server enforcement of every marked new transaction's relationship is mandatory, merely
rearranging predicates cannot meet it on this SDK. A larger acyclic representation needs a separate
schema/permission design; splitting the current pair across commits would lose atomicity and is
not an acceptable workaround.

## Verification coverage

- Real global acceptance of same- and cross-currency pairs and the held-write recovery browser case.
- Creation/linking/unlinking/deletion under the complete policy, not trusted seeding alone.
- Owner/admin/all-account and selected-member access to both endpoints; deny a missing grant,
  read-only grants, viewers, strangers, and cross-workspace/account/category mismatches.
- Reject forged transfer endpoint facts, and retain existing marker-update/financial-fact protections.
- Explicitly cover the changed orphan-marker insertion boundary rather than concealing it.
- Relevant source/browser types and formatting, then update the ownership plan and Jazz memory
  with the agreed boundary and results.

The initial five-case real browser run passed: held-write identity recovery with both transfer rows retained,
cross-currency creation, ordinary linking/unlinking, delete-both, and unlink-and-delete. The complete
permission suite adds a role/grant matrix, cross-currency global acceptance, forged-fact atomic
rollback, and explicit manual/provider orphan-marker boundaries. The initial 102 full-policy cases passed,
including 20 new paired-insertion and boundary cases. The initial 21-scenario focused browser rerun
passed; those linking fixtures did not yet require global acceptance. Recovery additionally passes with a stronger assertion requiring SDK readiness, a live
client, no pending operation and no SDK error, plus exactly-once retained source rows. Full
source/service-worker checking reports zero errors/warnings; browser-test types, formatting and
diff checks pass. Refreshed GitHub CI remains a merge gate.

## PR #40 CI follow-up: existing provider links

The inconsistent-transfer browser scenario failed before deliberate corruption: the authority rejected
the initial link and rolled its markers back. Globally accepting provider fixture rows first and waiting
for global link acceptance reproduced the rejection directly. This was not a locator timing issue.

Existing-row linking had a second cycle: each marker update depended on the new transfer, whose insert
required both new markers. Transfer insertion now accepts complete endpoint facts with either both
markers pointing to that transfer or both clear. Accepted unlinked endpoints supply an independent
permission root; the final linked state still passes the original branch. The atomic operation and local
production settlement are unchanged. The linking actor now writes all six current side-specific facts.

The additional accepted state is a fully matching transfer with both markers clear, already supported
as pending unlink. No mismatched financial facts, missing account grants, or endpoints marked to another
transfer are admitted. Tests explicitly cover this boundary, forged facts with clear markers, claimed
endpoints, and the full role/grant matrix using globally accepted provider rows. Browser fixture setup
now confirms provider and link acceptance globally so optimistic state cannot mask server rollback.

Follow-up validation: all 122 full-policy cases and 21 transfer actor cases pass (143 total).
The initial concurrent run hit five 5-second deadlines; the provider matrix passed independently,
and the complete relevant run passed without competing browser/source-check workloads, with no
changed timeout. All five transfer-linking browser scenarios pass, including the exact reported
CI case with globally confirmed fixture writes. Three creation regressions also pass: offline,
cross-currency, and held-write identity recovery. Source/service-worker checking reports zero errors
and warnings; browser-test types, formatting, and diff checks pass.

## Saved transfer edits: staged qualification (2026-12-30)

The initial edit prototype attempted to update the linked endpoint financials and
the transfer's matching facts in one mergeable transaction. That proposed policy
graph was rejected by the beta.11 authority. This was an implementation dead end,
not evidence that Finance needed weaker financial protections. The experimental
permission changes have been removed.

Existing production precedents are the ordered clear-marker/delete relationship
workflow in `internal-transfer.ts`, its recovery-required outcomes, and the staged
Check/ledger coordinator. The transfer mutation owner already serializes operations
and drains issued work before scope retirement.

A focused full-policy native probe verifies this sequence using the unchanged
Finance permissions: clear both markers and settle locally; remove the old
relationship and settle locally; edit the original two transactions together and
settle locally; insert a replacement relationship and restore both markers in one
mergeable write, then settle locally. Qualification subsequently waits for global
acceptance of every issued write and reads the actual remote records.

All eight cases pass: owner/selected-account writer × manual/provider provenance ×
same/cross-currency. Both original transaction IDs and provider external IDs are
retained. Same-currency amounts change together; the cross-currency recipient amount
is preserved when editing the outgoing amount. An earlier four-case variant that
reused the deleted relationship ID was rejected with `row already deleted`.
Therefore the replacement relationship needs a newly allocated ID, with navigation
following it after completion. No application schema or permissions change is
needed for the verified sequence.

The production edit owner now runs those stages through the existing scoped
transfer mutation owner and shared native transaction lifecycle. Each stage rereads
permissions and expected records before issuing its write. Metadata-only changes
keep the relationship ID; financial changes replace it while preserving both
transaction IDs and existing attachments. Newly selected images are added to both
transactions. Transfer-detail navigation follows the stable selected transaction
when the relationship ID changes.

Eleven production native cases cover owner/member edits, unchanged one-sided edit
protections, missing counterpart access, rollback and exact-stage retry, metadata,
account moves with checks/tags, uncertain settlement, and shutdown after unlinking
has started. Uncertain writes block replay. Once unlinking has persisted, graceful
shutdown drains the remaining issued operation to restore the pair. Recovery
information is retained in memory, following the existing Check coordinator;
recovery after an abrupt reload during a partially failed operation would require
a durable operation journal and is not established by these tests. The complete
Finance unit/native run passes 2,148 tests, with the 35 backup tests qualified
separately.

Browser qualification passes all 11 transfer scenarios, including same-currency
amount edits from either transaction while offline, shared image uploads,
cross-currency amounts, navigation between both complete endpoint editors, and
account/category/tag/payment changes retained after reload. Ten scenarios passed
in the final full run; the new account-edit scenario initially used an ambiguous
Tags locator, then passed after selecting the textbox explicitly. Source and
service-worker checks report zero errors/warnings; browser test types, production
build, generated Jazz artifacts, formatting, and diff checks pass.
