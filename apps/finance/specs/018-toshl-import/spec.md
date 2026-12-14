# Toshl migration — draft specification

Status: draft for review, 2026-12-13. The user authorized research toward a spec.
This document proposes scope and requirements; it does not authorize production
migration or claim the source format has been qualified. See [research](research.md)
and the [coverage worksheet](coverage.md). No active feature selector changes.

## Goal and proposed first release

Move the user's complete Toshl financial history and stored receipts into a fresh
Delightful Finance personal workspace, retaining source data that Finance cannot
yet represent. Make every omission and semantic limitation visible before import.
After migration, Finance records and receipt bytes must work without Toshl or the
converter, and a Finance backup must preserve both the usable ledger and retained
source material.

Proposed defaults, pending review:

- A standalone local converter, with Toshl-specific code outside Finance.
- Preserve the supplied All data export ZIP. It contains media only, so the next
  source to qualify is read-only API capture for transactions and explicit receipt
  links. Do not require the user to find a different manual export to proceed.
- One complete source-user dataset into one fresh personal workspace. No initial
  merge into populated workspaces, account subset import, bank reconnection, or
  continuing Toshl sync. These can be separately specified later.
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

1. The user selects supplied export files or a local API capture. Inspection produces a file/resource
   inventory, date range, source namespace, currency definitions, media counts and
   coverage report without writing any Finance data.
2. The user resolves missing media, ambiguous identities and source-format gaps.
   If API capture is needed, the tool explains what it reads and produces a sealed
   local capture that can be remapped offline without credentials.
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
| R01 | Preserve each supplied source file unchanged, with byte count and digest. Derived normalized data must remain linked to the source member, row/JSON pointer and source identity where available. |
| R02 | Enumerate all observed resources, columns and fields, including unknown files/fields, with an explicit coverage disposition. No dropped rows or attachments hidden behind a successful total. |
| R03 | Determine temporal and account coverage from evidence. Include archived/inactive accounts and stored future records; identify deleted, projected and template records separately. |
| R04 | Retain source resource IDs where available to map relationships and trace imported records. Filename, label or date/amount similarity is insufficient to merge records. |
| R05 | If exports lack IDs, use source file/member and row positions to distinguish records within that input, provided relationships can still be established reliably. Obtain API IDs only where needed for correct mapping. Do not build deduplication across runs or exports. |
| R06 | Preserve exact source decimal values, currency definitions, rates and signs. Convert to Finance minor units only when the value is exactly representable and within all destination/backup bounds. Unsupported codes or precision block complete ledger conversion. |
| R07 | Keep purchase dates as calendar dates. Preserve source audit timestamps separately from native Jazz audit metadata. Never assign invented historical dates to archive/status changes. |
| R08 | Preserve original transaction currency and account valuation when different. Qualify rate direction, scale and rounding against source facts; never fetch current FX rates as a historical replacement. Unexplained balances block completion. |
| R09 | Preserve both transfer legs and pair by explicit source references. Support distinct leg currencies/amounts. Missing/contradictory counterparts block the affected transfer, without inventing a balancing leg. |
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
| R21 | Keep credentials transient and absent from arguments, logs, captures and bundles. Network capture requires explicit initiation; reading/converting a local archive must not contact Toshl. |
| R22 | Keep raw account-wide source material restricted to the importing user by default. Ordinary account/receipt grants do not grant raw export access. Any expansion of source access must be explicit; source archives can contain unrelated profile/device/payment metadata. |
| R23 | Preserve source and media through later Finance backup/restore, with the same access boundaries. The user must be able to retrieve source material without the converter. Never rely on a file remaining in Downloads. |
| R24 | Before import, qualify binary size, encoded payload size, record/part counts, memory and storage against current Finance and backup limits. Exceeding a limit blocks import until a supported size-qualified path exists. No truncation or hidden limit increase. |
| R25 | Provide a simple summary of source/imported counts, amount and media checks, preserved-only features and unresolved items. Claim completion only from verified results, not merely queued writes. No persistent retry history is required. |

## Separation boundary

The converter owns archive parsing, Toshl API access, source reconciliation and
vendor-to-neutral mapping. Finance owns neutral bundle admission, domain mapping,
authorization, writes and subsequent backups. The converter must run without
Finance private source imports or Jazz credentials.

The proposed bundle contains a versioned manifest, source namespace and capture
evidence, normalized records with stable references, media objects with digests,
field dispositions, preservation material and a reconciliation report. Exact
decimals and integers cross this boundary as text; bytes live in identified binary
members rather than arbitrary embedded JSON arrays.

Choose the final container and byte-level schema after real-export size inspection.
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
| Import fails or the browser closes before completion | Run remains incomplete. Discard that workspace and start fresh from the source files; no resume or replay support required. |
| JPEG, PNG named `.jpg`, PDF and multiple attachments on one entry | Full stored bytes and all links survive import and backup/restore; MIME type reflects content. |
| Full CSV export has no receipts but media are expected | Coverage remains unresolved; request/inspect full attachment export or API inventory. |
| An attachment is inaccessible or a filename collides | Preserve identities; report missing bytes; never substitute another file. |
| USD account contains an EUR entry and cross-currency transfer | Preserve original money and account valuation; independently reconcile both legs and balances. |
| Source contains precision Finance cannot represent | Keep exact source; block ledger-complete result without rounding. |
| Split history and an unbounded repeating template exist | Preserve lineage/rule; do not duplicate a parent or generate unbounded future entries. |
| Account has an opening balance or adjustment | Represent it without fictional spending/income and match a source balance checkpoint. |
| User cancels or loses access | Stop new work through the existing runtime; do not report completion. No resumable state is required. |
| Source archive plus receipt bytes exceed backup limits | Refuse admission; no workspace that cannot be completely backed up. |
| Converter is removed and Toshl token is revoked | Finance records, offline receipts, provenance and source retrieval still work. |

## Evidence and implementation sequence

- [x] E1a: Inspect the supplied ZIP; inventory and verify all media bytes locally.
- [ ] E1b: Obtain structured transaction data and receipt references; complete the
  coverage worksheet, privacy scope and source-identity evidence.
- [ ] E2: Resolve export gaps through an authorized read-only capture if needed;
  verify pagination, dates, currency/rate semantics and attachment inventory.
  The standalone [capture tool](../../../../tools/finance-migration/capture.py)
  is implemented for review, with [local usage notes](../../../../tools/finance-migration/README.md).
  Syntax was checked; functional checks and a real API capture have not run.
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

E1a has a verified media inventory. The user confirmed this is the file obtained
from Toshl's All data export; its contents have no structured transaction data.
E1b therefore needs another structured source, with the read-only API as the next
candidate to qualify. No further manual export is assumed to exist.
The supplied media total about 709 MiB, exceeding the current 16 MiB combined
backup limit. A complete backup path needs a focused size-qualified change;
resumability remains out of scope. E2–E4 depend on transaction/linkage evidence; documentary
requirements and architecture review can proceed. Finance runtime/schema code
is unchanged. The standalone research capture script is the only executable
implementation so far; it uses Python's standard library and has no dependencies.
