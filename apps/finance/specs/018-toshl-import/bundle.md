# Migration bundle v1

This is Finance's proposed vendor-neutral review boundary. The standalone Toshl
tool emits it without importing Finance or Jazz. It is a directory containing
`bundle.json` and indexed binary members, not a Finance backup. No archive codec,
new dependency, resume protocol or cross-run identity registry is required.
The canonical receiver schema is [migration-bundle.ts](../../src/lib/validation/migration-bundle.ts).
Destination admission/persistence is a separate stage and is not implied by a
schema-valid review bundle.

## Standalone delivery through Finance restore

The finishing path uses Finance's existing complete backup and fresh-workspace
restore. The Toshl tool remains Python-only and emits this neutral directory.
A Finance-owned offline command validates every indexed member, source pointer,
mapping and budget, projects native backup records with fresh UUIDs, and seals an
import file. It never connects to a server or accepts Finance credentials.
The user explicitly selects that file in the existing Restore UI; the existing
worker, authorization, verification and publication owners perform the writes.
No separate import journal, account-merge path or permanent Toshl UI is added.

```mermaid
flowchart LR
  capture[Selected API capture] --> prepare[Prepare copies and verify metadata]
  prepare --> bundle[Convert and reconcile neutral bundle]
  bundle --> read[Read bounded manifest and indexed members]
  read --> verify[Verify bytes, pointers, kinds and admission]
  verify --> project[Project Finance backup and private provenance]
  project --> seal[Seal and independently reopen import file]
  seal --> save[Write new owner-only file]
  save --> restore[Existing Finance Restore review and confirmation]
  restore --> publish[Existing native verification and publication]
```

The offline command owns read/verify/project/seal/open/save and its acquired
archive handles. Rejection produces no completed import file. Pointer checks
traverse unchanged JSON and require the declared source identity. Unsupported
opening balances, unresolved kinds, receipt bounds or financial semantics block
admission. Backup records have empty source audit facts; original historical
facts stay in unchanged source JSON. Transactions use a generic `migration`
source with immutable provenance, never manual or SimpleFIN. Ordinary editing
must preserve that source. Archive validation requires every migration
transaction's typed origin and active import descriptor.

Delivery files use the existing `quiescent-single-user` consistency marker for
the checked local bundle, never a claim of a Jazz transaction or atomic Toshl
snapshot. Finance admits that marker only for version-three migration archives
with private preservation and migration-labelled transactions. Subsequent native
backups retain their `jazz-exclusive-transaction` marker. Packaging allocates
placeholder owner UUIDs; restore always assigns the actual restoring identity.
All source audit slots are empty rather than invented identities/times. An
already-archived account is marked archived at delivery snapshot creation time;
that is not presented as Toshl's historical archive timestamp, which is unknown.

Before sealing, packaging reserves the retained input, all public/private bodies
and 16 KiB per native row for audit/metadata growth against the next backup's
encoded budget. This deliberately conservative admission can refuse a larger
bundle even below an individual ceiling. It also enforces the existing file and
record budgets. Original and unchanged public receipt copies are counted
separately where their access boundaries require different native files.

The command has no network or SDK session. Its chart owns bounded manifest/member
reads, byte verification, pointer checks, projection, password input, sealing,
independent reopening, publication and cleanup. Files publish by an atomic
non-overwriting link only after close/fsync; partial output is not a delivery
file. Process termination can leave an incomplete private directory/part file;
there is no capture/conversion resume protocol. Finance Restore retains its
existing recovery behavior without a second import owner.

A Finance-owned offline extraction command opens a complete backup and writes
the original private manifest/source/evidence members to a new owner-only
directory. It verifies member hashes before output. This remains available after
removing the Toshl converter and needs neither Toshl nor Finance credentials.
It extracts preservation, not a claim that historical prepared receipt copies
still exist after the user edits/deletes ordinary attachments.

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
- Account kind is an explicit user mapping. Interactive conversion asks for each
  selected account's Cash/Bank/Card type, showing its name and currency, with no
  default. Invalid or empty answers ask again; EOF/cancellation stops before output
  creation. Explicit CLI mappings skip prompts. Without a terminal or a mapping,
  a missing choice is `null` in the review bundle and blocks delivery; it is never
  silently guessed from Toshl's `custom` type.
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
- Toshl's tag category is a default; Finance's scoped tag category constrains
  assignment. Keep transactions' actual categories. A differing use creates a
  deterministic category-context tag key with the same label and original source
  ID/pointer. Original default categories/objects remain preserved; the default
  field is classified as preserved rather than falsely claimed equivalent.
  `tagCategoryNormalizations` counts these contexts. Separate source tag IDs are
  never merged by label.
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
  Native receipt filenames retain the original basename with an extension matching
  the stored bytes; verbatim original names remain in the private manifest/source.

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

Finance uses the shared 192 MiB per attachment/combined attachment bytes and
256 MiB payload limit for every supported backup version. The outer envelope budget is derived from the payload's
base64 size plus fixed crypto/header overhead (under 342 MiB). Ordinary receipt
upload limits and non-byte ceilings stay unchanged.

Size limits are resource policy, not a format version. New archives use envelope
version one; readers also accept the earlier capacity-only version two so existing
delivery files remain readable. Both use the same bounds without a legacy clamp.
The independent offline inspector uses the same defaults. A caller may lower the
bounds before reading; untrusted input cannot change them. Encryption authenticates
the version actually stored in the file. Older builds retain their own size checks
until updated.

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
manual or SimpleFIN. The native enum now has a generic `migration` variant.
Ordinary clients cannot insert that variant outside the owned private restore,
and updates cannot relabel provenance. Edit forms derive provenance from the
observed record. The offline delivery path above supplies admission and existing
Finance Restore supplies the writes.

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
The offline admission owner verifies byte digests, the complete declared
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
source retrieval uses the Finance-owned offline extraction command rather than
a new application screen; no real Finance data was written.

### Completed importer qualification

The full Finance suite passes: 1,983 unit/native tests, 110 restore recovery
checks across Chromium/Firefox/WebKit, and all ten attachment/import browser
scenarios. The new application scenario imports an actual Python-produced
directory through the Restore UI, verifies financial rows and ordered receipts,
edits without relabeling migration provenance, retains edits/PDF bytes through
two cold offline browser restarts, re-exports and independently opens a backup,
checks all five native origin relations, then extracts every original private
member byte-for-byte. Standalone encrypted packaging/extraction also passes with
HTTP/TCP/fetch disabled and exact password stdin. Failure cases cover changed
members, invalid pointers, unresolved mapping and non-overwriting publication.

All 49 Python checks pass locally, including actual `cwebp`/`dwebp` preparation,
lossless synthetic pixel comparison and bounded metadata handling. The reusable
command reproduces the real 127-file 11,959,892-byte prepared inventory; all 125
source images qualify its geometry/color checks. Real-source read-only review
verifies 266 members including the neutral manifest and projects 1,748 native
records. All three hypothetical account kinds fit restore/next-backup admission
with a roughly 61.85 MiB payload; no delivery file or Finance write was produced
by that check. Twenty-two source tag identities map to 24 native tags, with eight
category-context mappings covering 24 differing tag links. The user subsequently
confirmed Cash for the selected account and approved image readability on
2026-12-15 after reviewing the portable comparison artifact. PR review and the
actual personal import remain pending.

Interactive type selection is also qualified for multiple selected identities,
duplicate names, invalid/empty answers, EOF and cancellation before output creation.
Explicit CLI types skip prompting; non-terminal conversion never prompts or guesses.
After the user's Cash choice, offline packaging verified and published an
86,475,199-byte owner-only delivery file with all 421 transactions and 127 receipts.
It was independently reopened before publication; no Finance import has run.
The edit/cold-restart scenario observes accepted edits through the live transaction
reader, rather than reusing the historical restore fixture's remote snapshot.
Subsequent backup checks still verify edited values, provenance and exact originals.

The restore planner now lists destination fields explicitly instead of removing
audit columns with rest destructuring and spreading the remaining source row.
Named record/artifact ID helpers show each reference rewrite. Origin metadata
lists its retained fields, and deleted-ledger target names use named intermediate
collections. Write digests have preparation/financial-graph/activation names
instead of a positional tuple at the plan boundary. Native destination audit
fields still come from Jazz; originals remain in the retained source.
Before/after comparisons of the actual alpha.59 v1/v2 fixtures produce identical
canonical plans and recovery fingerprints for both fresh planning and saved-intent
reconstruction. Four existing native restore/planning checks and Finance/test
types pass, including private sources/deleted origins through two full restores.
