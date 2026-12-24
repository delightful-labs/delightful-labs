# EPUB data model

Implementation of [spec.md](spec.md). B2 native storage and metadata projections
are implemented. B3's import owner, B4's reader and the native file-selection
consumer, chapter positions and private annotations are also qualified. The first
complete book flow passes cold offline browser restart and restored-profile sync.
User-selected behavior is authoritative; qualification limits are recorded below.

## B2 implementation review

The user approved implementing and testing this batch on 2026-12-02.

The next batch is native storage and its library projection, before any file-picker
copy or book route. Add an optional named `epub` relationship to `libraryDocuments`,
retaining the existing Article `attachment`. Admission and native permissions allow
at most one of the two. Pending article Documents may still have neither. Add the
native `readingProgress` default of 0 qualified by B0; immutable import ensures
must omit progress, resume, status, favorite and Trash entirely.

Use three new domain tables and the existing `assets`/`storageOperations`:

| Table | Proposed fields and named relationships |
| --- | --- |
| `epubs` | Library, storage operation, original archive Asset, archive SHA-256/length, package metadata, canonical spine, preparation version and bounded navigation JSON. |
| `epubChapters` | Library and EPUB relationships, normalized archive path, spine index/linear flag, prepared HTML/text/hash, preparation version and bounded fragment map. |
| `epubResources` | Library, EPUB and Asset relationships, normalized archive path, admitted raster media type and byte length. |

Reuse the package's canonical contracts for the stored publication/preparation
facts. Keep native IDs and permissions in Clipper. The full original file is a
separate immutable Asset; extracted resource Assets contain only their own bytes.
Document, book, chapter and resource identities are library-scoped and derived
from the original archive digest plus the relevant normalized path. Original
archive identity never includes a rendering preference or page number.

The selected implementation uses one atomic native transaction containing a complete prepared book,
its original bytes/assets, immutable content records and final Document linkage.
The native proof qualifies local settlement with the simultaneous payload points below.
Do not add chunked staging, cleanup permissions or an import journal preemptively.
If this fails at the selected budgets, record the actual native limit and review
the smallest staging alternative before production adoption. Qualify concurrent
identical creation against the actual immutable-table permissions as well as B0's
mutable Document initialization policy.

The existing DLF transaction owner remains responsible for
admission → open → selected immutable writes → commit → local settlement → receipt.
Before commit, cancellation/scope replacement selects rollback. After commit,
withdraw delivery/navigation and drain the actual receipt; uncertainty retains
the issued transaction's custody and original operation identity. The parser never
owns native writes. A known local failure cannot be reported as a successful
import, and a missing local relationship cannot authorize replacement content.

Update generated schema/permissions/migration artifacts and affected public
Document/library projections together. Existing article commands retain Article
eligibility. Qualify same-library relationships, foreign-account refusal, mutually
exclusive attachments, complete-book byte round trips, rollback/settlement and
immutable-only repeat creation. Run existing article record/permission coverage.
B2 does not change product copy, reading coordinates or annotation eligibility;
those remain their subsequent focused batches.

## B2 native qualification — 2026-12-02

The implementation uses the existing DLF transaction owner and Clipper organization
owner. It creates canonical library-scoped Document/EPUB/chapter/resource/asset
identities, retains original archive bytes, and projects books without synthetic
Article or capture records. The EPUB metadata retains the canonical spine so
later reader admission can distinguish missing local chapters from a complete book.
The package's contracts-only export keeps schema generation and metadata consumers
independent of loading the EPUB.js engine. A normal install builds that export
before Clipper's prepare lifecycle.

[B2 qualification at `e40fcd30`](https://github.com/delightful-labs/delightful-labs/actions/runs/46905759958/job/143547541490)
passed all 12 tests, alongside all 36 parser/browser scenarios. The three real-book
outputs from Chromium's actual parser Worker were stored and read through native
Jazz with exact original-byte, chapter/fragment/text and raster-byte agreement.
Books appear in the live library without `documentCaptures`. The existing native
organization owner changes status/favorite/Trash and restores each book; repeat
storage preserves those fields and progress.

The native transaction also round-tripped these payloads simultaneously: a 50 MiB
original archive, one 20 MiB raster resource, and a chapter with 4,194,304 UTF-16
text units plus its HTML. That is a synthetic storage-capacity fixture, not a
format-valid EPUB/image or a maximum possible book/corpus/memory qualification.
These native policy/persistent-client fixtures support the single-transaction
choice without adding persistent staging,
cleanup permissions or an import journal. It does not qualify every combination
of the 250 MiB expansion/5,000-entry parser ceilings or browser Worker storage
capacity; the actual app Worker import/offline campaigns remain B3/B6.

Two persistent replicas import the same actual archive while disconnected. The
proof closes/reopens both native sessions with the authority stopped, reads their
retained bytes/chapters, then checks both authority-observed synchronization orders.
Canonical records converge and intervening progress/favorite/Trash edits survive.
Distinct note markers in each atomic import must both reach the authority, proving
acceptance of both transactions rather than only matching optimistic replicas.
This is native persistent-session qualification, not a full browser-process cold
restart or completion of the app's note/highlight UX.

Native `update: false` rejects an identical upsert. Immutable content therefore
uses Jazz's supported old-row comparisons: every stored content field must equal
its old value. Assets and storage operations admit that identical-value path only
when associated with an EPUB. Actual byte/hash/chapter edits and foreign-library
relationships remain refused. Document ensures omit progress, resume, status,
favorite and Trash, relying on native defaults solely at creation. No custom
conflict reducer, identity cleanup or dependency patch is used.

Cancellation before commit confirms rollback with no retained book/assets.
Cancellation during native local settlement drains the issued commit and reports
its actual locally persisted outcome. Scope refusal, foreign access and dual
Article/EPUB attachment refusal are covered. The full web/service-worker type checks passed with zero Svelte errors/warnings,
as did all 65 existing backend/collection regressions in 17 files. Local
format/lint, focused schema/permission/storage types and all 24 monorepo routing/
guidance tests passed. Schema generation is reproducible. The final pending
migration is `d2fa2be63a46 → 096bca89d5f1`; no backend deployment was performed.
Complete app import/offline reading/annotations remain B3–B6.

## Records and relationships

| Record | Stored facts | Invariants |
| --- | --- | --- |
| Document | Existing library membership, organization, progress and resume anchor; Article or EPUB attachment relationship | Preserve identity on repeat import and Trash restore. At most one content attachment. Keep existing pending article behavior. |
| EPUB | Library, import operation, title, creators, language/direction, package version, original archive digest/length, original asset relationship | Immutable prepared edition. Package identifier is metadata, not Document identity or a capture URL. |
| Chapter | Library, EPUB relationship, package-relative resource path, spine order, linear flag, sanitized HTML/text, normalization version and text hash | Path belongs to this archive; order comes from the package spine. Chapter identity remains stable across rendering modes. |
| Navigation | EPUB relationship and ordered bounded tree of labels and chapter/fragment targets | EPUB 2 NCX and EPUB 3 navigation normalize to the same contract. Targets resolve against the chapter/resource map. |
| Resource | Library, EPUB relationship, normalized archive path, supported media type, asset relationship and byte length | References stay within the owning library/book. Repeated use of one resource in a book does not duplicate its bytes. |
| Asset | Existing native immutable byte record and storage-operation relationship | Original archives and extracted resources remain distinct byte payloads. Trash retains both. Chunking depends on qualified native payload limits. |
| Highlight and Note | Existing Document relationship and note/highlight relationships | Private mutation eligibility does not depend on a public source URL. Preserve native text editing/conflict behavior. |
| Highlight anchor | Highlight relationship; optional Document/EPUB/chapter references; text normalization version/hash and native text selector | Chapter belongs to the highlighted Document's EPUB. Never search a different chapter to repair a match. |

The native schema can retain the current Article relation and add an EPUB relation,
with owner permissions checking both relationship eligibility and exclusivity.
Project joined records into the existing library view plus reader capabilities;
do not require all content to satisfy Article or CaptureDocument. Do not introduce
a generic representation framework or expose backing foreign keys as public
content identity. Native API verification must precede exact schema code.

## Private book annotation sources

Local book highlight and note sources are stored and exposed directly as `""`,
as directed by the user on 2026-12-03. There is no null conversion or invented URL.
Article source behavior remains compatible. Reuse Document-owned highlights and
notes and native text editing/range APIs. Add optional immutable anchor references
to Document, EPUB and chapter; native permissions qualify all three with supported
existence predicates. The parent-key duplication avoids the installed SDK's
unsupported correlated multi-hop permission checks. Current-chapter selection
requires matching preparation/hash and never resolves another chapter's text.

The additive migration `c8f9d08bfdaf → d2c88f38884b` leaves `highlights.source`
and the existing range JSON schema unchanged. See [annotation evidence](contracts/worker.md#b5-annotation-qualification--2026-12-03).

## Reading location

Keep article resume version 1. An EPUB location is a new versioned variant with
chapter relationship, normalization version, text hash, UTF-16 offset, exact quote,
prefix, suffix and interaction time. Persist the matching fraction in the same
Document mutation. Date encoding follows the current boundary contract.

The approved native layout uses nullable `epubResumePosition` for the EPUB variant
and leaves article `resumePosition` unchanged on the same `libraryDocuments` row.
Jazz 2.0.0-beta.7 rejects widening an existing JSON column while preserving its
values. The additive migration `096bca89d5f1 → c8f9d08bfdaf` defaults only the new
field to null; it does not convert or reset article positions. The Worker projects
the applicable field into the existing common resume DTO, and the shared reader
writer saves it atomically with `readingProgress`. The pending migration chain is
`d2fa2be63a46 → 096bca89d5f1 → c8f9d08bfdaf`; no deployed backend was changed.

Calculate progress from normalized readable text in linear spine order:

`(length of preceding linear chapters + current chapter text offset) / total linear text length`

Use the same UTF-16 units for lengths and offsets. Bound inputs, clamp to the valid
range, and use the existing end-of-reading observation to reach exactly 1. Exclude
nonlinear auxiliary content from the denominator. Visiting a footnote/auxiliary
resource retains the linear resume location unless a deliberate navigation changes
the reading sequence. Empty/textless chapters require an explicit chapter target;
they must not fabricate a nonempty quote or mark an entire book completed.

No page number, viewport size, font setting or scroll pixel value is persisted as
location identity. Later paging maps these chapter/text locations to visual pages.

## File identity and duplicate import

Use original archive SHA-256 plus byte length as matching evidence within the
current library. Filename changes do not change the match; content changes do.
Keep the digest on the EPUB record; use existing native query/index mechanisms
where supported. A lookup result must contain an admitted readable Document/EPUB
relationship before it can be returned.

A normal exact-file match opens the existing Document. A trashed match goes through
the organization owner's restore and local-settlement flow first. Neither path
reparses/replaces content, resets progress nor copies annotations. Failure to
restore cannot fall through to creating another Document.

One host serializes imports and rechecks within the native transaction. The user
selected convergence of disconnected imports to one library item with both sets
of annotations. A local query/transaction does not establish that convergence.
Use a canonical library-scoped EPUB Document identity through the existing scopedId
convention. The [B0 proof](native-convergence-proof.md) passed native initialization
and offline convergence with immutable-only upserts and schema defaults. Production
adoption in B2 must preserve that exact boundary: repeated ensures never include
progress, resume, favorite, status or Trash. Do not assume a digest unique constraint.

Preserve distinct highlight/note identities from both devices. Concurrent book
notes remain distinct visible notes, including when their text is equal. Native
conflict behavior applies to edits of the same note, not to unrelated notes. A
post-sync cleanup must never remove annotations merely to satisfy single-note UI
assumptions. Import initialization is excluded from reading-position edits.

## Content preparation

The [EPUB package](contracts/package.md) owns generic publication/prepared-content
DTOs and versioned text/fragment rules. Clipper supplies its preparation profile,
persists that evidence and maps package-relative chapter/resource paths to native
relationships. Database IDs, library scope, storage transactions and annotations
never become package inputs. A package upgrade cannot silently re-prepare stored
chapters under existing highlight coordinates.

Read the container, package, manifest and spine as XML. Preserve namespace-aware
metadata and original resource path mappings. Read EPUB 2 NCX and EPUB 3 contents
into one navigation contract. Chapter preparation uses the recommended HTML tree
libraries, preserving semantic text, lists, tables, emphasis, language/direction
and alternative text within a reviewed allowlist.

Rewrite fragment IDs consistently and retain the original-to-rendered mapping.
Stored text is derived from the final sanitized content; rendered DOM measurement
must use the same text traversal rules. Fonts, publisher CSS, SVG and MathML support
need explicit compatibility decisions, rather than being silently discarded while
claiming full support.

## Storage lifetime and partial imports

Validate and prepare before making a readable library item visible. Choose bounded
native staging units from actual SDK payload/transaction constraints. A final
attachment becomes readable only after all required relationships have locally
durable content. Missing bytes on another device mean unavailable local content,
not a corrupt book or permission to replace identity.

Retain import operation identity through uncertain settlement. Current assets and
content permissions forbid ordinary deletion; any persistent staging cleanup needs
its own qualified permission/lifetime design. Until then, do not promise cleanup
by deleting arbitrary assets or pretending cancellation undoes issued writes.
Trash retains archive/content/annotations for normal restoration.
