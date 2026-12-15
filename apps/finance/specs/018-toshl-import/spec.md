# Toshl importer — ledger and receipts

Status: implemented first-account subset; revised on 2026-12-15 to remove source-archive
storage from Finance at the user's direction. PR review and the actual import remain pending.

## Scope

Import selected Toshl financial accounts and their supported ledger data into a fresh
personal Finance workspace. Keep the importer separate and removable. Finance receives
accounts, referenced categories/tags, transactions and receipt attachments. It does not
receive Toshl exports, API-response JSON, capture manifests, preparation reports, deleted
entry history or duplicate original images kept solely as archive material.

The unchanged API capture and original media stay in a separate private directory/archive
outside Finance. Keeping source files is a separate archival task from importing financial
data. No Finance source-preservation tables, provenance graph, backup profile v3,
source-extraction command or importer-specific recovery system is required.

## Workflow

1. The standalone Python tool captures explicitly selected accounts through Toshl's API.
   Use a read-only token via a hidden prompt or private env file. Never send it to media hosts.
2. Prepare receipt copies before upload. JPEG uses WebP quality 85 with sharp YUV; PNG uses
   lossless exact WebP. Keep dimensions and supported ICC/EXIF/XMP metadata. PDFs stay exact;
   retain the original when encoding grows. Captured originals remain outside Finance.
3. Review readability. The user approved the selected account's copies on 2026-12-15.
4. Convert supported financial data. In a terminal, ask Cash/Bank/Card for each selected
   account; explicit flags support unattended use. The user selected Cash for LH 26A.
5. The Finance-owned offline packager validates the local bundle and produces a normal
   Finance import file containing only ledger records and the receipts used by them.
6. Finance's existing Restore flow owns authentication, destination writes and confirmation.
   Normal Finance backup/restore then handles the imported records and receipts.

No real Finance import has run. The previous delivery file containing source archives is
obsolete and must not be imported; the receipt-only delivery replaces it.

## Required behavior

- API-only source acquisition; no CSV/ZIP alternative or live synchronization.
- Explicit account selection; do not import other accounts or fetch transfer counterparts.
- Exact minor-unit amounts, actual calendar dates, counts and balance reconciliation.
- Zero opening balances and the observed USD/TZS precision-two subset in this first release.
- Refuse unsupported FX, transfers, splits, repeats, reminders and pending financial behavior
  before writing a complete delivery. Extra source attributes stay in the external capture.
- Keep distinct source identities even when names match. Do not deduplicate by amount/date/name.
- Keep actual transaction categories. Where Toshl's tag default category differs, create the
  required category-context tag with the same label instead of changing the transaction.
- Imported transactions use the generic migration source and an existing external-ID field
  containing the source namespace and original entry ID. Preserve both through later edits.
- Receipts retain their order, usable filenames, content MIME types and verified prepared bytes.
  PDFs open/download natively; image editors stay image-only. Receipts work after offline restarts.
- Archives and raw source payloads stay outside Finance. Only an unchanged source media file
  actually selected as a receipt may be copied as an ordinary receipt attachment.
- New backups use existing Finance profile v2. Versions one and two remain readable. Shared
  byte limits apply to all supported envelope versions; do not invent size-based versions.
- Use the existing Restore recovery behavior. Do not add importer resume/deduplication journals.
- Private local files, bounded reads, digests, atomic non-overwriting outputs and no new packages.
- No production deployment, merge, Toshl write or actual Finance import by implication.

## First account

The capture has 421 live transactions, four deleted entries and 127 receipts. Preparation
produces 11,959,892 bytes versus 34,349,402 original bytes. The 12 categories and 24 native
tags represent 22 source tag identities with eight category-context mappings. Deleted entries
are excluded from the live ledger and remain only in the external source capture.

The local converter/review bundle may contain source/evidence members to validate mapping.
That local input is not the delivery file: none of those JSON/manifests or unused original
media become Finance records or attachments.

See the [delivery contract](bundle.md), [source coverage](coverage.md), and
[operating instructions](../../../../tools/finance-migration/README.md).
