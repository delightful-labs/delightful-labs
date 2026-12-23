# Standalone Finance backup contract

The Toshl importer produces Finance's existing backup format directly. Its capture,
preparation, mapping and writer modules all live in `tools/finance-migration`. There is no
migration-bundle DTO, intermediate copied bundle directory, Finance pack command or app-side
importer. Removing the directory leaves normal Finance records and receipts.

## File contents

`backup.py` writes an ordinary plaintext `DLF-BACKUP` envelope v1: base64 UTF-8 payload
plus SHA-256. The payload uses `delightful.finance.workspace` profile v2 with the existing
complete record-type inventory and typed field representation. No new wire format is added.

Only organizations, accounts, referenced categories/tags, transactions, transaction-tag
links, files and transaction-attachment links are populated. Membership/provenance reference
records remain empty; normal Restore creates the destination owner. Fresh UUIDs identify
native rows, and typed references connect them. Original source audit fields are null;
Jazz assigns destination audit metadata during normal Restore.

Transactions use existing source `manual` and the external-ID field `toshl:<entry-id>`.
No enum, column, permission or schema migration is needed. Tag context mappings retain
actual transaction classification. The tool does not pretend to create SimpleFIN imports.

Only the chosen receipt bodies appear as attachments. File names use detected MIME
extensions; PDF bytes stay exact. No Toshl response JSON, capture/preparation manifests,
tombstones, evidence files or unused original media enter the payload. The regular schema
has no explicit receipt-position field, so no position extension is emitted. Associations
are retained, and source order stays in the external capture.

## Conversion and output

`convert.py` reads and verifies the existing capture/preparation inventories, invokes exact
Toshl mapping, builds the ordinary records and writes one `.dlf`. Output filenames must end
in `.dlf`; invalid extensions stop before input reads, account prompts or output writes.
Interactive account kind choices occur before output; flags support unattended use. Missing mappings, nonzero
openings and unsupported financial semantics stop conversion. Unknown source attributes
remain in the external capture; they are not invented as executable Finance behavior.

The writer independently hashes each delivered receipt, applies standard typed values,
canonical JSON ordering and the exact envelope digest, then publishes a closed mode-600
file atomically without overwrite. File data and credentials are never logged. The importer
uses no network after capture and needs no Finance credentials or app session.

The shared internal limits are 1 GiB payload, 512 MiB per-file and 768 MiB aggregate attachments, 50,000 records,
5,000 attachments and 500,000 JSON values. Ordinary transaction receipts allow 50 MiB each
and five per transaction. Importer output is capped at 512 MiB. Oversized receipts stop
conversion with the filename, actual size and supported limit before output publication.
Delivery preflight also reserves capacity for Finance's existing
retained recovery payload and a subsequent normal backup. The codec remains whole-buffer
JSON/base64; absolute-limit/mobile memory qualification is outside this dataset evidence.

## Consistency compatibility

The existing generic format supports `quiescent-single-user`, which truthfully describes
offline conversion of verified captured data. At the user's explicit approval, Finance accepts
that existing value alongside `jazz-exclusive-transaction`, which native exports continue to
use. This is a small regular-backup compatibility change; the standalone writer does not
falsely claim a Jazz transaction. Access checks, integrity checks and destination confirmation
remain the existing ones.

## Qualification

Python tests exercise selected accounts, exact amounts, reconciled counts/balances, refusal
of unsupported semantics, corrupted media, account type prompts, source immutability and
owner-only regular backup output. Native WebP qualification checks actual decoder output.
Finance integration consumes the real Python-produced file through the ordinary profile
validator and Restore UI, edits through two cold offline restarts, checks PDF bytes and
exports a regular backup. No custom importer workflow is present in Finance.

The user approved Cash and receipt readability for the selected account. Historical private
capture-bearing deliveries and the former intermediate-bundle delivery are obsolete. No real
financial import, production schema change, merge or deployment has run.

The owner approved the 512 MiB backup target, 50 MiB transaction attachments and specific
restore failure messages, including Swahili translations. Larger internal budgets account
for the retained recovery payload and base64 expansion; these do not raise the ordinary
transaction attachment limit. Existing Swahili translations remain intact.
