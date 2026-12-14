# Toshl migration research

Research date: 2026-12-13. Status: research and proposed requirements, not an
approved implementation spec. Initial research used no real exports. Subsequently,
the user supplied an attachment ZIP, inspected locally as recorded in
[coverage](coverage.md). No Toshl account access, credentials or financial writes
were used. Finance inspection is based on commit `e7b8f5e7`;
recheck the target branch before implementation. The active feature selector is
unchanged.

Scope clarification: the user requested a simple one-time importer. Resumability,
cross-device retries and durable import journals are out of scope. Failed runs
use a discard-and-start-fresh workflow; the draft spec reflects that decision.

## Recommendation

Build a separate local migration tool, initially a CLI, with a versioned file
boundary into Finance. Retain the supplied **All data export** unchanged. It
contains media only; the user confirmed this is the download from that feature.
Qualify read-only API capture next for structured transactions and explicit
attachment references, rather than assuming another manual export is available.
API behavior against the user's account remains unverified.

Finance should own destination validation, preview, authorization, persistence,
and backup compatibility. Toshl authentication, network requests, export parsing,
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

## Export and API findings

| Route | Documented coverage | Assessment |
| --- | --- | --- |
| All data export | CSV plus image attachments and metadata such as settings/payments | Best independent source archive; exact files, IDs, relationships and PDF coverage need inspection |
| Ordinary CSV/XLS export with attachments | Transaction file and media folders in ZIP; transfers and balance reconciliations included by default | Useful cross-check; date/account/category/tag filters can omit data |
| PDF report | Readable statements and embedded receipts | Useful visual reference, unsuitable as canonical structured input |
| OFX | Transaction export, without categories/tags | Inadequate as the migration source |
| API JSON and attachment downloads | Rich structured records, IDs, links and metadata | Best candidate for supplementing and verifying the export; live behavior still needs qualification |

Sources: Toshl's [data portability policy](https://toshl.com/privacy/) explicitly
distinguishes All data export from richer API access and cautions that export
formats can limit budgets, locations, and repeat settings. Its
[export announcement](https://toshl.com/blog/email-reports-file-exports-and-the-unbearable-lightness-of-being-informed/)
documents the ordinary export/media behavior above. These sources do not publish
a complete All data export file schema.

The [export API](https://developer.toshl.com/docs/exports/) exposes asynchronous
generation, `type=user_data`, and expiring download links. The
[create endpoint](https://developer.toshl.com/docs/exports/create/) requires read
scopes for entries, budgets, accounts, categories and tags. An automated
`POST /exports` would generate an export, not modify the ledger, but is not needed
for initial research: the user can download the archive through Toshl. Do not
assume `user_data` has precisely the same payload as an ordinary CSV export.

Many developer pages were last modified in January 2024; the ordinary export
announcement is from 2021. They were read during this research, but are documented
contracts rather than proof of current account behavior.

### API acquisition details

The [API overview](https://developer.toshl.com/docs/) documents HTTPS JSON,
version 1, pagination via HTTP Link headers, rate-limit headers, omitted empty
values, and opaque modification values. Proposed capture requirements:

- Pin the API version; preserve raw response bodies and relevant response headers.
- Follow every next-page link. Never equate one successful page with completion.
- Observe actual rate limits and back off on throttling within a capture run.
  A failed capture can be restarted; persistent download checkpoints are not required.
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
`images:r` and `entries:r`. Compare the global inventory with entry references and
archive members to find orphaned or omitted files.

Proposed media requirements:

- Keep attachment IDs, entry links, source names, MIME types, order where known,
  byte counts, SHA-256 digests and acquisition outcomes in a manifest.
- Missing, pending, error, deleting, or inaccessible files stay visible as
  unresolved items. Do not replace them with thumbnails or silently skip them.
- Deduplicate byte storage by digest if useful while preserving every logical
  attachment and relationship. Equal filenames do not establish identity.
- Verify bytes after writing to Finance and after a Finance backup/restore round
  trip. Receipts must remain available offline without Toshl URLs or credentials.
- For API downloads, qualify authorization and redirects; do not forward an API
  token to an arbitrary media host. Reject archive path traversal and bound
  decompressed size/member counts. Retain unknown archive files even when not mapped.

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

| Source concern | Inspected Finance capability | Spec implication |
| --- | --- | --- |
| Amount, sign, date | `src/lib/schema/transactions.ts`: integer minor amount, explicit income/expense, currency, `bookedOn` | Convert exact decimals by supported currency exponent; retain date-only values without timezone shifts; block unrepresentable precision/range |
| Per-entry foreign exchange | Transaction currency exists; no per-entry exchange-rate field found | Preserve original amount/rates and determine ledger/reporting policy; never substitute today's rate |
| Transfers | Same file has linked expense/income and per-leg currencies/amounts | Pair by source IDs, preserve both legs, validate cross-currency cases, report missing counterparts |
| Categories and tags | `src/lib/schema/categories.ts`, `tags.ts`, transaction tag join table | Map source IDs rather than names; preserve kind, links, unused/archived records and duplicates |
| Accounts | `src/lib/schema/accounts.ts`: cash/bank/card, currency, archive timestamp | Toshl's richer types/hierarchy and opening balances need explicit treatment; do not invent historical archive dates |
| Attachments | `src/lib/schema/attachments.ts`: file metadata, byte parts and transaction links | Existing storage is a candidate; verify permissions, limits and byte preservation rather than assuming UI upload support equals import support |
| Provenance | Source enum and backup validator accept only manual/SimpleFIN | Need a generic imported origin or approved additive schema; do not disguise Toshl as SimpleFIN/manual |
| Budgets, repeat automation, split lineage, location, reminders, pending/paid state | No equivalent fields found in inspected core transaction schema | Preserve source structures; identify which require native support before calling the migration usable |
| Source timestamps | Jazz audit and `bookedOn` are distinct | Keep Toshl timestamps as source provenance; never forge Jazz audit identity/time |

`src/lib/backup/workspace.ts` validates Finance's released archive profile and
contains a v2 source-document facility. It is **not** an arbitrary foreign-data
envelope: it restricts source documents to JSON and at most one source document,
and transaction sources to the current enum. Attachment and safe-integer limits
also need qualification. Do not simply manufacture a `.dlf` file, relabel a Toshl
ZIP as a Finance backup, or assume existing restore supports this proposal.

## Proposed separation contract

```text
Supplied Toshl export + structured API capture (next to qualify)
  -> standalone capture / parse / reconcile / map tool
  -> versioned migration bundle + preservation archive + report
  -> Finance generic preview / authorized import
  -> ordinary Finance records + durable provenance / source access
```

The external tool owns all Toshl knowledge. Its pure mapping layer can run again
offline against a sealed capture. It must not depend on Finance private modules,
Jazz sessions or application actors. Shared contracts should use supported exports
and plain serializable data, with exact decimals/large integers encoded as text.

Finance owns a narrow, versioned migration-bundle validator and persistence adapter.
Specify accounts, categories, tags, transaction legs, transfer links, attachments,
external identities and preservation references. Keep queryable origin/identity
in dedicated relations under Finance's schema policy; raw vendor JSON belongs in
source documents, not sparse columns or arbitrary blobs on transaction rows.

Retain source IDs to map relationships and trace records. When IDs are absent in
CSV, source member and row position can identify records within that one input;
do not merge by date/amount/description, since identical real transactions exist.
API enrichment may still be necessary for relationships. Each run targets a fresh
workspace; deduplication across devices, restarts or exports is out of scope.

Prefer a new destination workspace for the first migration. Importing into a
populated workspace requires a separate conflict policy, especially for existing
SimpleFIN transactions. Never fuzzy-merge or delete user records automatically.

Removing the standalone tool must leave all imported records, receipt bytes,
external identities and preserved source material readable and included in future
Finance backups. The spec must choose how Finance retains/exports that archive;
an untracked file left only in Downloads is insufficient.

## Completeness requirements for the spec

These are proposed acceptance criteria, not tests implemented or executed here:

1. Inventory every input member and API resource. Every field/resource gets a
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

The supplied All data export has now been inspected locally; it contains only
media. The next evidence needed is structured transactions and their attachment
IDs, with the read-only API as the proposed source. Include old/archived accounts
and stored future entries; verify coverage independently of the archive filename.

Then, if structural coverage is insufficient, make an explicitly authorized
read-only API capture and compare it field by field. Toshl documents
[personal tokens](https://developer.toshl.com/docs/basic/) as manually generated,
revocable, non-expiring tokens used as a Basic-auth username with an empty
password. A local tool can accept one through a hidden prompt, keep it transient,
and keep it out of logs, command arguments, bundles and source control. Its
[OAuth documentation](https://developer.toshl.com/docs/oauth/) describes app
registration and read scopes; OAuth and browser CORS/PKCE support would require
separate qualification for a distributed web app. No credential is needed for
the archive-first inspection.

Resolve these decisions from evidence:

- Does the archive contain stable IDs, complete original media, relationship
  metadata, budgets/history and repeat templates? Which API reads are necessary?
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
the coverage worksheet. Structured transaction coverage remains unverified.

The export announcement's **All data exports** section describes both a full
attachment export and a full CSV-data export. Therefore, even with the privacy
policy's description, verify whether one download includes both or whether two
downloads are needed. An archive with zero media members is not proof that the
account has no receipts. Check that the attachment export has no account/date
filters.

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

In `packages/local-first/src/lib/backup/types.ts`, current limits are 8 MiB per
attachment, 16 MiB combined attachment bytes, 32 MiB payload, 5,000 attachments
and 50,000 records. The existing Finance source document can contain preceding
source material, so retaining an entire media archive alongside live receipt
bytes can consume the same limits twice. Measure encoded payload as well as
binary sizes. A new importer must not silently bypass these limits or create a
workspace that cannot subsequently be backed up. A versioned, size-qualified
backup change may be a prerequisite; the exact design awaits the real inventory.

For distribution beyond a personal local tool, Toshl's
[API terms](https://developer.toshl.com/terms/) describe OAuth authorization,
application review and brand-name restrictions. That differs in scope from the
documented personal-token mechanism. Keep personal capture and a distributed
connector as distinct design decisions; a local token proof does not qualify a
public connector. No app registration or external contact was performed.

The subsequent real attachment inspection establishes two practical requirements:
detect actual file types (some `.jpg` members are PNG), and address the current
backup total-size limit before importing this roughly 709 MiB media collection.
The ZIP has no transaction manifest. Structured transaction inspection is still
needed to establish receipt-to-entry linkage; a date/category filename is insufficient.
See the coverage worksheet for counts and verification limits.

The [standalone capture script](../../../../tools/finance-migration/capture.py)
now makes the next step concrete: one metadata-only run through documented GET
endpoints, hidden personal-token entry, raw JSON files and a small digest manifest
outside the repository. It does not download media or modify Finance. No new
dependencies, resumability or application framework were introduced. Syntax checks
passed; behavior checks await implementation review under the workspace guide.
