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
Prepared receipts have the transaction's ordinary access. Finance's native
preservation and complete backup path are described below; migration admission
and a source retrieval surface remain separate work.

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

## Native attachment ordering

The existing transaction/file relation now has an optional integer `position`.
Source array positions become explicit values during migration; no historical
order is invented for legacy links without a position. Presentation sorts those
legacy links first by ID, then positioned links by position and ID as a stable
tie-breaker. This also handles concurrent ordinary additions without a new lock.

The existing attachment batch keeps its lifecycle: read existing links → validate
selection → process/read one file → store/link → advance. That initial read also
provides the next position after the current maximum. Each selected file receives
the base plus its selection index; failures may leave gaps. Upload validates a
supplied position before issuing file writes. Removal leaves other positions
unchanged; replacement updates file ID on the same link and retains its position.
Cancellation, scope changes and issued-write settlement retain their existing
owners and drains. No reorder UI or new operation protocol is required.

Backups retain nullable positions and accept older archives where the field is
absent. Restore remaps IDs and keeps position values. Empty positions are omitted
from restore plans and their destination comparison, preserving fingerprints for
existing incomplete restore operations created before this field existed.
An older Finance reader's strict released-field allowlist refuses an archive containing the new field,
rather than silently discarding its order. No backup-size limit changes here.

Qualification: 29 attachment domain/actor checks and 169 native permission,
backup and auth/schema-upgrade checks pass. Two focused restore checks cover
legacy-position projection and a Chromium full backup → restore → backup →
restore with exact PDF bytes and positions. All nine attachment browser checks
pass, including ordered PDFs after a full offline browser restart and an offline
addition retained through another restart and reconciliation. Finance and test
types, generated schema consistency, E2E scope checks and shared guidance pass.

## Private preservation and provenance

### Complete backup version three

Version three adds the import descriptors, private file metadata/bytes and all
five typed origin relations to Finance's released backup allowlist. Export reads
descriptors before private rows and refuses incomplete imports or another
importer's private source. It hashes each body against its declared digest. Older
versions remain readable, with their exact record-type coverage and restore-plan
representation retained.

The existing reader owns the sequence: authority → metadata → ordinary relations
→ import descriptors/ownership → private relations → files/budgets → body/hash
loop → deposit. Existing cancellation, scope invalidation and native transaction
owners remain in place. No import resume workflow is added.

Restore uses the existing fresh-workspace preparation, financial batch and
publication. A version-three graph adds private metadata and typed provenance;
it stages body bytes directly from the checked archive. Private-file hashes,
sizes and metadata participate in verification without expanding image bytes
into arrays in the plan. Source/target identities are remapped; origins whose
ledger target was deleted retain an unmaterialized destination identity, never
a fabricated transaction. A fresh restore assigns private preservation to the
restoring user, while the unchanged retained source preserves original ownership
and audit facts.

A restore containing private preservation marks its retained backup as private.
Neither workspace admins nor account grants may read that retained blob. Original
version-one/two restore access stays compatible. The optional privacy marker is
omitted from legacy recovery fingerprints when empty.

Finance explicitly selects 192 MiB per attachment/combined attachment bytes and
256 MiB payload bytes. The outer envelope budget is derived from the payload's
base64 size plus fixed crypto/header overhead (under 342 MiB). Ordinary receipt
upload limits stay unchanged. Shared defaults remain 8 MiB/file, 16 MiB combined,
32 MiB payload and 64 MiB outer; non-byte ceilings are unchanged.

The shared envelope version two retains the same JSON/base64 and crypto shape.
Version one keeps its original byte bounds, even when opened by an extended
reader. Larger bounds are selected by caller configuration before reading;
untrusted input cannot promote them. Older readers reject version two. The
independent offline inspector explicitly supports the extended ceilings.

Qualification includes ordinary receipts, private originals, manifest and
retained backup history. Whole-file JSON/base64 encoding remains memory-bound;
this is desktop qualification for the first selected account, not a mobile or
maximum-capacity guarantee. Retained history grows on each restore. Existing
restore admission counts the retained source and live/private files against the
next backup's aggregate budgets; writers enforce the encoded payload bound too.
Repeated restores remain bounded. No compression, streaming codec, dependency
or import-resume workflow is added.

The Finance-owned schema uses native vendor-neutral relations. `migrationImports`
contains only workspace/importer IDs, the manifest file ID and an
`incomplete`/`active` status. Workspace owners/admins and the importing member may
read this minimal descriptor; ordinary account collaborators cannot.
It exposes no source user ID, account names, labels, paths or bytes. It lets a
different owner detect preserved data even when they cannot read that data.

`migrationFiles` stores the unchanged neutral manifest, original source members
and preparation evidence as native Jazz byte values with paths, MIME types,
sizes and SHA-256 digests. Prepared receipts belong in the ordinary transaction
file table; they are not duplicated in private preservation. The manifest retains
their digests. Dedicated account, category, tag, transaction and file origin
tables link each destination record to its bundle key, original source ID, JSON
file and pointer. The installed Jazz compiler requires each referenced ID to name
its target table; a polymorphic record ID is not supported. Shared origin fields
and validation remain small plain records. Origins remain after an
ordinary ledger deletion, preserving source history. No transaction is labeled
manual or SimpleFIN by this storage increment; the transaction source enum and
actual migration admission still need their own change.

An attachment origin identifies its native receipt **file**, retaining the source
association even if a link is later replaced. Imported receipt files must carry
their workspace ID. The installed Jazz policy compiler can verify that direct
file/workspace match. It rejects correlating a transaction's workspace through an
attachment-first joined query; no SDK patch or custom policy layer is introduced.

Private files/origins require both the original importer's identity and current
workspace membership. Owner/admin roles or selected-account grants do not grant
private source access. Revoking membership removes subsequent native access;
cached/copied bytes cannot be recalled. Ownership is not silently transferred.
An explicit future source-sharing design is required to widen this boundary.

```mermaid
stateDiagram-v2
  [*] --> incomplete: Owner creates descriptor
  incomplete --> incomplete: Importer appends files and origins
  incomplete --> active: Importer seals after validation
  active --> [*]
```

Only an importing owner may append data or seal. Sealing retains descriptor
identity/scope and requires its declared manifest in the same import. Files and
origins are immutable, and active imports reject further appends or reopening.
Native policies validate origin target type/workspace and source-file scope.
The future admission owner must also verify byte digests, the complete declared
inventory, JSON pointers and destination mapping before sealing; the native
status alone does not certify those application checks. This is a publication
boundary, not a resume mechanism. No new SDK owner or retry journal is added.

The version-three reader refuses incomplete/malformed preservation and private
data owned by another importer, without producing a downloaded file. It exports
complete active preservation owned by the current owner. Historical versions one
and two remain readable. No real import is enabled by this backup increment.

Qualification: 211 targeted Finance checks pass, including native permissions,
45 backup checks, five authentication/schema-upgrade checks, preservation DTOs
and 11 actual converter/receiver contract checks. Five focused restore checks
cover legacy versions/history, legacy retained-source access, exact PDF bytes and
positions through two restores, and private bytes/provenance through two restores
without resurrecting deleted targets. Another administrator can read ordinary
ledger rows and the minimal descriptor but cannot read private files/origins or
the retained private backup.

A Chromium native capture → file-controller restore → re-export qualification
uses 34 MiB of synthetic private media and 12 MiB of ordinary receipts, exceeding
the real bundle's 46,320,114-byte inventory. The first outer backup exceeds the
old 64 MiB bound (85,853,331 bytes). The encrypted subsequent backup is
200,325,422 bytes, includes all 40 original file members plus retained history,
and reopens with checked hashes/profile. In the retained local measurement,
browser restore took 29.8 seconds and restore plus encrypted re-export/open took
60.8 seconds. This qualifies
the observed scale, not every possible workspace at the absolute ceilings.
165 shared codec checks, 18 independent reader checks and all nine receipt browser checks pass,
including cold offline PDF access. Finance/Clipper types, generated schema,
package exports, E2E scope mapping, guidance and dependency links pass. Private
source retrieval still has no application surface; no real Finance data was written.
