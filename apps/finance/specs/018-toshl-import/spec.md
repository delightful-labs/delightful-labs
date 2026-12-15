# Toshl migration — first release

Status: implementation ready for review for the initial qualified subset, updated
2026-12-14. The user selected the API-only path. This does not authorize production
migration or claim broader Toshl features are qualified. See [research](research.md)
and the [coverage worksheet](coverage.md). The [bundle contract](bundle.md) defines
the implemented offline review boundary. No active feature selector changes.

## Goal and proposed first release

Move the selected Toshl financial accounts' history and stored receipts into a fresh
Delightful Finance personal workspace, retaining source data that Finance cannot
yet represent. Make every omission and semantic limitation visible before import.
After migration, Finance records and receipt bytes must work without Toshl or the
converter, and a Finance backup must preserve both the usable ledger and retained
source material.

Implemented first-release scope:

- A standalone local converter, with Toshl-specific code outside Finance.
- One source: Toshl's read-only API for financial records, attachment metadata
  and downloads of full stored receipt files. No CSV/ZIP import mode, export
  parser, source selector or fallback matching against exported filenames.
- The supplied ZIP remains independent research evidence and a user-held backup.
  It is not an importer input or required dependency of the migration.
- Let the user choose financial accounts before transaction/media acquisition.
  Capture those accounts in the chosen date range into one fresh personal
  workspace. Merging into populated workspaces, bank reconnection and continuing
  Toshl sync remain outside this first import.
- One capture/conversion run on one device. No migration-specific resume,
  cross-device coordination, import journal or automatic source replay. Existing
  Finance Restore retains its established recovery behavior. If a run fails, discard its incomplete workspace
  and start again from the unchanged source files in a fresh workspace.
- Preserve unsupported metadata, but do not activate recurring bills, reminders,
  budgets or planned transactions merely because they occur in the source.
- Correct balances, original currency amounts, actual ledger entry states,
  transfers, classifications and full stored receipts are required for ledger
  completion. Source-only preservation cannot substitute for these.

Whether native support for other Toshl features is required on day one remains a
product decision. Until resolved, report archival preservation and usable ledger
completion independently; never label both as a single lossless success.

## User journeys

1. The user starts the local tool and supplies a read-only Toshl token through a
   hidden prompt or a private env file. The tool
   discovers and lists accounts by name, currency and status. The user chooses
   account numbers explicitly; there is no all-accounts default. The tool fetches
   scoped records and downloads their referenced media. Nothing is written to Finance yet.
2. The tool saves the raw API responses and media locally, then inspects coverage,
   references, currencies and totals. These local files are the output of the API
   workflow, not a separate export-import option. Conversion can run offline after
   acquisition; unresolved data prevents a complete result.
3. Conversion prepares optimized image copies before upload, retaining unchanged
   originals as source material. Its preview includes before/after sizes and
   representative receipt readability checks. It produces a versioned migration
   bundle whose preview distinguishes
   live ledger records, inert preserved history, unsupported features and blockers.
   The user can inspect totals, account/category mappings and receipt examples.
4. The Finance-owned offline packager verifies the neutral bundle and creates a
   checked delivery file. The user reviews its report and explicitly confirms that
   file in Finance’s existing Restore screen. The destination remains unavailable
   as an ordinary workspace while incomplete.
5. Completion requires comparing destination counts, amounts and media with the
   source and confirming a supported backup/export path. A failed run is reported
   as incomplete; it is not resumed or repeated into that workspace. The source
   files remain unchanged for a fresh attempt.

## Requirements

| ID | Requirement |
| --- | --- |
| R01 | Preserve raw API response bytes and downloaded media, with byte counts and digests. Link normalized data to the source resource ID and JSON location. The pre-existing export ZIP is not ingested. |
| R02 | Enumerate all observed resources, columns and fields, including unknown files/fields, with an explicit coverage disposition. No dropped rows or attachments hidden behind a successful total. |
| R03 | Determine temporal and account coverage from evidence. Include archived/inactive accounts and stored future records; identify deleted, projected and template records separately. |
| R04 | Retain source resource IDs where available to map relationships and trace imported records. Filename, label or date/amount similarity is insufficient to merge records. |
| R05 | Require source IDs for records and attachment relationships. Missing or contradictory API identities are reported as unresolved; do not infer identity from filenames or add a CSV identity scheme. No cross-run deduplication is required. |
| R05a | Account selection is authoritative and recorded in the capture manifest. Filter transactions, locations and budgets by those IDs, retain the filters across pages, reject out-of-scope entries and download only their referenced media. Discovery/shared catalogs can be account-wide private source data; they do not authorize importing extra live accounts. |
| R06 | Preserve exact source decimal values, currency definitions, rates and signs. Convert to Finance minor units only when the value is exactly representable and within all destination/backup bounds. Unsupported codes or precision block complete ledger conversion. |
| R07 | Keep purchase dates as calendar dates. Preserve source audit timestamps separately from native Jazz audit metadata. Never assign invented historical dates to archive/status changes. |
| R08 | Preserve original transaction currency and account valuation when different. Qualify rate direction, scale and rounding against source facts; never fetch current FX rates as a historical replacement. Unexplained balances block completion. |
| R09 | For transfers within the selected scope, preserve both legs and pair by explicit references, including distinct currencies/amounts. For a companion account outside the selection, preserve only the selected ledger leg plus inert source counterpart metadata and an explicit external-transfer disposition. Do not fetch/import the other account, fabricate a leg or claim an internal pair. Other missing/contradictory counterparts remain unresolved. |
| R10 | Map account, category and tag identities independently of names. Preserve all category/tag associations, duplicate names, unused/archived catalogs and source account types. Explicitly report unsupported type/hierarchy mappings. |
| R11 | Separate persisted ledger entries from repeat templates, projected occurrences, deleted records and split lineage. Never double-count split parents and children. Paid/completed and pending state must not silently become settled ledger history. |
| R12 | Retrieve and retain full stored image/PDF bytes and all logical attachment links. Detect MIME type from content rather than extensions: the inspected ZIP includes PNGs named `.jpg`. Preserve original filenames and verify original size/digest. Captured originals remain immutable; optimized upload copies are distinct derivatives. No PDF rasterization, thumbnail substitution or remote-only receipt URLs. |
| R12a | Optimize images locally before upload. Measure full-resolution compression first; preserve aspect ratio, orientation, transparency, color interpretation and readable receipt detail. Never upscale, crop, flatten transparency or repeatedly recompress. Keep the original when a candidate is larger or fails validation/readability review. Leave PDFs unchanged in this step. Record source attachment ID, original/derived digests, dimensions, MIME types, byte sizes and processing settings. Show lossy conversion/resizing explicitly; do not describe it as byte-preserving. Verify final uploaded bytes against the selected derivative. |
| R13 | Account for orphaned attachments and multiple files with equal names. Preserve them as source material with access controlled independently of ordinary transaction links. Missing/error files remain blockers to archival completeness. |
| R14 | Preserve budgets/history, recurrence rules, locations, reminders, preferences, bank-import metadata and unrecognized fields as inert source material unless explicitly mapped. Mark unavailable application behavior in the preview. |
| R15 | Give imported records durable, queryable provenance. Do not label them manual or SimpleFIN to satisfy the current enum. Keep vendor data outside core transaction columns. |
| R16 | Validate the entire bundle, references, counts, amounts, media and resource budgets before destination writes. No partial preview acceptance can silently weaken financial requirements. |
| R17 | Use Finance's existing application-worker and SDK owner and the smallest supported import path; no second SDK owner, new recovery framework or fake Finance backup. |
| R18 | Scope writes to the importing identity and destination workspace. Recheck access at admission, consumption and commit boundaries. Cancellation and identity/access replacement take precedence over late results. |
| R19 | Start each run in a fresh workspace and do not apply the bundle to an existing workspace. Do not automatically retry application writes or resume an incomplete run. A new attempt uses a new workspace after the user discards the failed one. |
| R20 | Do not report an incomplete workspace as a completed migration or share it during import. Use an existing draft/publication mechanism if suitable; do not add a custom recovery subsystem. Discarding a failed workspace is an explicit user action, not automatic deletion or rollback. |
| R21 | Accept credentials through a hidden prompt or an explicitly selected private env file outside Git. An env file is plaintext, owner-only and parsed without executing shell content; it avoids Keychain prompts. Never copy credentials into arguments, logs, captures or bundles. API acquisition requires explicit initiation. Converting already captured API data runs offline without another source-mode choice. |
| R22 | Keep raw account-wide API data restricted to the importing user by default. Ordinary account/receipt grants do not grant raw source access. Any expansion of source access must be explicit; account-wide responses can include private profile metadata. |
| R23 | Preserve source and media through later Finance backup/restore, with the same access boundaries. The user must be able to retrieve source material without the converter. Never rely on a file remaining in Downloads. |
| R24 | Before import, qualify binary size, encoded payload size, record/part counts, memory and storage against current Finance and backup limits. Exceeding a limit blocks import until a supported size-qualified path exists. No truncation or hidden limit increase. |
| R25 | Provide a simple summary of source/imported counts, amount and media checks, preserved-only features and unresolved items. Claim completion only from verified results, not merely queued writes. No persistent retry history is required. |

## PDF attachment prerequisite

PDFs are transaction attachments with unchanged bytes, original filename and
`application/pdf` MIME type. They share the existing count/selection-size limits,
transaction grants, removal lifecycle and backup byte contract. Image editing and
resizing remain restricted to JPEG/PNG/WebP. Show a named file tile with native
open/download actions; a PDF renderer/editor is not required for this increment.
The shared UI primitive owns presentation and object URLs; Finance owns file
eligibility, persistence and permissions. No new dependency or schema is needed.

The existing attachment batch remains the owner: read current count → validate
selection → check interruption/completion → process one image **or** read one PDF
→ check interruption → store bytes/link → advance → check again. The PDF-read
child owns one bounded `File.arrayBuffer()` call. Cancellation, scope invalidation
and shutdown drain that read, discard its late result and prevent new writes.
Already issued file/link writes keep their existing settlement behavior. Saved
PDFs travel through the existing worker file report, but are excluded from draft
and saved image-editor eligibility. Backup/restore must preserve exact PDF bytes.

The prerequisite is implemented for review with no schema, permission or dependency
change. The user approved attachment wording on 2026-12-14. Transaction guidance
uses the approved PDF/file wording; avatar guidance retains its image-only text.
Shared DUI file tiles provide native open/download links and release owned Blob
URLs. A PDF's rendering is handled by the user's browser/document application.

Verification on disposable data: 28 attachment unit tests, 123 native permission
tests, 40 native backup tests, 131 DUI unit tests, 13 picker/avatar browser checks
and nine Finance attachment/image-editor browser tests pass. The PDF browser cases
verify exact-byte download, save/reload/removal, cold offline access after a full
browser-process restart, an offline PDF addition surviving another restart, and
exact-byte reconciliation after reconnect. Backup coverage verifies PDF filename,
MIME and exact bytes through capture, reopening and restore decoding. A subsequent
Chromium backup → restore → backup → restore qualification also verifies unchanged
PDF bytes and attachment positions through complete destination restores.
Finance and DUI checks pass without errors/warnings. The PDF prerequisite itself
does not admit the full Toshl source archive; subsequent backup work is below.

## Image preparation policy

The selected-account experiment supports the following initial settings for
review. This is a conversion step in the standalone tool, after immutable source
capture and before Finance upload; it is not an additional source/import mode.

| Source | Proposed prepared receipt |
| --- | --- |
| JPEG | WebP quality 85 with sharp YUV conversion, at original dimensions |
| 8-bit PNG | Lossless exact WebP at original dimensions, retaining alpha |
| PDF | Unchanged bytes |
| Encoding is larger | Original file and type |

Preserve ICC profiles, EXIF and XMP, check source/output geometry and digests, and
review readability. Do not force the normal manual-upload 2048-pixel cap onto
already prepared imports. Finance must validate and store the prepared bytes
without a second lossy encoding pass. A source format/bit depth/metadata case
outside the supported preparation contract must stay original or be reported;
it must not be silently reduced to this sample's capabilities.

Saved prepared media total 11.41 MiB; originals remain immutable. Finance's
offline packager verifies these reviewable local outputs and complete-backup
capacity before producing a delivery file. The existing Restore confirmation
is the destination write boundary.

## Separation boundary

The converter owns Toshl API acquisition, media downloads, source reconciliation and
vendor-to-neutral mapping. Finance owns neutral bundle admission, domain mapping,
authorization, writes and subsequent backups. The converter must run without
Finance private source imports or Jazz credentials.

The proposed bundle contains a versioned manifest, source namespace and capture
evidence, normalized records with stable references, media objects with digests,
field dispositions, preservation material and a reconciliation report. Exact
decimals and integers cross this boundary as text; bytes live in identified binary
members rather than arbitrary embedded JSON arrays.

The first review container is a directory with `bundle.json` and indexed binary
members, defined in the [bundle contract](bundle.md) and its canonical Finance
receiver schema. The contract identifies its version, validates references,
declares member digests and bounds resource consumption. A digest detects changed bytes; it does not prove
the source export was complete or authentic. A durable operation identity or
mapping journal is unnecessary for the single-run workflow.

Prefer a small contract exported from a Finance-owned supported entry point.
Do not introduce a universal multi-provider import framework or a new shared
package solely for this feature. Extract a package only if the two independently
buildable consumers need it. Deleting/moving the converter must leave Finance
builds, imported records, provenance, receipts and source retrieval functional.

## Acceptance scenarios

| Scenario | Required outcome |
| --- | --- |
| Two genuine transactions share date, amount and description | Both survive; name/amount matching does not merge them. |
| User selects two of many financial accounts | Only those accounts' entries and referenced receipt files are captured for live import; discovery/shared catalogs remain inert source metadata. |
| Selected account transfers to an unselected account | Keep the selected leg and report the outside counterpart; do not expand the selection or create a false internal pair. |
| Import fails or the browser closes before completion | Run remains incomplete. Discard that workspace and start fresh from the source files; no resume or replay support required. |
| JPEG, PNG named `.jpg`, PDF and multiple attachments on one entry | Full stored bytes and all links survive import and backup/restore; MIME type reflects content. |
| API inventory references receipts that could not be downloaded | Report unresolved files; do not fall back to filename matching against a ZIP. |
| Image optimization changes bytes | Original source bytes remain recoverable; derivative provenance and byte checks remain distinct; review receipt detail before upload. |
| Optimization enlarges a file or changes its orientation/transparency incorrectly | Use the original or report the file unresolved; no silent quality downgrade to meet backup limits. |
| An attachment is inaccessible or a filename collides | Preserve identities; report missing bytes; never substitute another file. |
| USD account contains an EUR entry and cross-currency transfer | Preserve original money and account valuation; independently reconcile both legs and balances. |
| Source contains precision Finance cannot represent | Keep exact source; block ledger-complete result without rounding. |
| Split history and an unbounded repeating template exist | Preserve lineage/rule; do not duplicate a parent or generate unbounded future entries. |
| Account has an opening balance or adjustment | Represent it without fictional spending/income and match a source balance checkpoint. |
| User cancels or loses access | Stop new work through the existing runtime; do not report completion. No resumable state is required. |
| Source archive plus receipt bytes exceed backup limits | Refuse admission; no workspace that cannot be completely backed up. |
| Converter is removed and Toshl token is revoked | Finance records, offline receipts, provenance and source retrieval still work. |

## Implementation and qualification

- [x] Capture the first selected account through the API, preserving complete raw
      responses and all 127 referenced receipts outside Git. Other source features
      remain explicitly unqualified in the [coverage worksheet](coverage.md).
- [x] Implement reusable preparation, exact offline conversion and neutral bundle
      validation. Unsupported financial mappings stop before a complete result.
- [x] Add PDF receipts, ordered attachments, generic migration provenance and
      importer-private source storage with complete backup/restore.
- [x] Implement Finance-owned offline packaging and original-source extraction.
      Existing Finance Restore owns authorization, writes, verification and publication.
      No additional SDK/session owner, import journal or permanent Toshl UI is needed.
- [x] Verify complete synthetic import, editing, two cold offline restarts,
      subsequent backup and byte-for-byte original-source recovery through the real app.
- [x] Run 1,983 Finance unit/native tests, 110 restore recovery checks and all ten
      receipt/import browser scenarios. All 49 Python checks pass locally, including
      native WebP preparation. Finance/test types, generated schema and scope checks pass.
- [x] Produce a read-only real-source projection/capacity assessment for all three
      possible account kinds without choosing one, creating a delivery file or writing
      financial data. The latest neutral bundle contains 421 transactions, four
      preserved tombstones, 12 categories, 24 native tags from 22 source identities,
      127 receipts and 265 indexed members totaling 46,314,883 bytes. The manifest plus
      every member verifies, and all 1,748 projected native records fit admission.
- [x] Confirm Cash for the first selected account. Interactive conversion now asks
      for each selected account type; explicit mappings support unattended use.
- [x] User review of prepared receipt readability, approved on 2026-12-15 after
      reviewing the portable receipt comparison artifact.
- [ ] User review of the PR; any
      personal/production migration remains a separate explicit action.

Twenty-four tag links differ from their Toshl tag's default category. Eight
category-context mappings retain the actual transaction categories and all tag
associations, producing 24 native tags for 22 source tag identities. Every copy
retains the original source ID/pointer; source defaults remain private evidence.
Names are not used to merge source records. The converter reports these mappings.

The complete [workflow](../../../../tools/finance-migration/README.md) is API
capture → preparation → neutral conversion → Finance offline packaging → existing
Restore confirmation → complete backup → Finance offline source extraction.
See the [bundle contract](bundle.md) for states, ownership, bounds and compatibility.
The source tool uses Python's standard library plus installed WebP command-line
programs for preparation. Finance packaging uses existing workspace dependencies;
no dependency or production deployment was added. Prepared media remain
11,959,892 bytes, with all originals preserved. The user confirmed Cash for the
first real account; no real Finance import has run.
The offline packager subsequently wrote and independently reopened a private Cash
delivery file: one account, 421 transactions, 127 receipts and 86,475,199 bytes.
The user approved receipt readability on 2026-12-15. PR review and the actual
Restore confirmation remain pending.

### Capture verification

On 2026-12-14, all 31 synthetic HTTP/file contract tests passed without contacting
Toshl. They cover exact numeric/media bytes, shared references and ordering,
tombstones and unavailable files, budget history, request/truncation failures,
size limits, explicit account selection, scoped pagination and external transfer
references. Earlier checks exposed and fixed dropped filters and missing metadata
length verification. Certificate failures provide installation guidance without
retrying or bypassing verification. API-provided HTTPS CDN addresses work without
the API token; unsafe URL forms fail before connection and redirects stop capture.

The optional env file is user-requested private plaintext credential storage,
outside the repository with owner-only permissions. Three checks verify literal
parsing, permission/content rejection and CLI acquisition without a password
prompt or token leakage into logs/captures. No shell content is executed and no
Keychain dependency is introduced.

The real selected-account capture separately verifies live receipt access, saved
hashes, source relationships and ledger reconciliation as recorded in coverage.
All source data and exact balance calculations remain outside Git. No Finance
data was accessed or changed, and broader source coverage is not yet established.
