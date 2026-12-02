# EPUB data model

Proposed implementation of [spec.md](spec.md). Native schema generation and
browser/Jazz qualification remain implementation work. User-selected behavior
is authoritative; these records describe the proposed storage design.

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
| `epubs` | Library, storage operation, original archive Asset, archive SHA-256/length, package metadata, preparation version and bounded navigation JSON. |
| `epubChapters` | Library and EPUB relationships, normalized archive path, spine index/linear flag, prepared HTML/text/hash, preparation version and bounded fragment map. |
| `epubResources` | Library, EPUB and Asset relationships, normalized archive path, admitted raster media type and byte length. |

Reuse the package's canonical contracts for the stored publication/preparation
facts. Keep native IDs and permissions in Clipper. The full original file is a
separate immutable Asset; extracted resource Assets contain only their own bytes.
Document, book, chapter and resource identities are library-scoped and derived
from the original archive digest plus the relevant normalized path. Original
archive identity never includes a rendering preference or page number.

First qualify one atomic native transaction containing a complete prepared book,
its original bytes/assets, immutable content records and final Document linkage.
This is the simplest candidate; its payload and local settlement are unqualified.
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
those remain their subsequent focused batches. This section is the concrete next
review scope, not a claim that B2 or its native limits have been qualified.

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
| Highlight anchor | Highlight relationship, chapter relationship, text normalization version/hash and native text selector | Chapter belongs to the highlighted Document's EPUB. Never search a different chapter to repair a match. |

The native schema can retain the current Article relation and add an EPUB relation,
with owner permissions checking both relationship eligibility and exclusivity.
Project joined records into the existing library view plus reader capabilities;
do not require all content to satisfy Article or CaptureDocument. Do not introduce
a generic representation framework or expose backing foreign keys as public
content identity. Native API verification must precede exact schema code.

## Reading location

Keep article resume version 1. An EPUB location is a new versioned variant with
chapter relationship, normalization version, text hash, UTF-16 offset, exact quote,
prefix, suffix and interaction time. Persist the matching fraction in the same
Document mutation. Date encoding follows the current boundary contract.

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
