# Toshl source coverage worksheet

Status: API-only migration selected; first selected-account API capture inspected.
The supplied
ZIP was inspected as research evidence, not a supported importer input. This is a
partial coverage record. The [draft spec](spec.md) defines required destination behavior;
[research](research.md) links the official source models.

## Capture record

Keep real values and personal data in a private local capture directory outside
Git. This repository should receive only field shapes, aggregate findings and
synthetic examples. Even aggregate counts should be checked before publication.

| Evidence                                                        | Current result                                                                                                                                        |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source-user namespace and evidence of stability                 | String user ID returned by `/me`; captured once, long-term identity stability unqualified                                                             |
| Prior export inspection                                         | Supplied ZIP inspected; 717,407,408 bytes; private archive digest recorded; not ingested by the importer                                              |
| Source export type, generation time and filter settings         | Attachments only; filename labels Jan 1, 1970 through Dec 13, 2026; actual export filters not independently verified                                  |
| Archive member inventory and expanded sizes                     | 1,477 files; 717,407,408-byte ZIP; 743,039,215 expanded bytes; no non-media members                                                                   |
| Raw API JSON, numeric precision and resource shapes             | Twelve raw response pages, 555,801 bytes; digests rechecked; exact Decimal inspection without modifying raw JSON                                      |
| Oldest/latest stored date, future entries and archived accounts | Selected entries span 2026-01-06–2026-12-12 within requested 1970–2100; no future entries observed; other accounts unqualified                        |
| API record IDs and transaction/media relationships              | 425 unique entries, 127 distinct referenced attachments; every entry/attachment ID and array position matches the saved manifest                      |
| Currency codes, definitions and actual decimal precision        | All selected entries use TZS at account rate 1; definition precision 2, observed amounts whole-valued; exact conversion to minor units is possible    |
| JPEG/PDF counts, byte totals, largest file and orphan count     | 1,156 JPEG, 78 PNG, 243 PDF by signature; largest file 4,254,202 bytes; orphan status unknown without transaction data                                |
| Ledger checkpoint totals and account balances                   | 421 live entries match account count; opening balance plus signed live amounts exactly equals captured account balance; four deleted entries excluded |
| Source unchanged during generation/capture                      | ZIP digest unchanged before/after local inspection; source consistency during Toshl generation unknown                                                |
| Relevant API cursor/page/header evidence                        | Four image-inventory pages (500/500/500/248); scoped entries fit one page; Link, ETag and Toshl-Modified headers preserved where returned             |

## Resource matrix

The selected-account results below qualify only observed fields. Features absent
from that dataset remain unqualified. The resource matrix also lists documented
candidates; absence here does not establish absence across other accounts.

## First selected-account API inspection

The read-only capture completed on 2026-12-14. The user explicitly selected one
account; no other account's entries or media were fetched. Shared metadata remains
private. Raw responses and full receipt files are outside Git with owner-only
permissions; exact balances and source identifiers remain in the private report.

- All 127 referenced attachments downloaded: 95 JPEG, 30 PNG and two PDF, totaling
  34,349,402 bytes (32.76 MiB); largest file 1,298,602 bytes. Every SHA-256 digest,
  size, recognized signature and entry reference/order passed a subsequent check.
  All references belong to live entries. No failed, missing or partial files remain.
- The API returned `https://attachments.toshl.com` addresses. HTTPS GETs without
  the API token succeeded, resolving the earlier documentation-host restriction.
  All 30 PNGs retain `.jpg` original filenames; local extensions follow bytes.
- Of these logical files, 125 match bytes in the prior export inventory. One JPEG
  and one PNG do not; their source history is unresolved, and neither is omitted
  or replaced. Seven repeated byte instances remain as distinct attachment IDs.
  Even unique bytes total 33,954,218, exceeding the 16 MiB backup attachment cap.
- Every live category/tag reference resolves. No transfer, split, repeat, reminder,
  location, import, pending, review or settle object occurs in these entries;
  scoped location and budget lists are empty. Those source features need a
  representative account or synthetic qualification before broader support claims.
- All entries carry `completed: false`. Toshl documents this as the paid flag for
  entries with reminders, not a general ledger-eligibility test. No reminders are
  present here. Preserve it without excluding otherwise live booked entries.
  See the [entry model](https://developer.toshl.com/docs/entries/).

The initial account checkpoint reconciles exactly, without a balancing adjustment.
Subsequent account and entry reads returned unchanged selected objects. This
establishes checkpoint and short-run consistency evidence, not an atomic source
snapshot or complete all-account history. Signature recognition does not prove
full image/PDF validity.
No Finance data has been written.

| Observed field group                                                            | Draft mapping or preservation decision                                                                                                                                                      |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entry `id`, `account`, `date`, signed `amount`, `currency.code`                 | Stable source provenance, selected financial account, booked date and exact non-negative minor units with income/expense kind; reject incompatible precision/range                          |
| Entry `category`, `tags`, `desc`, `images`                                      | ID-based catalog links, original description, all tag associations and ordered full-file attachments                                                                                        |
| Entry `deleted`                                                                 | Preserve four tombstones as inert history; never create live transactions for them                                                                                                          |
| Entry `completed`, `created`, `modified`, currency `rate`, `main_rate`, `fixed` | Preserve source fields; source timestamps remain distinct from destination audit fields; no paid-state behavior inferred without reminders                                                  |
| Account `initial_balance`, `balance`, `count`, currency                         | Opening/checkpoint evidence and exact reconciliation; opening balance needs a non-spending destination representation                                                                       |
| Account type/status/order and remaining account/catalog/profile/currency fields | Review supported native mappings; preserve complete raw objects privately, including unknown and aggregate fields; never expose global profile/catalog data through selected-account grants |
| Attachment `id`, `path`, `filename`, `type`, `status`, `deleted`                | Preserve metadata and ID linkage, retain every downloaded logical file; detected content type controls the local extension                                                                  |

The unoptimized subset exceeded the former aggregate backup limit. Current shared
limits are raised for every supported envelope version. Finance delivery/backup
sizing counts ledger records, actual receipt bodies and encoding overhead; external
source archives are not part of that budget.

### Image preparation inspection

Read-only image metadata inspection found 95 JPEGs totaling 30,148,844 bytes;
93 have an edge over 2048 pixels, and the maximum edge is 3000. The 30 PNGs total
3,607,318 bytes, have alpha channels, and all fit within 1408 pixels per edge.
Do not apply one JPEG/resizing rule indiscriminately to both groups. These facts
support measuring full-resolution compression first and reviewing receipt text
before choosing smaller dimensions. The two PDFs stay outside image processing.
No source image was changed by the metadata inspection.

A local preparation experiment used the already installed `cwebp` 1.6.0
(libsharpyuv 0.4.2). JPEG copies use lossy WebP quality 85 with sharp YUV
conversion; PNG copies use lossless exact WebP. Original dimensions and supported
metadata are retained. The private output contains all 127 logical attachments:
124 optimized copies, one original kept because encoding was larger, and two
unchanged PDFs. It includes per-file source/output digests, sizes, settings,
entry references and a local side-by-side HTML review page. No source changed.

| Media               | Original bytes | Saved prepared bytes |
| ------------------- | -------------: | -------------------: |
| JPEG-derived images |     30,148,844 |            9,728,418 |
| PNG-derived images  |      3,607,318 |            1,638,234 |
| PDFs, unchanged     |        593,240 |              593,240 |
| Total               |     34,349,402 |           11,959,892 |

The saved output total is 11.41 MiB, about 65.2% smaller without resizing. The
earlier non-writing estimate was 11.28 MiB; encoder statistics omitted final
container/metadata overhead, so admission must measure saved bytes instead.

All source/output digests and file sizes rechecked successfully. All 125 image
pairs decode and retain their dimensions; no orientation tags were present.
Decoded 8-bit RGBA pixels match exactly for all 30 PNG-derived pairs, including
alpha. ICC profiles, EXIF and XMP bytes match their sources exactly where present;
the checker accounts for PNG XMP inside iTXt chunks. Sources include multiple
display profiles, so dropping those profiles is not an acceptable default.

Across 95 JPEG pairs, decoded RGB SSIM ranges from 0.986524 to 1.0, with median
0.99349. This similarity metric does not prove text accuracy. Agent visual review
of six JPEG source/output pairs covers the smallest, median and largest source
files and the three lowest SSIM results; one PNG pair was also compared visually.
Readable text, orientation and overall appearance remain comparable in those
samples. Existing source blur remains; no sharpening, cropping or upscaling was
applied. This is sample review, not certification of every receipt or native
browser/color-management behavior. The private review page supports user review
of every pair before committing to the proposed lossy settings.

No Finance upload occurred and no new dependency was installed or added to the
tool. Those measurements were a local preparation experiment; the reusable
preparation command now reproduces the inventory and verifies geometry and
ICC/EXIF/XMP retention. Originals remain in the external capture. Finance receives
only the chosen receipt copy; unchanged PDFs and images are not duplicated.

### Current delivery boundary

The user confirmed Cash and approved receipt readability on 2026-12-15. The current importer
writes only selected ledger records and their receipt attachments into Finance. Original
API responses, raw-media archives, preparation evidence and deleted history stay in the
separate external capture. Earlier native source-preservation and backup-profile-v3 work
was removed at the user's direction, including its schema, permissions, extraction command
and preservation-only tests. No real Finance import has run.

The ledger has 421 live transactions, four excluded deleted entries, 12 categories,
24 native tags from 22 source identities and 127 receipts. Eight category-context mappings
retain actual transaction categories. The prepared receipt bodies total 11,959,892 bytes and
are unchanged from the comparison artifact approved by the user.

The standalone Python converter verifies capture/preparation hashes, maps the supported
ledger and writes one regular backup directly. There is no intermediate bundle or Finance
packager. Native records use existing source `manual` and retain `toshl:<entry-id>` in the
existing external-ID field. No Finance enum, column, permission or schema migration is added.
The app receives only ordinary ledger records and actual receipt files. The external capture
retains Toshl ordering/metadata beyond the existing Finance schema.

The standalone replacement verifies as envelope v1 / Finance profile v2, with 1,020
records and 127 receipts in 22,518,299 bytes. Finance's actual validator accepts it.
Every receipt matches the approved preparation. Exact transaction amounts, dates,
descriptions, account/category/tag mappings and receipt associations match the previous
receipt-only delivery after translating native IDs. The older archive-bearing and
migration-source deliveries are superseded; no real Finance import has run.

All 1,932 Finance unit/native tests, 107 existing restore experiments and 51 Python tests
pass locally. A copied standalone tool directory converts successfully without the Finance
checkout. The 10 receipt/import browser scenarios pass, including the actual Python-created
file through ordinary Restore, edits across two cold offline browser-process restarts,
exact PDF bytes and a regular subsequent backup. Both historical alpha.59 v1/v2 restore UI
scenarios pass. Types, unchanged generated schema, E2E scopes, formatting, guidance and
workspace dependency links pass. Hosted CI is reported separately.

At the user's explicit approval, the domain validator accepts the generic format's existing
`quiescent-single-user` consistency value alongside native Jazz exports. Finance's only
runtime differences are this small compatibility predicate, shared backup byte limits and
PDF attachment support. The schema, permissions, transaction sources, ordinary transaction
validation, restore planner and backup controller are unchanged from the PR base.

## Prior attachment export inspection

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
a ledger or reliable receipt associations by itself. This helped select the API
as the sole source; no export parser or date/category filename matching is planned.

The documented [entry representation](https://developer.toshl.com/docs/entries/)
contains entry IDs and an attachment-reference array. The
[attachment representation](https://developer.toshl.com/docs/images/) provides
attachment IDs and download paths/filenames. This is a documented path to explicit
linkage; the selected-account capture above verifies this path. Download full files
using those API references and preserve attachment IDs directly. The existing ZIP
remains a user-held backup outside the importer workflow.

| Resource/fields to inspect                                             | API source to qualify                       | Proposed destination disposition                                                   |
| ---------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------- |
| User ID, main currency, custom currency, locale, timezone, month start | `/me`                                       | Stable namespace; supported workspace settings; other metadata preserved privately |
| Currency code, type, precision                                         | `/currencies`                               | Verify Finance compatibility; retain exact definitions                             |
| Account ID/name/type/currency/status/order/parent                      | `/accounts`                                 | Live account identity and reviewed type mapping; richer metadata preserved         |
| Opening balance and balance checkpoints                                | `/accounts` and captured ledger             | Correct non-spending ledger treatment; block unexplained differences               |
| Entry ID, account, signed amount, currency, date                       | `/entries`                                  | Exact live financial record for eligible persisted entries                         |
| Category ID/name/kind/status and unused categories                     | `/categories`                               | Separate ID-based catalogs, including unused records                               |
| Tag ID/name/kind/category and all entry-tag links                      | `/tags`, `/entries`                         | Preserve every identity and association                                            |
| Description, import memo/payee                                         | `/entries`                                  | Reviewed mapping to description/memo; retain distinct original fields              |
| Account FX rate, main rate and fixed flag                              | `/entries`                                  | Preserve exact values; native valuation decision required                          |
| Companion entry ID, account, amount and currency                       | `/entries`                                  | Two explicitly paired transfer legs                                                |
| Split parent and children                                              | `/entries`                                  | Preserve lineage; verify eligible ledger rows without double counting              |
| Repeat ID/rule/template/iteration and stored future entries            | `/entries`, repeat controls                 | Preserve rule/template; native scheduling is separate from historical import       |
| Reminders, completed/paid state, pending/review state                  | `/entries`                                  | Preserve; qualify inclusion/state before live ledger mapping                       |
| Location ID, venue/name/address/coordinates                            | `/entries/locations`, `/entries`            | Preserve complete location data; native support decision                           |
| Budgets, recurrence, filters and rollover                              | `/budgets`                                  | Preserve; native budget behavior decision                                          |
| Historical budgets/iterations                                          | `/budgets/{id}/history`                     | Preserve independently of current budget coverage                                  |
| Attachment ID, path/filename, type/status/deleted                      | `/images`, `/images/{id}`                   | Full media bytes, metadata, links and unresolved-file inventory                    |
| Entry-attachment references and attachment order                       | `/entries` plus attachment inventory        | Every logical relation retained; explicit handling of absent ordering              |
| Deleted/tombstoned and archived source records                         | `include_deleted` / status where documented | Inert source history; never automatically resurrect                                |
| Creation/modification timestamps                                       | Relevant resources                          | Source provenance, distinct from Jazz audit fields                                 |
| Bank-import provenance and connection references                       | `/entries`, account metadata                | Preserve metadata; no new live bank connections or stored credentials              |
| Settings/profile included in financial API capture                     | `/me` and qualified settings reads          | Private inert preservation; do not automatically share profile data                |
| Unknown JSON keys and downloaded media types                           | API capture inventory                       | Preserve verbatim and flag for disposition                                         |

## Inspection procedure

1. Run the read-only API capture with explicit date coverage. Save response bytes,
   page metadata and digests outside Git; qualify all returned pages and filters.
2. Inspect JSON resource shapes and exact numeric text locally. Avoid logging
   transaction rows, descriptions, bank details, receipt contents or personal
   identifiers into the research notes.
3. Count each resource, check ID uniqueness/references, and record actual stored
   date/currency/state coverage. Preserve source lexemes while examining numbers.
4. Download full files using API attachment references. Compare every attachment
   ID in the inventory with entry references, downloaded bytes and detected MIME
   types. Missing files remain unresolved.
5. Calculate exact per-account/currency/state totals. Compare against at least one
   source balance checkpoint per account; explain opening balances, FX,
   adjustments and planning state before accepting equivalence.
6. For every matrix row, record resource ID and JSON pointer, observed
   cardinality, candidate mapping, unsupported fields, evidence and disposition.
   Distinguish absent, present-empty, unavailable and not inspected.
7. Resolve remaining API coverage gaps within this single acquisition path.
   Do not add another source mode or turn this one-time capture into live sync.
8. Measure normalized bundle, preserved source and future backup sizes, including
   duplicate byte storage, encoding overhead and file parts. Record which current
   limits prevent a complete migration.
9. Verify capture digests afterward. Keep raw responses/media immutable and produce a private
   evidence report, plus a sanitized field-coverage summary for review.

## Evidence needed to close the research phase

- Actual API resource shapes and media linkage established, with any remaining gap list.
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
