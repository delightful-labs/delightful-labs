# Toshl migration — draft specification

Status: draft for review, updated 2026-12-14. The user selected the API-only path.
This document proposes scope and requirements; it does not authorize production
migration or claim the source format has been qualified. See [research](research.md)
and the [coverage worksheet](coverage.md). No active feature selector changes.

## Goal and proposed first release

Move the selected Toshl financial accounts' history and stored receipts into a fresh
Delightful Finance personal workspace, retaining source data that Finance cannot
yet represent. Make every omission and semantic limitation visible before import.
After migration, Finance records and receipt bytes must work without Toshl or the
converter, and a Finance backup must preserve both the usable ledger and retained
source material.

Proposed defaults, pending review:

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
- One run on one device. No resumable imports, cross-device coordination, import
  journal or automatic replay. If a run fails, discard its incomplete workspace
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

1. The user starts the local tool and enters a read-only Toshl token. The tool
   discovers and lists accounts by name, currency and status. The user chooses
   account numbers explicitly; there is no all-accounts default. The tool fetches
   scoped records and downloads their referenced media. Nothing is written to Finance yet.
2. The tool saves the raw API responses and media locally, then inspects coverage,
   references, currencies and totals. These local files are the output of the API
   workflow, not a separate export-import option. Conversion can run offline after
   acquisition; unresolved data prevents a complete result.
3. Conversion produces a versioned migration bundle. Its preview distinguishes
   live ledger records, inert preserved history, unsupported features and blockers.
   The user can inspect totals, account/category mappings and receipt examples.
4. An authorized Finance user reviews that bundle and explicitly starts import.
   The destination remains unavailable as an ordinary workspace while incomplete.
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
| R12 | Retrieve and retain full stored image/PDF bytes and all logical attachment links. Detect MIME type from content rather than extensions: the inspected ZIP includes PNGs named `.jpg`. Preserve original filenames and verify size/digest. No recompression, PDF rasterization, thumbnail substitution or remote-only receipt URLs. |
| R13 | Account for orphaned attachments and multiple files with equal names. Preserve them as source material with access controlled independently of ordinary transaction links. Missing/error files remain blockers to archival completeness. |
| R14 | Preserve budgets/history, recurrence rules, locations, reminders, preferences, bank-import metadata and unrecognized fields as inert source material unless explicitly mapped. Mark unavailable application behavior in the preview. |
| R15 | Give imported records durable, queryable provenance. Do not label them manual or SimpleFIN to satisfy the current enum. Keep vendor data outside core transaction columns. |
| R16 | Validate the entire bundle, references, counts, amounts, media and resource budgets before destination writes. No partial preview acceptance can silently weaken financial requirements. |
| R17 | Use Finance's existing application-worker and SDK owner and the smallest supported import path; no second SDK owner, new recovery framework or fake Finance backup. |
| R18 | Scope writes to the importing identity and destination workspace. Recheck access at admission, consumption and commit boundaries. Cancellation and identity/access replacement take precedence over late results. |
| R19 | Start each run in a fresh workspace and do not apply the bundle to an existing workspace. Do not automatically retry application writes or resume an incomplete run. A new attempt uses a new workspace after the user discards the failed one. |
| R20 | Do not report an incomplete workspace as a completed migration or share it during import. Use an existing draft/publication mechanism if suitable; do not add a custom recovery subsystem. Discarding a failed workspace is an explicit user action, not automatic deletion or rollback. |
| R21 | Keep credentials transient and absent from arguments, logs, captures and bundles. API acquisition requires explicit initiation. Converting already captured API data runs offline without another source-mode choice. |
| R22 | Keep raw account-wide API data restricted to the importing user by default. Ordinary account/receipt grants do not grant raw source access. Any expansion of source access must be explicit; account-wide responses can include private profile metadata. |
| R23 | Preserve source and media through later Finance backup/restore, with the same access boundaries. The user must be able to retrieve source material without the converter. Never rely on a file remaining in Downloads. |
| R24 | Before import, qualify binary size, encoded payload size, record/part counts, memory and storage against current Finance and backup limits. Exceeding a limit blocks import until a supported size-qualified path exists. No truncation or hidden limit increase. |
| R25 | Provide a simple summary of source/imported counts, amount and media checks, preserved-only features and unresolved items. Claim completion only from verified results, not merely queued writes. No persistent retry history is required. |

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

Choose the final container and byte-level schema after API capture inspection.
The contract must identify its version, validate references and member digests,
and bound resource consumption. A digest detects changed bytes; it does not prove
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
| An attachment is inaccessible or a filename collides | Preserve identities; report missing bytes; never substitute another file. |
| USD account contains an EUR entry and cross-currency transfer | Preserve original money and account valuation; independently reconcile both legs and balances. |
| Source contains precision Finance cannot represent | Keep exact source; block ledger-complete result without rounding. |
| Split history and an unbounded repeating template exist | Preserve lineage/rule; do not duplicate a parent or generate unbounded future entries. |
| Account has an opening balance or adjustment | Represent it without fictional spending/income and match a source balance checkpoint. |
| User cancels or loses access | Stop new work through the existing runtime; do not report completion. No resumable state is required. |
| Source archive plus receipt bytes exceed backup limits | Refuse admission; no workspace that cannot be completely backed up. |
| Converter is removed and Toshl token is revoked | Finance records, offline receipts, provenance and source retrieval still work. |

## Evidence and implementation sequence

- [x] E1a: Inspect the supplied ZIP as research evidence; it is not an import mode.
- [ ] E1b: Capture API metadata; complete the coverage worksheet, privacy scope
  and source-identity evidence.
- [ ] E2: Download API-referenced media and verify receipt relationships,
  pagination, dates, currency/rate semantics and attachment coverage.
  The standalone [capture tool](../../../../tools/finance-migration/capture.py)
  is implemented for review, with [local usage notes](../../../../tools/finance-migration/README.md).
  Syntax and all 28 [offline behavior tests](../../../../tools/finance-migration/test_capture.py)
  pass. No real API capture has run.
  It now includes API media downloading in a separate
  [media module](../../../../tools/finance-migration/media.py). Downloads are
  streamed unchanged, hashed, and linked by attachment/entry IDs. JPEG/PNG/PDF
  signatures, 32 MiB per-file and 2 GiB total capture bounds are explicit.
  Deleted tombstones remain source history; unavailable live media keep the
  capture incomplete. Media addresses returned by the API are fetched over HTTPS
  without the API token, without requiring the documentation's example hostname.
  Live download/auth behavior still requires qualification.
- [ ] E3: Review native-support versus preservation-only decisions, fresh-workspace
  scope, source access and backup-size prerequisites with the user.
- [ ] E4: Finalize bundle schema and Finance additive provenance/source/financial
  changes. Review exact runtime/migration plan and meaningful tests before code.
- [ ] E5: Implement converter capture/inspection and pure offline mapping in small
  reviewable batches; qualify with synthetic fixtures derived from observed shapes.
- [ ] E6: Implement Finance admission/import using the existing owner, permissions
  and a single-run workflow. Include native/backup changes only as reviewed.
- [ ] E7: Verify correct amounts, relationships, media hashes, limits, offline
  backup/restore and a clear incomplete result on failure. No interruption/resume
  matrix or cross-device retry tests are in scope.
- [ ] E8: Produce a dry-run report for the real source and review it before any
  real destination writes. Production migration is a separate action.

The ZIP inspection informed media format and size requirements. The user selected
the API as the sole migration source; no manual export is needed for the workflow.
The next evidence is an actual API capture with explicit transaction/media IDs.
The full historical ZIP contains about 709 MiB, exceeding the current 16 MiB
combined backup limit. Measure the selected accounts' actual capture before
deciding whether that subset needs a size-qualified backup change;
resumability remains out of scope. E2–E4 depend on transaction/linkage evidence; documentary
requirements and architecture review can proceed. Finance runtime/schema code
is unchanged. The standalone capture script and media module are the only executable
implementation so far; they use Python's standard library and have no dependencies.

### Offline capture verification

On 2026-12-14, 20 synthetic HTTP/file contract tests passed without contacting
Toshl. The initial run exposed dropped pagination filters and missing metadata
length verification. Pagination now retains the original date/deletion/expansion
filters and rejects scope changes; metadata length mismatches stop capture even
when the received prefix parses as valid JSON.

The suite also verifies unchanged numeric text and media bytes, shared references,
attachment order, tombstones, unavailable files, budget history, request failures,
size limits and isolation of API credentials from files/logs/media requests.
These results qualify the offline implementation, not the user's live API
coverage, media host or full image/PDF decoding. No Finance data was accessed.

Four additional checks bring the suite to 24: explicit interactive selection,
account-scoped requests and media, rejection of out-of-scope entries, and transfer
references to unselected accounts without companion fetching. The original
pagination checks now also require the account filter to survive each page.

Two additional certificate-error checks bring the suite to 26. API trust failures
now produce Python-installation guidance, with no retry or verification bypass;
media trust failures retain an incomplete manifest and remove partial files.
These are mocked failures, not proof of the certificate setup on another computer.

The user's live metadata capture reached 425 entries, then stopped at the old
single-host media guard. The downloader now uses HTTPS addresses returned by the
authenticated API, without forwarding the token. Two additional checks bring the
suite to 28: a CDN host with an explicit standard port and query string succeeds
offline, while insecure/credential-bearing/custom-port/fragment URLs fail before
media connection. Redirects remain unsupported. The actual failed media hostname
and a successful live receipt download have not yet been observed here.
