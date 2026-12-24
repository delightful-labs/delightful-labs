# Standalone Toshl importer

The Toshl tool creates a regular Finance backup itself. All source-specific acquisition,
conversion, reconciliation, receipt preparation and file writing live in
`tools/finance-migration`, removable as one directory. Python uses its standard library;
only image preparation requires the already installed WebP tools. No Finance/Jazz code or
Node runtime is needed by the importer.

## Workflow and boundary

1. Capture explicitly selected financial accounts through the read-only API using a hidden
   token prompt or owner-only env file. No CSV/ZIP alternative or live synchronization.
2. Prepare chosen receipt copies; retain dimensions, supported metadata and original files
   externally. PDFs stay exact. The user approved the current receipt preparation.
3. Ask Cash/Bank/Card for selected accounts, or accept explicit flags. The user selected Cash
   for LH 26A. Unresolved noninteractive mappings stop before output.
4. Convert directly to a plaintext DLF v1 envelope / existing Finance profile v2. There is
   no intermediate bundle, Finance packager, generic migration schema or new backup profile.
5. Use the existing Restore Workspace confirmation and destination workflow. Normal Finance
   editing, offline persistence and backup own the resulting ordinary records and receipts.

Finance receives accounts, referenced categories/tags, supported transactions and their
chosen receipt files. Source API JSON, manifests, preparation evidence, deleted entries and
unused original media stay outside Finance. Existing manual-source transactions retain
`toshl:<entry-id>` in the existing external-ID field; no new source enum or schema is added.
All receipt associations remain intact. Finance's existing schema does not represent Toshl's
explicit receipt order; the unchanged external capture retains it.

## Finance scope

Finance changes are PDF attachment support, shared backup size support and the user-approved
compatibility change accepting the format's existing `quiescent-single-user` consistency
declaration. A standalone exporter must not claim a Jazz database transaction.
No importer code, validator, source tables, provenance graph, custom permissions, schema
migrations, restore planner changes or importer recovery protocol belong in Finance.

Byte limits apply equally to every supported envelope version. New envelopes use v1;
existing envelope v2 files stay readable. The ordinary Finance profile remains v2.

## Integrity and supported subset

- Exact integer minor units, actual calendar dates, source counts and balance reconciliation.
- Observed USD/TZS precision-two, zero-opening-balance accounts in this first release.
- Refuse unqualified FX, transfers, splits, recurrence, reminders and pending financial states.
- Keep distinct identities; no fuzzy matching or cross-run deduplication.
- Retain actual transaction categories with category-context tag mappings where necessary.
- Include active system defaults for both expense and income independently of referenced source history; preserve existing mapped defaults. Verify account creation after Restore, including persistence after refresh.
- Verify every captured and prepared member used by conversion; choose only approved receipts.
- Enforce ordinary receipt, record and backup bounds, including room for normal Restore recovery
  and a later backup. Use atomic non-overwriting, owner-only output outside Git.
- Never alter source capture/media, write to Toshl or import/deploy/merge by implication.

The selected capture contains 421 live transactions, four excluded deleted entries, 12
categories, 24 native tags and 127 receipts. Prepared bodies total 11,959,892 bytes versus
34,349,402 original bytes. No real Finance import has run.

See the [backup contract](bundle.md), [coverage](coverage.md) and
[tool instructions](../../../../tools/finance-migration/README.md).
