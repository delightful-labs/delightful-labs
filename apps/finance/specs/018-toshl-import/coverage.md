# Toshl source coverage worksheet

Status: supplied All data export inspected; structured transaction source still needed. This is a
partial coverage record. The [draft spec](spec.md) defines required destination behavior;
[research](research.md) links the official source models.

## Capture record

Keep real values and personal data in a private local capture directory outside
Git. This repository should receive only field shapes, aggregate findings and
synthetic examples. Even aggregate counts should be checked before publication.

| Evidence | Current result |
| --- | --- |
| Source-user namespace and evidence of stability | Not inspected |
| All-data export path, original byte count and SHA-256 | Supplied ZIP inspected; 717,407,408 bytes; private archive digest recorded |
| Attachment export path/digest, if separate | Supplied ZIP contains only media; no separate download is assumed |
| Source export type, generation time and filter settings | Attachments only; filename labels Jan 1, 1970 through Dec 13, 2026; actual export filters not independently verified |
| Archive member inventory and expanded sizes | 1,477 files; 717,407,408-byte ZIP; 743,039,215 expanded bytes; no non-media members |
| CSV encoding/BOM, delimiter, locale and date/number format | Not inspected |
| Oldest/latest stored date, future entries and archived accounts | Not inspected |
| Unique record IDs and cross-file/media relationships | No transaction manifest or explicit record-ID map in supplied ZIP; awaiting transaction-side linkage |
| Currency codes, definitions and actual decimal precision | Not inspected |
| JPEG/PDF counts, byte totals, largest file and orphan count | 1,156 JPEG, 78 PNG, 243 PDF by signature; largest file 4,254,202 bytes; orphan status unknown without transaction data |
| Ledger checkpoint totals and account balances | Not inspected |
| Source unchanged during generation/capture | ZIP digest unchanged before/after local inspection; source consistency during Toshl generation unknown |
| Relevant API cursor/page/header evidence | Not captured |

## Resource matrix

Transaction/resource fields below remain **unverified in the actual export**.
Attachment byte/layout evidence is recorded separately below. API fields/endpoints
are documented candidates, not a declaration that they must all be requested.

## Attachment inspection results

The user confirms the supplied ZIP came from Toshl's All data export. Irrespective
of the UI label, the inspected contents contain only media under
`attachments/<year>/<month>/<filename>`.
Filenames contain a human-readable date and label, sometimes with a numeric suffix.
All 1,477 filename dates parsed, ranging from 2021-07-02 through 2026-12-12. These
are filename observations, not proof of the account's earliest/latest transactions
or complete source coverage. There is no CSV, JSON, README or linking manifest.

All member contents were streamed and hashed without extracting or modifying
them. ZIP CRC/read checks passed for every member. File signatures identify
1,156 JPEGs, 78 PNGs and 243 PDFs. All PNGs have `.jpg` filenames. This verifies
byte readability and recognizable headers, not full image/PDF semantic validity.
Original names/bytes must be retained while MIME types come from detected content.

No duplicate member paths or basenames were found in this archive. There are 15
groups of byte-identical files, representing 17 additional copies. Preserve all
logical files and their eventual transaction associations even where bytes match;
no deduplication feature is required for this one-time import.

Expanded media alone occupy 708.62 MiB, about 44.29 times the current 16 MiB total
backup attachment limit. Every individual file is below the 8 MiB per-file limit,
and the media count is below 5,000. Total size is therefore a demonstrated backup
blocker, even before adding transactions or preserved source material. This is
not evidence that the ordinary Finance attachment store itself has a 16 MiB cap.

The private inventory contains per-member paths, sizes, detected formats and
digests outside Git. No receipt contents or transaction labels are copied here.
The archive has no amounts, account references or explicit entry IDs to establish
a ledger or reliable receipt associations by itself. Qualify the API as the next
source for transactions and explicit receipt references; do not assume the user
has a second manual export. Matching by date/category guesses would not establish
a safe join.

The documented [entry representation](https://developer.toshl.com/docs/entries/)
contains entry IDs and an attachment-reference array. The
[attachment representation](https://developer.toshl.com/docs/images/) provides
attachment IDs and download paths/filenames. This is a documented path to explicit
linkage; it has not been verified against the user's account. If the ZIP names
cannot be reliably associated, download the API-referenced files directly rather
than guessing links. Keep the existing ZIP as independent source material.

| Resource/fields to inspect | API candidate if missing or needed for verification | Proposed destination disposition |
| --- | --- | --- |
| User ID, main currency, custom currency, locale, timezone, month start | `/me` | Stable namespace; supported workspace settings; other metadata preserved privately |
| Currency code, type, precision | `/currencies` | Verify Finance compatibility; retain exact definitions |
| Account ID/name/type/currency/status/order/parent | `/accounts` | Live account identity and reviewed type mapping; richer metadata preserved |
| Opening balance and balance checkpoints | `/accounts`, source reports | Correct non-spending ledger treatment; block unexplained differences |
| Entry ID, account, signed amount, currency, date | `/entries` | Exact live financial record for eligible persisted entries |
| Category ID/name/kind/status and unused categories | `/categories` | Separate ID-based catalogs, including unused records |
| Tag ID/name/kind/category and all entry-tag links | `/tags`, `/entries` | Preserve every identity and association |
| Description, import memo/payee | `/entries` | Reviewed mapping to description/memo; retain distinct original fields |
| Account FX rate, main rate and fixed flag | `/entries` | Preserve exact values; native valuation decision required |
| Companion entry ID, account, amount and currency | `/entries` | Two explicitly paired transfer legs |
| Split parent and children | `/entries` | Preserve lineage; verify eligible ledger rows without double counting |
| Repeat ID/rule/template/iteration and stored future entries | `/entries`, repeat controls | Preserve rule/template; native scheduling is separate from historical import |
| Reminders, completed/paid state, pending/review state | `/entries` | Preserve; qualify inclusion/state before live ledger mapping |
| Location ID, venue/name/address/coordinates | `/entries/locations`, `/entries` | Preserve complete location data; native support decision |
| Budgets, recurrence, filters and rollover | `/budgets` | Preserve; native budget behavior decision |
| Historical budgets/iterations | `/budgets/{id}/history` | Preserve independently of current budget coverage |
| Attachment ID, path/filename, type/status/deleted | `/images`, `/images/{id}` | Full media bytes, metadata, links and unresolved-file inventory |
| Entry-attachment references and attachment order | `/entries` plus attachment inventory | Every logical relation retained; explicit handling of absent ordering |
| Deleted/tombstoned and archived source records | `include_deleted` / status where documented | Inert source history; never automatically resurrect |
| Creation/modification timestamps | Relevant resources | Source provenance, distinct from Jazz audit fields |
| Bank-import provenance and connection references | `/entries`, account metadata | Preserve metadata; no new live bank connections or stored credentials |
| Settings, profile, payments, devices and other archive members | Supplied archive first | Private inert preservation; do not automatically share or call extra endpoints |
| Unknown columns/JSON keys/files | Actual inventory | Preserve verbatim and flag for disposition |

## Inspection procedure

1. Hash each supplied input before opening it. Inspect the archive directory
   without executing members or following paths outside the inspection root.
   Record member names privately, sizes, compression and file signatures.
2. Identify file roles from content rather than guessed names. Inspect column
   shapes and parsing rules locally; avoid logging transaction rows, descriptions,
   bank details, receipt contents or personal identifiers into the research notes.
3. Count each resource, check ID uniqueness/references, and record actual stored
   date/currency/state coverage. Preserve source lexemes while examining numbers.
4. Compare attachment members with transaction references and, if available, an
   independent Toshl inventory. Zero media members requires verification rather
   than a conclusion of zero receipts.
5. Calculate exact per-account/currency/state totals. Compare against at least one
   source balance checkpoint per account; explain opening balances, FX,
   adjustments and planning state before accepting equivalence.
6. For every matrix row, record source member/column or JSON pointer, observed
   cardinality, candidate mapping, unsupported fields, evidence and disposition.
   Distinguish absent, present-empty, unavailable and not inspected.
7. Determine whether API supplementation is necessary. Request only the read
   scopes/resources justified by gaps; preserve acquisition coverage independently
   of destination mapping results. Do not turn this inspection into a live sync.
8. Measure normalized bundle, preserved source and future backup sizes, including
   duplicate byte storage, encoding overhead and file parts. Record which current
   limits prevent a complete migration.
9. Rehash inputs afterward. Keep originals immutable and produce a private
   evidence report, plus a sanitized field-coverage summary for review.

## Evidence needed to close the research phase

- Actual source shape and media linkage established, with any API gap list.
- Every observed financial resource and field has a reviewed disposition.
- Exact amounts, account balances and supported currency precision reconcile.
- All stored media are accounted for, with inaccessible/deleted cases explained.
- Source identities and relationships are supported by evidence within the input;
  cross-run deduplication and resumability are out of scope.
- Real dataset fits a supported import and complete subsequent backup path, or
  the required bounded backup change is explicitly specified.
- The user has reviewed which retained features will not yet behave natively in
  Finance, and the access policy for raw source material.

Until these are met, the spec can be reviewed as a proposal but cannot support a
claim that migration will lose no data.
