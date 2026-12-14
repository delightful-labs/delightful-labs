# Migration bundle v1

This is Finance's proposed vendor-neutral review boundary. The standalone Toshl
tool emits it without importing Finance or Jazz. It is a directory containing
`bundle.json` and indexed binary members, not a Finance backup. No archive codec,
new dependency, resume protocol or cross-run identity registry is required.
The canonical receiver schema is [migration-bundle.ts](../../src/lib/validation/migration-bundle.ts).
Destination admission/persistence is a separate stage and is not implied by a
schema-valid review bundle.

## Mapping for the first selected account

- Currency amounts become canonical integer minor-unit strings using the captured
  currency precision. No floating-point arithmetic or rounding is permitted.
  Currency must match the selected account, and account-relative rate must be one.
  Finance currently admits USD/TZS at precision two; unsupported cases block
  conversion rather than being relabeled. Per-record values stay within safe
  destination integer bounds. Signed account checkpoints remain distinct from
  non-negative income/expense amounts.
- Opening balance is an account fact, never synthetic income/spending. The first
  account has zero opening balance. Nonzero openings require native balance
  support before destination admission. Captured live count and opening plus
  signed entries must reconcile exactly to the captured account checkpoint.
- Account kind is an explicit user mapping. A missing choice is `null` in the
  review bundle; it is never silently guessed from Toshl's `custom` type.
- Map only categories/tags referenced by live selected entries, plus primary
  categories needed by those tags. Preserve all other catalogs privately in the
  original responses. Keep distinct source IDs even where labels coincide.
  Trim category/account names and normalize tag names to NFC as Finance does;
  retain original labels in source responses and report any normalization.
- A source system category has no financial direction. Map it separately for
  each direction that actually references it, retaining the same original source
  pointer and ID. The bundle category key includes direction, so an unsorted
  category can support both kinds without merging them. Ordinary category and tag
  kinds must agree with the entry's signed direction. A zero entry uses its
  ordinary category's kind; an ambiguous zero/system case blocks conversion.
- Deleted entries remain source history, never live ledger records. Transfers,
  splits, repeat objects, pending/review/settle records and reminder-backed bills
  require separately qualified mappings; the first converter refuses them.
- Preserve descriptions and calendar dates. Native audit identities/times must
  not be forged. Every mapped record retains the original resource ID and a JSON
  pointer into an indexed, unchanged source response.
- Transaction `attachmentIds` is ordered. Retain original bytes/filenames and
  prepare image copies separately; PDFs and files that would grow reuse the
  original member. Finance admission must preserve attachment positions and avoid
  a second image encoding pass. Two entries in the first capture have two files.

## Members and ownership

`source/manifest.json`, original response pages and original downloaded media are
copied byte-for-byte. `receipts/` contains only smaller prepared image files;
unchanged receipts refer directly to their original `source/media/` member.
`evidence/` retains preparation evidence. Every member has a safe relative path,
byte count, MIME type, role and SHA-256 digest in `files`. Paths never contain
absolute locations, `..`, backslashes or executable references. Binary contents
remain separate from JSON; no base64 duplication is required by this boundary.

All source/evidence members are importer-private preservation data. A collaborator's
account grant must not expose raw global account/profile/catalog responses.
Prepared receipts have the transaction's ordinary access. Finance still needs a
supported provenance/preservation adapter and a complete backup path for both.

The manifest records source system/subject, account/category/tag/entry/attachment
keys, ordered relationships and preserved deleted-entry pointers. Keys identify
records within this bundle, not destination UUIDs. Finance allocates destination
IDs in its reviewed single-run plan. No manual/SimpleFIN source label is used to
disguise imported provenance.

## Conversion lifecycle and admission

```mermaid
flowchart LR
  read[Read capture and preparation] --> verify[Verify indexed bytes and identities]
  verify --> map[Map selected live records]
  map --> reconcile[Reconcile counts and exact balances]
  reconcile --> copy[Copy private members and recheck digests]
  copy --> seal[Write bundle manifest last]
  seal --> review[Review mappings and destination prerequisites]
  verify --> failure[Stop without a completed bundle]
  map --> failure
  reconcile --> failure
  copy --> failure
```

Inputs remain immutable. Output must be a new owner-only directory outside Git
and the input directories. A failed output is never resumed or overwritten.
The final manifest appears only after all copies verify; it is the completion
marker for conversion, not authorization to import.

The receiver checks unique keys, every reference, supported currency precision,
catalog/entry kind compatibility, exact account reconciliation, live attachment
scope and member byte budgets. It derives review totals itself. Account mapping,
native opening balances when needed, imported provenance, private source access,
ordered attachments and complete backup capacity remain admission prerequisites.
Source digests establish local integrity, not authenticity or an atomic snapshot.
