# Local migration bundle and receipt-only delivery

The source tool lives in `tools/finance-migration`, without Finance/Jazz imports. Finance
owns a small offline packager and its existing authenticated Restore flow. Removing the
Toshl tool leaves ordinary ledger records, receipts and Finance backups usable.

## Data boundary

There are three distinct artifacts:

| Artifact            | Contents                                                          | Destination                        |
| ------------------- | ----------------------------------------------------------------- | ---------------------------------- |
| API capture         | Unchanged responses and full original media                       | Separate private directory/archive |
| Local review bundle | Normalized ledger DTOs, file digests and source pointers/evidence | Offline packager input only        |
| Finance delivery    | Normal Finance records and the selected receipt files             | Existing Finance Restore           |

Finance never receives the capture, neutral `bundle.json`, preparation manifest, raw API
responses, deleted-entry tombstones or unused original media. The importer adds no archive
storage tables or typed provenance relations. There is no source-extraction command.
The original capture is retained outside Finance if the user wants a separate archive.

An optimized receipt is ordinary financial attachment data. Its original remains external.
An unchanged PDF or image selected because it is smaller is copied only as the actual receipt,
not also as hidden preservation. Shared receipts get per-transaction file rows because normal
Finance attachment grants are transaction-scoped.

## Local input contract

`bundle.json` has format `delightful-finance-migration`, version one. It contains a source
namespace, selected accounts, supporting categories/tags, transactions, attachments, excluded
deleted entries, local member inventory, field dispositions and normalization counts. Its
schema is [migration-bundle.ts](../../src/lib/validation/migration-bundle.ts).

Amounts cross the boundary as exact integer text. Stable source references use a local
JSON file, JSON pointer and source ID. Indexed members carry relative paths, MIME, byte
counts and SHA-256 digests. The offline packager verifies these inputs; their presence in
the local bundle does not authorize uploading them to Finance.

Account kinds are explicit. Interactive conversion asks Cash/Bank/Card for each selected
account, showing its name and currency, with no default. Invalid/empty input asks again;
EOF/cancellation stops before bundle creation. Explicit CLI mappings skip prompts. A
non-terminal review without mappings remains unresolved and cannot be packaged.

## Mapping

- Capture only selected accounts' entries and referenced media. Shared catalogs remain
  external except the categories/tags needed by those entries.
- Reconcile captured live counts and opening plus signed ledger amounts to the checkpoint.
  Unsupported financial semantics stop conversion; never fabricate opening transactions.
- The first qualified subset has zero openings, no transfers/splits/FX/repeats/pending states,
  and USD/TZS precision two. Do not silently flatten unsupported entries.
- Category/tag kinds follow the entry direction. A system category is mapped per direction.
  A tag used under another category gets a deterministic category-context tag while retaining
  its name; the transaction keeps its actual category. Distinct IDs are not merged by label.
- Each transaction uses source `migration` and external ID `namespace:source-entry-id` in the
  existing transaction fields. The importer adds no source-specific database tables.
- Imported receipts use their verified prepared bytes without another image encoding pass.
  File extensions reflect MIME; PDF bytes stay exact. Attachment positions preserve order.
- Native destination IDs are new UUIDs. Source audit fields are empty in the delivery; Jazz
  supplies destination audit facts. Booked-on dates retain the actual source calendar date.
- Archived accounts are archived at delivery snapshot time; that is not a claimed historical
  Toshl archive timestamp.

## Packaging and writes

The packager's single finite operation reads private local input, verifies member hashes and
source pointers, projects ledger records/receipt bodies, checks the existing Finance profile
and capacity, seals the delivery, independently reopens it, then atomically publishes a new
owner-only file. It needs no Finance credentials or network. Optional encryption reads exact
password bytes from stdin; trailing whitespace/newlines are meaningful.

New delivery uses Finance backup profile v2 with the offline single-user consistency marker.
That marker is admitted only for migration-labelled transactions. The native Restore flow
still enforces destination ownership, references, staged writes and publication. Ordinary
transaction creation cannot forge migration-labelled rows.

Existing Finance Restore retains its own Finance recovery payload as it already did. That
payload now contains only normal Finance ledger data and receipts, with no Toshl capture or
review-bundle content. Existing source-document/history handling is unchanged. No new
importer-specific recovery behavior, private-source marker or backup profile is introduced.

Shared defaults are 256 MiB decoded payload and 192 MiB per-file/aggregate attachment data.
The outer bound includes base64 and crypto/header overhead. The same bounds apply to every
supported envelope version. New envelopes use version one; earlier capacity-only version-two
files remain generically readable. Normal receipt upload limits stay unchanged. Delivery
preflight reserves capacity for Finance's existing retained recovery input and later backup.

## Restore planning readability

Destination fields are explicit, rather than copied by removing audit fields through rest
objects. Record/artifact ID helpers identify reference rewrites. Preparation, financial-graph
and activation digests have named fields. Before/after plans for actual historical alpha.59
v1/v2 fixtures have identical canonical bytes, including saved-intent reconstruction.

## Qualification and user review

Checks cover actual Python-to-Finance conversion, exact decimal mapping, PDF/image bytes,
ordered attachments, selected accounts, malformed/mismatched input, atomic non-overwriting
output, password handling, source immutability and schema upgrade. Delivery checks explicitly
require receipt-only attachments and reject source-preservation record types. Browser checks
import through Restore, edit through cold offline restarts, and export a normal Finance backup;
any retained JSON document must be a Finance payload, never a Toshl capture or neutral bundle.

The user approved Cash and receipt readability for the selected account. The old preservation
schema, source extraction and archive-bearing delivery are removed from this unreleased PR.
No real Finance import or production schema change has been performed.
