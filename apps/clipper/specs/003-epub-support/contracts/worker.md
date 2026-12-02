# EPUB Worker contracts

Design contract for [the feature](../spec.md), extending the existing application
Worker protocol and reader leases. Exact TypeScript/Zod declarations follow native
API qualification. These are internal command names, not proposed product copy.

The [workspace EPUB package](package.md) owns format interpretation and bounded
chapter/resource preparation. This document describes Clipper's host protocol.
Its parser child invokes package exports with limits/profile/cancellation and
adds operation/generation correlation. The package receives no account/library,
Document/Chapter IDs or native transaction handles and does not create Workers.
Map normalized package paths and preparation versions into admitted Clipper
relationships at the application boundary. Localized feedback and persistence
settlement remain Clipper responsibilities.

## Scope and correlation

Use the existing account/library binding and command envelope. Every report is
correlated with that binding, import operation identity and generation. Reader
reports additionally identify the admitted Document, chapter and DOM lease.
Validate file metadata and all untrusted payload bounds at the receiving boundary.
Reject stale reports before any render, mutation or navigation effect.

Native sessions, transactions and handles never cross into UI domain state. Clone
File/Blob references through postMessage where supported. Keep hashing, extraction,
validation, preparation and native writes in their owning Workers.

## Import commands and outcomes

### B3 implementation review

The user approved this implementation and its tests on 2026-12-02. The library
owns a single invoked import operation; its generation increases on admission.
The parser uses DLF's browser job owner, with a 45-second host deadline and
termination acknowledgement before completion. Hash/read/preparation results
are checked against withdrawal and the captured library binding before advancing.
Storage and ordinary organization children use DLF's owned-operation controller:
withdrawal forwards SHUTDOWN and keeps the invocation alive until settlement.
Unknown settlement prevents another import in that library owner. The terminal
projection carries operation identity and an available Document ID for B4; B3
does not navigate or introduce product messages.
The library's draining state also suppresses an already-queued successful child
completion after Cancel. Unknown settlement keeps its identity instead of being
relabelled cancelled; receipts are still handed to the existing sync observer.

After B2, add one library-owned finite import operation to the existing Worker
protocol. This batch wires the Blob command, canonical exact-file lookup, the
qualified parser child, native storage and ordinary Trash restoration. It does
not add product copy, a file-picker component or the book route; those remain B4.

The operation's states are admission → hashing → local matching → existing-book,
restore or parsing → storage preparation → native storage/settlement → terminal
report. Bind the whole operation to the current account/library, operation ID and
generation. Admit one import at a time; a second command must not replace an
issued operation. Hash the original bytes in the application Worker before
starting the parser. Derive the same library-scoped Document identity as B2;
matching a readable exact archive skips both parsing and replacement writes.

Invoke the existing organization owner for a matching book in Trash. Wait for its
local durable result before reporting an available book. A restore failure must
not select the new-book path. A new file uses the actual B1 parser Worker through
an owned child, then calls B2's transaction stage with the retained original bytes.
The parser's hard host deadline/termination concerns only unissued preparation;
it cannot acknowledge cancellation of native writes.

Cancellation, scope replacement and shutdown withdraw delivery/navigation first.
Before storage, abort/drain the parser and discard transient results. Once a
restore/storage operation is issued, keep its native owner alive, forward the
withdrawal and consume its actual settlement. Preserve unresolved transaction
custody and the original operation identity; do not replay automatically. Reject
late parser reports before storage admission. Qualify exact repeats without
annotation/position resets, Trash restoration, malformed/stalled parser failure,
stale reports, cancellation on both sides of commit and scope replacement.

### B3 qualification — 2026-12-02

The [focused hosted job](https://github.com/delightful-labs/delightful-labs/actions/runs/46931259011/job/143640505840)
passed on `42213ba2`, including the library's queued-completion cancellation guard:

- All 45 browser cases passed across Chromium, Firefox and WebKit: the existing
  36 parser/corpus cases and nine nested application/parser Worker cases covering
  preparation, invalid input and cancellation. The nested fixture deliberately
  stops at the storage boundary; it does not claim browser-native persistence.
- All 26 storage/import/lifecycle tests passed across five files. These include
  B2's 12 native tests; ten import scenarios with production native transactions,
  exact repeats preserving progress and a note, ordinary Trash restore and its
  failure, stale/malformed reports, stalled parser termination, scope loss, and
  cancellation before/after actual commit; three library admission/drain/race
  tests; and generated late-read/withdrawal coverage.
- Frozen installation, package and packed-consumer checks, shared builds, workspace
  links, both focused type checks, full web/service-worker checks (zero Svelte
  errors/warnings), and all 65 backend/collection regressions passed.

The [broader Clipper run](https://github.com/delightful-labs/delightful-labs/actions/runs/46931259144)
also passed tooling/types/build, web browser, Worker/offline/sample-data and
packaged extension suites. Local focused lint/types, the four new lifecycle/
library tests and 37 existing library/workspace tests passed separately.

B3 and production parser supervision are qualified at these boundaries. Picker,
book navigation, EPUB positions/annotations and the complete cold-offline user
flow remain B4–B6. No deployment or release is included.

| Command | Payload | Contract |
| --- | --- | --- |
| IMPORT_EPUB | File/Blob and operation identity | Admit one import under current library scope. Existing owner queues bounded work; the Window bridge does not choose import stages. |
| CANCEL_IMPORT | Operation identity | Before writes, cancel and release transient work. Once a write/restore is issued, withdraw further intent and drain its actual outcome. |
| SHUTDOWN | Existing host shutdown scope | Stop new admission, drain issued effects and release parser/native resources through existing host custody. |

| Report | Meaning |
| --- | --- |
| RECEIVED | Dispatch acknowledgement only. |
| Import progress | Bounded completed-entry/byte observations and machine-selected localized status; not evidence of storage durability. |
| Existing book | Readable admitted relationship for exact bytes. If trashed, report success only after ordinary restore is locally durable. |
| Imported locally | Document/content relationships required for local reading are durable. Remote acceptance is a separate existing sync observation. |
| Refused | File or format is not admitted; no native mutation was issued. |
| Canceled | Unissued work stopped; any issued native effects have known settlement. |
| Failed | Classified known failure with safe diagnostic metadata and any required recovery identity. |
| Uncertain settlement | An issued native effect lacks a definitive outcome. Retain custody and operation identity; do not replay as a new import. |

Outcomes are chosen by the owning chart once and projected to UI. Parser failures
cannot acknowledge rollback of an independently owned transaction. A canceled
operation cannot later navigate merely because a late result arrived.

## Chapter commands and projections

| Command | Payload | Contract |
| --- | --- | --- |
| Open book | Document relationship and optional explicit chapter/fragment target | Admit a readable EPUB. Explicit targets precede saved resume. |
| Open chapter | Chapter relationship and new navigation generation | Resolve within the admitted EPUB and return bounded HTML/resource descriptors. |
| DOM attached | Chapter and lease identity | Bind measurements and selections to this precise chapter generation. |
| Reading measurement | Lease plus measured text/offset/end facts | Validate normalization/hash context and compute paired progress/location. Import completion is not a measurement. |
| Highlight selection | Lease, measured text and UTF-16 start/end | Prepare and persist through existing annotation owners with chapter qualification. |
| Reader detach | Lease and final native measurement | Stop render delivery, save the valid final position, then release native DOM/resources. |

Use the existing notes commands with Document/highlight identity. Add enough
chapter context to the preparation boundary; do not require a fake source URL.
The book projection exposes every retained note from converged imports. Publication
actions retain their separate provenance eligibility.

## Future paging

The UI may later project the admitted chapter into pages. It still reports the
same measured text coordinates and lease identity. Page boundaries and page counts
are transient presentation data; switching mode cannot rewrite content identities,
create replacement notes or require migrating existing anchors.
