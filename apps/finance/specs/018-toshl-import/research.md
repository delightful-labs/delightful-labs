# Toshl migration research

Current scope clarification (2026-12-15): the standalone Python importer writes a regular Finance backup directly. Source archives stay outside Finance. The
user explicitly rejected storing Toshl backups/captures in Finance. Preservation-layer
proposals below are historical research, superseded by the [current spec](spec.md) and
[receipt-only delivery contract](bundle.md).

Research dates: 2026-12-13–14. Status: research and proposed requirements, not an
approved implementation spec. Initial research used no real exports. Subsequently,
the user supplied an attachment ZIP, inspected locally as recorded in
[coverage](coverage.md). The user subsequently authorized read-only API access and
one selected-account capture, whose sanitized results are recorded there. No
financial writes were made. Finance inspection is based on commit `e7b8f5e7`;
recheck the target branch before implementation. The active feature selector is
unchanged.

Scope clarification: the user requested a simple one-time importer. Resumability,
cross-device retries and durable import journals are out of scope. Failed runs
use a discard-and-start-fresh workflow; the draft spec reflects that decision.
The user subsequently requested selecting a few financial accounts to start.
Selection is explicit before transaction/media capture, and the importer must
respect it. Shared catalogs remain inert source data rather than additional live
accounts; outside-account transfer references must not expand the selection.

## Selected approach: API only

Build a separate local migration tool, initially a CLI, with a versioned file
boundary into Finance. Use Toshl's read-only API for all financial records,
attachment metadata and full media downloads. The user selected this single path
on 2026-12-14. There is no local-export import option, CSV/ZIP parser or fallback
receipt matching. Files saved by the API tool are intermediate capture artifacts.
The first selected-account capture verifies live media access and ledger
reconciliation; it does not qualify every account or source feature.

Finance should own destination validation, preview, authorization, persistence,
and backup compatibility. Toshl authentication, network requests, media downloads,
and source-specific transformations should live entirely outside Finance. A
standalone app/package in the monorepo can later move to another repository
without changing its file contract. This is a recommendation, not a new app or
dependency added by this research.

Define two independently reported results:

1. **Preserved:** every acquired source byte and relationship remains recoverable
   in a verified archive, with unresolved source omissions recorded.
2. **Usable in Finance:** supported records behave correctly in Finance; other
   fields have an explicit disposition and remain accessible as source material.

Archiving a recurrence rule does not implement recurring bills. Keeping an
exchange rate in source material does not make Finance's balances correct.
Migration cannot claim complete success with missing media, unexplained balance
differences, or silent mapping losses. It also cannot recover originals already
deleted or discarded by Toshl.

## Routes evaluated during research

This comparison explains the API choice. The other routes are not supported
import modes. The supplied ZIP remains independent research evidence and a
user-held backup; it is not required by the importer.

| Route                                    | Documented coverage                                                                                  | Assessment                                                                           |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| All data export                          | Policy describes CSV, image attachments and metadata; supplied ZIP contains media only               | Not selected: supplied file has no structured transactions or explicit receipt links |
| Ordinary CSV/XLS export with attachments | Transaction file and media folders in ZIP; transfers and balance reconciliations included by default | Not selected: requires another parser and relationship qualification                 |
| PDF report                               | Readable statements and embedded receipts                                                            | Useful visual reference, unsuitable as canonical structured input                    |
| OFX                                      | Transaction export, without categories/tags                                                          | Inadequate as the migration source                                                   |
| API JSON and attachment downloads        | Rich structured records, IDs, links and metadata                                                     | Selected sole source; live behavior still needs qualification                        |

Sources: Toshl's [data portability policy](https://toshl.com/privacy/) explicitly
distinguishes All data export from richer API access and cautions that export
formats can limit budgets, locations, and repeat settings. Its
[export announcement](https://toshl.com/blog/email-reports-file-exports-and-the-unbearable-lightness-of-being-informed/)
documents the ordinary export/media behavior above. These sources do not publish
a complete All data export file schema.

The selected tool reads resources directly. It does not generate a Toshl export
through `POST /exports` or depend on manually downloading one.

Many developer pages were last modified in January 2024; the ordinary export
announcement is from 2021. They were read during this research, but are documented
contracts rather than proof of current account behavior.

### API acquisition details

The [API overview](https://developer.toshl.com/docs/) documents HTTPS JSON,
version 1, pagination via HTTP Link headers, rate-limit headers, omitted empty
values, and opaque modification values. Proposed capture requirements:

- Pin the API version; preserve raw response bodies and relevant response headers.
- Follow every next-page link. Never equate one successful page with completion.
- Stop clearly on throttling or request failure. A fresh capture can be started;
  automatic retries and persistent download checkpoints are not required.
- Preserve exact numeric text before decimal conversion; do not first parse money
  into binary floating point and attempt to repair precision afterward.
- Preserve unknown fields in the external archive. Typed mapping consumes known
  fields and reports unsupported ones.

[Entry listing](https://developer.toshl.com/docs/entries/list/) has date-range,
deleted-record, and repeat-expansion controls. The docs mark dates required but
show a request without them. Verify actual unfiltered behavior and earliest/latest
coverage; never default to the current month or stop at today. Capture stored
entries/templates with expansion disabled, and distinguish projected occurrences
from persisted transactions.

[Account listing](https://developer.toshl.com/docs/accounts/list/) supports active,
inactive, archived and deleted records. Enumerate all relevant statuses and keep
tombstones in the archive; do not turn deleted entries into live Finance rows.

The [sync protocol](https://developer.toshl.com/docs/sync/) uses endpoint-specific
`Toshl-Modified` values and `include_deleted`. Use server-issued cursors rather than
a local clock. A final reconciliation pass should detect changes during capture;
no documented atomic snapshot guarantee was found. Verify how cursors interact
with pagination and date windows before relying on that comparison. If the
source keeps changing, report that a consistent capture was not established.

### Images and PDFs

Despite its `/images` naming, Toshl's [attachment model](https://developer.toshl.com/docs/images/)
supports JPEG and PDF. Retrieve the stored file using `path` plus `filename`;
`thumb.jpg` is a preview. Preserve the exact full-file bytes delivered by Toshl,
including PDFs, without recompression or image-editor processing. The API's
documented upload size restriction does not justify rejecting larger historical
downloads. Whether Toshl retains the original pre-upload image is unverified.

The [attachment inventory](https://developer.toshl.com/docs/images/list/) can be
enumerated separately from entries and includes status/deletion controls.
[Attachment lookup](https://developer.toshl.com/docs/images/get/) documents both
`images:r` and `entries:r`. Use the global inventory to resolve attachment metadata,
but download only files referenced by the selected accounts' captured entries.
Unreferenced inventory files cannot safely be assigned to a selected account.

Proposed media requirements:

- Keep attachment IDs, entry links, source names, MIME types, order where known,
  byte counts, SHA-256 digests and acquisition outcomes in a manifest.
- Missing, pending, error, deleting, or inaccessible files stay visible as
  unresolved items. Do not replace them with thumbnails or silently skip them.
- Preserve every attachment ID and relationship, including byte-identical files.
  No deduplication feature is required.
- Verify bytes after writing to Finance and after a Finance backup/restore round
  trip. Receipts must remain available offline without Toshl URLs or credentials.
- For API downloads, qualify authorization and redirects; do not forward an API
  token to an arbitrary media host. Use controlled local filenames based on IDs,
  keep original filenames as metadata, and bound downloads before import.

## Backup bounds and image preparation

Implementation update: the [current delivery contract](bundle.md)
records the bounded larger Finance backup profile and its native desktop
qualification. The original limits below explain the blocker discovered during
research; current shared limits have since been raised for all supported envelope versions.

The current 16 MiB aggregate attachment ceiling comes from the shared Local First
v1 backup contract, not a Toshl, Jazz or upload-service limit. It accompanies an
8 MiB per-file ceiling, 32 MiB decoded JSON payload ceiling and 64 MiB outer-file
ceiling. See [implemented bounds](../../../../packages/local-first/src/lib/backup/types.ts)
and the [original scale rationale](../../../../packages/local-first/specs/003-verified-backup/plan.md).
V1 builds the complete payload in memory and stores attachments as base64 text;
the envelope adds further encoding. Its initial limits deliberately bounded
allocation and work. Historical desktop measurements showed substantial memory
amplification and event-loop delays even with an 8 MiB attachment; those are
prototype observations, not present-day phone qualification. See
[measurements](../../../../packages/local-first/specs/003-verified-backup/test-app-performance.md).

The real Toshl subset establishes a need to revisit these initial bounds. Raising
only the aggregate attachment constant is insufficient: payload/envelope bounds,
memory behavior and complete round-trip retention must agree. Prefer the smallest
coordinated change that fits measured data; a streaming format is not assumed
necessary before that investigation.

The existing Finance attachment workflow already fits images within 2048×2048
and re-encodes at quality 0.85 while retaining the input MIME type. See the
[attachment actor](../../src/lib/machines/transactions/attachments/transaction-attachments.ts)
and [image operations](../../src/lib/domain/image-processing.ts). Toshl acquisition
deliberately captures source bytes before this separate preparation stage. The
user now requests optimization before upload. Apply it to derived copies, keeping
the captured originals and all attachment identities intact. This changes the
earlier ban on any recompression; it does not authorize overwriting source files.

Measure compression at original dimensions before reducing resolution, since
small receipt text matters. WebP is a candidate for both lossy JPEG-derived copies
and lossless PNG-derived copies; preserve alpha and metadata intentionally rather
than relying on encoder defaults. Google's [encoder documentation](https://developers.google.com/speed/webp/docs/cwebp)
distinguishes lossy quality from lossless compression effort and documents exact
transparent-pixel handling and metadata retention. The saved-file experiment in
[coverage](coverage.md) supports proposing original dimensions, JPEG-derived WebP
quality 85 and lossless exact PNG-derived WebP. Its output is 11.41 MiB, with
matching source metadata and exact decoded PNG pixels; seven representative pairs
were reviewed visually. Original files remain when conversion is larger, and
PDFs remain unchanged. A private gallery is available for user review. No new
codec dependency has been installed or added to the tool; the reusable preparation
implementation and its supported encoder boundary still need review.

Optimization reduces ordinary attachment upload/storage costs. Original media stay
in the external capture; Finance receives only the chosen receipt copy. Measure
Finance backup size using its actual ledger records, receipts and encoding overhead.

## Source semantics and Finance fit

The [entry model](https://developer.toshl.com/docs/entries/) includes signed
amounts, account-relative and main-currency rates, calendar dates, categories,
tags, locations, repeats, companion transfer IDs, reminders, bank-import metadata,
pending state, split lineage and paid/completed state. Preserve these structures
before attempting a destination projection. Companion transfer IDs identify the
other entry; they are not an independent transfer-group ID.

The [account model](https://developer.toshl.com/docs/accounts/) includes opening
and current balances, currency/rate, hierarchy, status, goals, ordering and bank
connection metadata. Preserve it without treating the migration as permission to
establish new bank connections.

[Budgets](https://developer.toshl.com/docs/budgets/) have recurrence, filters and
rollovers, and the ordinary endpoint describes active budgets. Inspect
[budget history](https://developer.toshl.com/docs/budgets/history/list/) separately;
fetching only current budgets does not establish historical coverage.
[Locations](https://developer.toshl.com/docs/entries/locations/) can hold venue
identity, name, address and coordinates beyond an entry's location reference.

Local code references are relative to `apps/finance/`:

| Source concern                                                                     | Inspected Finance capability                                                                          | Spec implication                                                                                                                               |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Amount, sign, date                                                                 | `src/lib/schema/transactions.ts`: integer minor amount, explicit income/expense, currency, `bookedOn` | Convert exact decimals by supported currency exponent; retain date-only values without timezone shifts; block unrepresentable precision/range  |
| Per-entry foreign exchange                                                         | Transaction currency exists; no per-entry exchange-rate field found                                   | Preserve original amount/rates and determine ledger/reporting policy; never substitute today's rate                                            |
| Transfers                                                                          | Same file has linked expense/income and per-leg currencies/amounts                                    | Pair by source IDs, preserve both legs, validate cross-currency cases, report missing counterparts                                             |
| Categories and tags                                                                | `src/lib/schema/categories.ts`, `tags.ts`, transaction tag join table                                 | Map source IDs rather than names; preserve kind, links, unused/archived records and duplicates                                                 |
| Accounts                                                                           | `src/lib/schema/accounts.ts`: cash/bank/card, currency, archive timestamp                             | Toshl's richer types/hierarchy and opening balances need explicit treatment; do not invent historical archive dates                            |
| Attachments                                                                        | `src/lib/schema/attachments.ts`: file metadata, byte parts and transaction links                      | Existing storage is a candidate; verify permissions, limits and byte preservation rather than assuming UI upload support equals import support |
| Provenance                                                                         | Source enum and backup validator accept only manual/SimpleFIN                                         | Need a generic imported origin or approved additive schema; do not disguise Toshl as SimpleFIN/manual                                          |
| Budgets, repeat automation, split lineage, location, reminders, pending/paid state | No equivalent fields found in inspected core transaction schema                                       | Preserve source structures; identify which require native support before calling the migration usable                                          |
| Source timestamps                                                                  | Jazz audit and `bookedOn` are distinct                                                                | Keep Toshl timestamps as source provenance; never forge Jazz audit identity/time                                                               |

`src/lib/backup/workspace.ts` validates Finance's released archive profile and
contains a v2 source-document facility. It is **not** an arbitrary foreign-data
envelope: it restricts source documents to JSON and at most one source document,
and transaction sources to the current enum. Attachment and safe-integer limits
also need qualification. Do not simply manufacture a `.dlf` file, relabel a Toshl
ZIP as a Finance backup, or assume existing restore supports this proposal.

## Proposed separation contract

```text
Toshl read-only API: structured resources + full receipt downloads
  -> standalone capture / inspect / map tool
  -> standalone Python backup writer
  -> ordinary ledger records + receipts in the existing backup profile
  -> existing Restore Workspace flow into a new workspace
```

The external tool owns all Toshl knowledge. Its pure mapping layer can run again
offline against a sealed capture. It must not depend on Finance private modules,
Jazz sessions or application actors. Shared contracts should use supported exports
and plain serializable data, with exact decimals/large integers encoded as text.

The standalone Python tool owns conversion, reconciliation, validation and backup writing.
Finance uses its existing backup validator and Restore workflow. Original transaction IDs
use the existing external-ID field with ordinary manual-source transactions. There is no
new Finance migration schema, source type, app packager or persistence adapter. Raw vendor
JSON, original media archives and preparation evidence stay external.

Use API IDs to map relationships and trace records. Missing identities are
unresolved, not a reason to guess from filenames, dates or amounts. Each run
targets a fresh workspace; cross-run deduplication is out of scope.

Prefer a new destination workspace for the first migration. Importing into a
populated workspace requires a separate conflict policy, especially for existing
SimpleFIN transactions. Never fuzzy-merge or delete user records automatically.

Removing the standalone tool must leave imported records, receipt bytes and external
transaction IDs readable and included in ordinary Finance backups. Archiving the
external source capture is a separate user-owned task.

## Completeness requirements for the spec

These are proposed acceptance criteria, not tests implemented or executed here:

1. Inventory every captured API resource and downloaded file. Every field/resource gets a
   disposition: mapped, preserved only, deliberately excluded with explanation,
   or unresolved. Unknown fields must not disappear.
2. Reconcile counts and exact sums by account, original currency, calendar period
   and entry state. Check opening balance, adjustments, settled transactions and
   snapshot balance using verified Toshl FX semantics; keep planned, pending,
   deleted, split-parent and projected entries out of inappropriate totals.
3. Validate all account/category/tag/transfer/split/media references. Preserve
   split parent history without counting both parent and children in the ledger.
4. Account for every attachment and compare digests. Include multiple receipts,
   duplicate names, orphan files and PDFs in qualification fixtures.
5. Preview mapping choices and unresolved items before destination writes. Use
   Finance's existing worker ownership and access checks for one run into a fresh
   workspace, without adding resume or recovery machinery.
6. Report failed or incomplete runs clearly. Discard the incomplete workspace
   explicitly and start again from unchanged source files; do not automatically
   replay writes or roll back user edits.
7. Complete an offline inspection and Finance export/restore round trip with
   receipts and source provenance intact. Reconciliation must remain inspectable
   after the Toshl tool and Toshl credentials are removed.

## Next research needed before fixing the implementation spec

The first selected-account capture now provides structured transactions, explicit
attachment IDs and full media. Its live ledger reconciles and all referenced files
were captured. Broader qualification still needs representative old/archived
accounts and features absent from this subset; a bounded date request is not proof
of all-time coverage. The [coverage worksheet](coverage.md) records the evidence.

Capture is initiated explicitly using the local tool. Toshl documents
[personal tokens](https://developer.toshl.com/docs/basic/) as manually generated,
revocable, non-expiring tokens used as a Basic-auth username with an empty
password. A local tool accepts one through a hidden prompt or, at the user's
request, an owner-only plaintext env file outside the repository to avoid native
Keychain prompts. The file is parsed literally, never sourced. Credentials stay
out of logs, command arguments, captures, bundles and source control. Its
[OAuth documentation](https://developer.toshl.com/docs/oauth/) describes app
registration and read scopes; OAuth and browser CORS/PKCE support would require
separate qualification for a distributed web app. This scope remains a personal
local tool using a read-only token.

Resolve these decisions from evidence:

- Do the API responses provide complete record/media coverage, relationships,
  budgets/history and repeat templates for the user's account?
- Which preserved-only features must be usable in Finance on migration day?
  Recurring bills, paid state and FX balances are consequential examples.
- Can the generic import reuse the released Finance restore contract, or does it
  require an additive migration profile and provenance/source-document changes?
- How are opening balances and reconciliation adjustments represented without
  creating fictional spending or income?
- Which currency codes, precision, zero amounts and numeric ranges occur in the
  source, and which can Finance represent exactly?
- How large is the real dataset/media collection, and what memory/storage limits
  follow for a single run into a fresh workspace?

The next evidence should be a reviewed field-coverage matrix from a real capture.
Draft requirements and the standalone research capture tool now exist. No Finance
importer, dependency installation, runtime changes or production access is part
of this research change.

## Follow-up findings and draft artifacts

The [draft spec](spec.md) and [coverage worksheet](coverage.md) make the proposed
boundary and acceptance criteria reviewable. Initial filename searches found no
Toshl archive; the user subsequently supplied the media-only ZIP recorded in
the coverage worksheet. Structured transaction coverage is now established for
the first selected account, with broader features still unqualified.

The earlier export investigation is complete enough to choose a single source.
No additional manual export or archive-format work is planned.

Toshl's [currency model](https://developer.toshl.com/docs/currencies/) supports
precision from zero to nine decimal places and fiat, commodity, crypto and
deprecated currencies. Its [user model](https://developer.toshl.com/docs/me/)
also describes custom currency definitions and financial-month start settings.
Finance's `src/lib/validation/transactions.ts` accepts three-letter currencies
from `Intl.supportedValuesOf('currency')`, while `domain/money.ts` uses Intl's
minor-unit precision. A three-letter match alone does not establish equivalent
precision. Inventory currency definitions before mapping; incompatible values
must remain preserved and block complete ledger migration, rather than be
rounded or assigned a different currency.

In the original `packages/local-first/src/lib/backup/types.ts` profile, limits are 8 MiB per
attachment, 16 MiB combined attachment bytes, 32 MiB payload, 5,000 attachments
and 50,000 records. Preserve captured API metadata and live receipt files without
also ingesting the historical export ZIP. Measure encoded payload as well as
binary sizes. A new importer must not silently bypass these limits or create a
workspace that cannot subsequently be backed up. A versioned, size-qualified
backup change was a prerequisite. The resulting implementation and qualification
are recorded in the [current delivery contract](bundle.md).

For distribution beyond a personal local tool, Toshl's
[API terms](https://developer.toshl.com/terms/) describe OAuth authorization,
application review and brand-name restrictions. That differs in scope from the
documented personal-token mechanism. Keep personal capture and a distributed
connector as distinct design decisions; a local token proof does not qualify a
public connector. No app registration or external contact was performed.

The subsequent real attachment inspection establishes two practical requirements:
detect actual file types (some `.jpg` members are PNG), and address the current
backup total-size limit before importing either the full roughly 709 MiB media
collection or the selected 32.76 MiB subset. The ZIP has no transaction manifest;
the API capture now supplies explicit receipt-to-entry linkage. A date/category
filename is insufficient.
See the coverage worksheet for counts and verification limits.

The [standalone capture script](../../../../tools/finance-migration/capture.py)
now supports one capture run through documented GET endpoints with hidden
personal-token entry, raw JSON and streamed full receipt downloads outside the
repository. The [media module](../../../../tools/finance-migration/media.py)
retains explicit attachment/entry IDs and hashes, and detects JPEG/PNG/PDF bytes.
Downloads use media addresses returned by the authenticated API without forwarding
the API token; they require HTTPS and do not follow redirects. The original
documentation-only hostname restriction was removed after a reported live failure.
The implementation has been exercised against the user's selected account:
425 entries (421 live), 127
receipts and 32.76 MiB of full media. All file digests and source relationships
checked out, and live ledger totals reconcile exactly with the account checkpoint.
The selected subset therefore already exceeds the existing backup attachment cap.
Finance is unchanged. No new dependencies, resumability or application framework
were introduced. All 31 [offline behavior checks](../../../../tools/finance-migration/test_capture.py)
passed, including private env-file use. Those checks exposed and fixed
pagination-filter loss and missing metadata length verification; their synthetic
fixtures remain separate from the private live capture. See coverage for the
remaining gaps and observed field dispositions.
